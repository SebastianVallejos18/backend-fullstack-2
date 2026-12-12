const bcrypt = require('bcryptjs');
const repo = require('../repositories/usuario.repository');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TELEFONO_RE = /^(\+?56)?9\d{8}$/; // celular chileno: 912345678 o +56912345678

// Texto opcional: vacío se guarda como NULL
const opcional = (valor) => (typeof valor === 'string' && valor.trim() ? valor.trim() : null);

// GET /auth/perfil: los datos del usuario de la sesión (el id sale del token)
const obtenerPerfil = async (req, res) => {
  try {
    const perfil = await repo.obtenerPerfil(req.usuario.id);
    if (!perfil) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json(perfil);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al obtener el perfil' });
  }
};

// PUT /auth/perfil: cada usuario edita SUS datos; el rol no se puede cambiar.
// Para cambiar la contraseña hay que enviar también la actual.
const actualizarPerfil = async (req, res) => {
  const { nombre, email, telefono, direccion, rol, password_actual, password_nueva } = req.body ?? {};
  if (rol !== undefined) return res.status(400).json({ error: 'El rol no se puede cambiar desde el perfil' });

  const errores = [];
  if (typeof nombre !== 'string' || nombre.trim().length < 2 || nombre.trim().length > 100) {
    errores.push('nombre debe tener entre 2 y 100 caracteres');
  }
  if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) errores.push('email no es válido');
  const telefonoLimpio = opcional(telefono)?.replaceAll(' ', '') ?? null;
  if (telefonoLimpio && !TELEFONO_RE.test(telefonoLimpio)) errores.push('telefono debe ser un celular chileno (ej: +56912345678)');
  if (opcional(direccion) && opcional(direccion).length > 200) errores.push('direccion admite hasta 200 caracteres');
  if (password_nueva !== undefined && (typeof password_nueva !== 'string' || password_nueva.length < 8)) {
    errores.push('la nueva contraseña debe tener al menos 8 caracteres');
  }
  if (errores.length > 0) return res.status(400).json({ error: errores.join('; ') });

  try {
    if (password_nueva !== undefined) {
      const hash = await repo.obtenerHash(req.usuario.id);
      const correcta = hash && (await bcrypt.compare(String(password_actual ?? ''), hash));
      if (!correcta) return res.status(400).json({ error: 'La contraseña actual no es correcta' });
      await repo.cambiarPassword(req.usuario.id, await bcrypt.hash(password_nueva, 10));
    }
    const perfil = await repo.actualizarPerfil(req.usuario.id, {
      nombre: nombre.trim(),
      email: email.trim().toLowerCase(),
      telefono: telefonoLimpio,
      direccion: opcional(direccion),
    });
    if (!perfil) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json(perfil);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'El email ya está registrado' });
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar el perfil' });
  }
};

module.exports = { obtenerPerfil, actualizarPerfil };