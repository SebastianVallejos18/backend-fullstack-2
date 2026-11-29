const db = require('../config/db');
const pool = db.pool || db;

// ::float porque pg devuelve los NUMERIC como texto
const SELECT_UBICACION = `
  SELECT id, nombre, tipo, direccion, horario, latitud::float AS latitud, longitud::float AS longitud, activo
  FROM ubicaciones`;

// La tienda aparece primero
const listar = async () => {
  const { rows } = await pool.query(`${SELECT_UBICACION} WHERE activo = TRUE ORDER BY tipo DESC, id`);
  return rows;
};

const buscarPorId = async (id) => {
  const { rows } = await pool.query(`${SELECT_UBICACION} WHERE id = $1 AND activo = TRUE`, [id]);
  return rows[0];
};

const crear = async ({ nombre, tipo, direccion, horario, latitud, longitud }) => {
  const { rows } = await pool.query(
    `INSERT INTO ubicaciones (nombre, tipo, direccion, horario, latitud, longitud)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [nombre, tipo, direccion, horario, latitud, longitud]
  );
  return buscarPorId(rows[0].id);
};

// El tipo no se modifica: la tienda sigue siendo tienda y un punto de retiro sigue siendo punto
const actualizar = async (id, { nombre, direccion, horario, latitud, longitud }) => {
  const { rows } = await pool.query(
    `UPDATE ubicaciones SET nombre = $2, direccion = $3, horario = $4, latitud = $5, longitud = $6
     WHERE id = $1 AND activo = TRUE RETURNING id`,
    [id, nombre, direccion, horario, latitud, longitud]
  );
  return rows[0] ? buscarPorId(id) : undefined;
};

const desactivar = async (id) => {
  const { rows } = await pool.query(
    'UPDATE ubicaciones SET activo = FALSE WHERE id = $1 AND activo = TRUE RETURNING id, nombre, activo',
    [id]
  );
  return rows[0];
};

module.exports = { listar, buscarPorId, crear, actualizar, desactivar };