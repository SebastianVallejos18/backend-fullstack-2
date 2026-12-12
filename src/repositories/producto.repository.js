const db = require('../config/db');
const pool = db.pool || db;

// JOIN con categorias: cada producto trae el nombre de su categoría
const SELECT_PRODUCTO = `
  SELECT p.id, p.codigo, p.nombre, p.marca, p.modelo, p.descripcion, p.precio, p.stock, p.stock_minimo,
         p.imagen, p.descuento, p.activo, p.categoria_id, c.slug AS categoria_slug, c.titulo AS categoria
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

const crear = async ({ codigo, nombre, marca, modelo, descripcion, precio, stock, stockMinimo, imagen, descuento, categoriaId }) => {
  const { rows } = await pool.query(
    `INSERT INTO productos (codigo, nombre, marca, modelo, descripcion, precio, stock, stock_minimo, imagen, descuento, categoria_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [codigo, nombre, marca, modelo, descripcion, precio, stock, stockMinimo, imagen, descuento, categoriaId]
  );
  return buscarPorId(rows[0].id);
};

const actualizar = async (id, { codigo, nombre, marca, modelo, descripcion, precio, stock, stockMinimo, imagen, descuento, categoriaId }) => {
  const { rows } = await pool.query(
    `UPDATE productos
     SET codigo = $2, nombre = $3, marca = $4, modelo = $5, descripcion = $6, precio = $7, stock = $8,
         stock_minimo = $9, imagen = $10, descuento = $11, categoria_id = $12
     WHERE id = $1 AND activo = TRUE RETURNING id`,
    [id, codigo, nombre, marca, modelo, descripcion, precio, stock, stockMinimo, imagen, descuento, categoriaId]
  );
  return rows[0] ? buscarPorId(id) : undefined;
};

// Stock crítico: productos activos cuyo stock llegó a su mínimo (o menos). Los agotados primero.
const listarCriticos = async () => {
  const { rows } = await pool.query(
    `${SELECT_PRODUCTO} WHERE p.activo = TRUE AND p.stock <= p.stock_minimo ORDER BY p.stock, p.nombre`
  );
  return rows;
};

const desactivar = async (id) => {
  const { rows } = await pool.query(
    `UPDATE productos SET activo = FALSE WHERE id = $1 RETURNING id, nombre, activo`,
    [id]
  );
  return rows[0];
};

const listarCategorias = async () => {
  const { rows } = await pool.query('SELECT id, slug, titulo FROM categorias WHERE activo = TRUE ORDER BY id');
  return rows;
};

const existeCategoria = async (id) => {
  const { rows } = await pool.query('SELECT 1 FROM categorias WHERE id = $1 AND activo = TRUE', [id]);
  return rows.length > 0;
};

module.exports = { listar, buscarPorId, crear, actualizar, listarCriticos, desactivar, listarCategorias, existeCategoria };