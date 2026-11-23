const db = require('../config/db');
const pool = db.pool || db;

const COLUMNAS = 'id, nombre, descripcion, precio, stock, activo, creado_en';

const listar = async () => {
  const { rows } = await pool.query(`SELECT ${COLUMNAS} FROM productos WHERE activo = TRUE ORDER BY id`);
  return rows;
};

const buscarPorId = async (id) => {
  const { rows } = await pool.query(`SELECT ${COLUMNAS} FROM productos WHERE id = $1 AND activo = TRUE`, [id]);
  return rows[0];
};

const crear = async ({ nombre, descripcion, precio, stock }) => {
  const { rows } = await pool.query(
    `INSERT INTO productos (nombre, descripcion, precio, stock)
     VALUES ($1, $2, $3, $4) RETURNING ${COLUMNAS}`,
    [nombre, descripcion, precio, stock]
  );
  return rows[0];
};

const actualizar = async (id, { nombre, descripcion, precio, stock }) => {
  const { rows } = await pool.query(
    `UPDATE productos SET nombre = $2, descripcion = $3, precio = $4, stock = $5
     WHERE id = $1 RETURNING ${COLUMNAS}`,
    [id, nombre, descripcion, precio, stock]
  );
  return rows[0];
};

const desactivar = async (id) => {
  const { rows } = await pool.query(
    `UPDATE productos SET activo = FALSE WHERE id = $1 RETURNING ${COLUMNAS}`,
    [id]
  );
  return rows[0];
};

module.exports = { listar, buscarPorId, crear, actualizar, desactivar };