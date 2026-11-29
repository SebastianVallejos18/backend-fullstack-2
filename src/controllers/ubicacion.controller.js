const repo = require('../repositories/ubicacion.repository');

const idValido = (valor) => Number.isInteger(Number(valor)) && Number(valor) > 0;
const textoEntre = (valor, min, max) =>
  typeof valor === 'string' && valor.trim().length >= min && valor.trim().length <= max;
const numeroEntre = (valor, min, max) => typeof valor === 'number' && valor >= min && valor <= max;

const validarUbicacion = (cuerpo, creando) => {
  const { nombre, tipo, direccion, horario, latitud, longitud } = cuerpo ?? {};
  const errores = [];
  if (!textoEntre(nombre, 3, 100)) errores.push('nombre debe tener entre 3 y 100 caracteres');
  if (creando && !['TIENDA', 'RETIRO'].includes(tipo)) errores.push('tipo debe ser TIENDA o RETIRO');
  if (!textoEntre(direccion, 5, 200)) errores.push('direccion debe tener entre 5 y 200 caracteres');
  if (horario !== undefined && horario !== null && !textoEntre(horario, 0, 100)) {
    errores.push('horario debe ser texto de hasta 100 caracteres');
  }
  if (!numeroEntre(latitud, -90, 90)) errores.push('latitud debe ser un número entre -90 y 90');
  if (!numeroEntre(longitud, -180, 180)) errores.push('longitud debe ser un número entre -180 y 180');
  return errores;
};

const datosLimpios = (cuerpo) => ({
  nombre: cuerpo.nombre.trim(),
  tipo: cuerpo.tipo,
  direccion: cuerpo.direccion.trim(),
  horario: cuerpo.horario ? cuerpo.horario.trim() : null,
  latitud: cuerpo.latitud,
  longitud: cuerpo.longitud,
});

// 23505 = valor repetido: nombre duplicado o una segunda tienda
const mensajeDuplicado = (err) =>
  err.constraint === 'una_sola_tienda' ? 'Ya existe la tienda física' : 'Ya existe una ubicación con ese nombre';

const listarUbicaciones = async (req, res) => {
  try {
    res.json(await repo.listar());
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al listar ubicaciones' });
  }
};

const crearUbicacion = async (req, res) => {
  const errores = validarUbicacion(req.body, true);
  if (errores.length) return res.status(400).json({ error: errores.join('. ') });
  try {
    res.status(201).json(await repo.crear(datosLimpios(req.body)));
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: mensajeDuplicado(err) });
    console.error(err);
    res.status(500).json({ error: 'Error al crear la ubicación' });
  }
};

const actualizarUbicacion = async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ error: 'id inválido' });
  const errores = validarUbicacion(req.body, false);
  if (errores.length) return res.status(400).json({ error: errores.join('. ') });
  try {
    const ubicacion = await repo.actualizar(Number(req.params.id), datosLimpios(req.body));
    if (!ubicacion) return res.status(404).json({ error: 'Ubicación no encontrada' });
    res.json(ubicacion);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: mensajeDuplicado(err) });
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar la ubicación' });
  }
};

// Solo se desactivan puntos de retiro: la tienda física siempre debe aparecer en el mapa
const desactivarUbicacion = async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ error: 'id inválido' });
  try {
    const actual = await repo.buscarPorId(Number(req.params.id));
    if (!actual) return res.status(404).json({ error: 'Ubicación no encontrada' });
    if (actual.tipo === 'TIENDA') return res.status(409).json({ error: 'La tienda física no se puede desactivar' });
    res.json(await repo.desactivar(actual.id));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al desactivar la ubicación' });
  }
};

module.exports = { listarUbicaciones, crearUbicacion, actualizarUbicacion, desactivarUbicacion };