const db = require('../config/db');
const pool = db.pool || db;

// Cada categoría trae cuántos productos activos tiene (para el panel y la regla de desactivar)
const SELECT_CATEGORIA = `
  SELECT c.id, c.slug, c.titulo, c.activo,
         COUNT(p.id) FILTER (WHERE p.activo)::int AS productos
  FROM categorias c
  LEFT JOIN productos p ON p.categoria_id = c.id`;

// todas = true: también las desactivadas (solo para el personal)
const listar = async (todas) => {
  const { rows } = await pool.query(
    `${SELECT_CATEGORIA} ${todas ? '' : 'WHERE c.activo = TRUE'} GROUP BY c.id ORDER BY c.titulo`
  );
  return rows;
};

const buscarPorId = async (id) => {
  const { rows } = await pool.query(`${SELECT_CATEGORIA} WHERE c.id = $1 GROUP BY c.id`, [id]);
  return rows[0];
};

const crear = async ({ titulo, slug }) => {
  const { rows } = await pool.query('INSERT INTO categorias (titulo, slug) VALUES ($1, $2) RETURNING id', [titulo, slug]);
  return buscarPorId(rows[0].id);
};

const actualizar = async (id, { titulo, slug }) => {
  const { rows } = await pool.query('UPDATE categorias SET titulo = $2, slug = $3 WHERE id = $1 RETURNING id', [id, titulo, slug]);
  return rows[0] ? buscarPorId(id) : undefined;
};

const cambiarActivo = async (id, activo) => {
  await pool.query('UPDATE categorias SET activo = $2 WHERE id = $1', [id, activo]);
  return buscarPorId(id);
};

module.exports = { listar, buscarPorId, crear, actualizar, cambiarActivo };