const db = require('../config/db');
const pool = db.pool || db;

// JOIN con categorias: cada producto trae el nombre de su categoría
const SELECT_PRODUCTO = `
  SELECT p.id, p.nombre, p.descripcion, p.precio, p.stock, p.imagen, p.descuento, p.activo,
         p.categoria_id, c.slug AS categoria_slug, c.titulo AS categoria
  FROM productos p
  LEFT JOIN categorias c ON c.id = p.categoria_id`;

const listar = async () => {
  const { rows } = await pool.query(`${SELECT_PRODUCTO} WHERE p.activo = TRUE ORDER BY c.id, p.id`);
  return rows;
};

const buscarPorId = async (id) => {
  const { rows } = await pool.query(`${SELECT_PRODUCTO} WHERE p.id = $1 AND p.activo = TRUE`, [id]);
  return rows[0];
};

const crear = async ({ nombre, descripcion, precio, stock, imagen, descuento, categoriaId }) => {
  const { rows } = await pool.query(
    `INSERT INTO productos (nombre, descripcion, precio, stock, imagen, descuento, categoria_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [nombre, descripcion, precio, stock, imagen, descuento, categoriaId]
  );
  return buscarPorId(rows[0].id);
};

const actualizar = async (id, { nombre, descripcion, precio, stock, imagen, descuento, categoriaId }) => {
  const { rows } = await pool.query(
    `UPDATE productos
     SET nombre = $2, descripcion = $3, precio = $4, stock = $5, imagen = $6, descuento = $7, categoria_id = $8
     WHERE id = $1 AND activo = TRUE RETURNING id`,
    [id, nombre, descripcion, precio, stock, imagen, descuento, categoriaId]
  );
  return rows[0] ? buscarPorId(id) : undefined;
};

const desactivar = async (id) => {
  const { rows } = await pool.query(
    `UPDATE productos SET activo = FALSE WHERE id = $1 RETURNING id, nombre, activo`,
    [id]
  );
  return rows[0];
};

const listarCategorias = async () => {
  const { rows } = await pool.query('SELECT id, slug, titulo FROM categorias ORDER BY id');
  return rows;
};

const existeCategoria = async (id) => {
  const { rows } = await pool.query('SELECT 1 FROM categorias WHERE id = $1', [id]);
  return rows.length > 0;
};

module.exports = { listar, buscarPorId, crear, actualizar, desactivar, listarCategorias, existeCategoria };