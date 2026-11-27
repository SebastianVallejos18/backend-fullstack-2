const bcrypt = require('bcryptjs');
const repo = require('../repositories/usuario.repository');

const ROLES = ['ADMIN', 'VENDEDOR', 'CLIENTE'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const idValido = (valor) => Number.isInteger(Number(valor)) && Number(valor) > 0;

// true si quitarle el rol o desactivar a este usuario dejaría el sistema sin admins activos
const esUltimoAdmin = async (usuario) =>
  usuario.rol === 'ADMIN' && usuario.activo && (await repo.contarAdminsActivos()) === 1;

const listarUsuarios = async (req, res) => {
  try {
    res.json(await repo.listar());
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al listar usuarios' });
  }
};

// El ADMIN crea usuarios con cualquier rol (el registro público siempre crea CLIENTE)
const crearUsuario = async (req, res) => {
  const { nombre, email, password, rol } = req.body ?? {};
  if (!nombre || !String(nombre).trim() || !EMAIL_RE.test(email || '')) {
    return res.status(400).json({ error: 'nombre y email válido son obligatorios' });
  }
  if (typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'password debe tener al menos 8 caracteres' });
  }
  if (!ROLES.includes(rol)) {
    return res.status(400).json({ error: 'rol debe ser ADMIN, VENDEDOR o CLIENTE' });
  }
  try {
    const usuario = await repo.crear({
      nombre: String(nombre).trim(),
      email: email.trim().toLowerCase(),
      passwordHash: await bcrypt.hash(password, 10),
      rol,
    });
    res.status(201).json(usuario);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'El email ya está registrado' });
    console.error(err);
    res.status(500).json({ error: 'Error al crear el usuario' });
  }
};

// Un usuario solo puede ver su propia cuenta; el ADMIN puede ver cualquiera
const obtenerUsuario = async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ error: 'id inválido' });
  const id = Number(req.params.id);
  if (req.usuario.rol !== 'ADMIN' && req.usuario.id !== id) {
    return res.status(403).json({ error: 'Permiso insuficiente' });
  }
  try {
    const usuario = await repo.buscarPorId(id);
    if (!usuario) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json(usuario);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar el usuario' });
  }
};

const actualizarUsuario = async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ error: 'id inválido' });
  const { nombre, email, rol } = req.body ?? {};
  if (nombre === undefined && email === undefined && rol === undefined) {
    return res.status(400).json({ error: 'Debe enviar nombre, email o rol' });
  }
  if (nombre !== undefined && !String(nombre).trim()) {
    return res.status(400).json({ error: 'nombre no puede estar vacío' });
  }
  if (email !== undefined && !EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'email no es válido' });
  }
  if (rol !== undefined && !ROLES.includes(rol)) {
    return res.status(400).json({ error: 'rol debe ser ADMIN, VENDEDOR o CLIENTE' });
  }
  const id = Number(req.params.id);
  try {
    const actual = await repo.buscarPorId(id);
    if (!actual) return res.status(404).json({ error: 'Usuario no encontrado' });
    if (rol !== undefined && rol !== 'ADMIN' && (await esUltimoAdmin(actual))) {
      return res.status(409).json({ error: 'Debe quedar al menos un administrador activo' });
    }
    const usuario = await repo.actualizar(id, {
      nombre: nombre === undefined ? undefined : String(nombre).trim(),
      email: email === undefined ? undefined : email.trim().toLowerCase(),
      rol,
    });
    res.json(usuario);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'El email ya está registrado' });
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar el usuario' });
  }
};

// "Eliminar" desactiva la cuenta (no se borra la fila)
const desactivarUsuario = async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ error: 'id inválido' });
  const id = Number(req.params.id);
  try {
    const actual = await repo.buscarPorId(id);
    if (!actual) return res.status(404).json({ error: 'Usuario no encontrado' });
    if (await esUltimoAdmin(actual)) {
      return res.status(409).json({ error: 'Debe quedar al menos un administrador activo' });
    }
    res.json(await repo.desactivar(id));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al desactivar el usuario' });
  }
};

const activarUsuario = async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ error: 'id inválido' });
  try {
    const usuario = await repo.activar(Number(req.params.id));
    if (!usuario) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json(usuario);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al activar el usuario' });
  }
};

module.exports = {
  listarUsuarios, obtenerUsuario, crearUsuario, actualizarUsuario, desactivarUsuario, activarUsuario,
};