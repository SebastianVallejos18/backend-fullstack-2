// Utilidades compartidas por las pruebas de integración.
// Se usa una base de datos SEPARADA (sonidovivo_test) que se borra y recrea en cada archivo.
process.env.DB_NAME = process.env.DB_NAME_TEST || 'sonidovivo_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'secreto-solo-para-pruebas';

const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const pool = require('../src/config/db');
const app = require('../src/app');

const CLAVE = 'Clave1234';

// Protección: nunca borrar una base que no sea de pruebas
if (!process.env.DB_NAME.endsWith('_test')) {
  throw new Error(`Las pruebas solo corren sobre una base que termine en _test (actual: ${process.env.DB_NAME})`);
}

// Borra todas las tablas y las crea de nuevo con los mismos scripts SQL del proyecto
async function prepararBase() {
  await pool.query('DROP TABLE IF EXISTS pedido_estados, ubicaciones, detalle_pedido, pedidos, productos, categorias, usuarios CASCADE');
  const scripts = ['usuarios.sql', 'productos.sql', 'categorias_y_catalogo.sql', 'catalogo_inicial.sql', 'pedidos.sql', 'ubicaciones.sql', 'pedidos_retiro.sql', 'pagos.sql', 'stock_critico.sql', 'historial.sql', 'perfil.sql', 'categorias_crud.sql'];
  for (const archivo of scripts) {
    await pool.query(fs.readFileSync(path.join(__dirname, '..', 'sql', archivo), 'utf8'));
  }
}

async function crearUsuario(nombre, email, rol) {
  const hash = await bcrypt.hash(CLAVE, 10);
  const { rows } = await pool.query(
    'INSERT INTO usuarios (nombre, email, password_hash, rol) VALUES ($1, $2, $3, $4) RETURNING id',
    [nombre, email, hash, rol]
  );
  return rows[0].id;
}

// Hace login de verdad contra la API y devuelve el header Authorization listo para usar
async function token(email) {
  const respuesta = await request(app).post('/api/v1/auth/login').send({ email, password: CLAVE });
  return 'Bearer ' + respuesta.body.token;
}

async function stockDe(productoId) {
  const { rows } = await pool.query('SELECT stock FROM productos WHERE id = $1', [productoId]);
  return rows[0].stock;
}

module.exports = { app, pool, request, prepararBase, crearUsuario, token, stockDe, CLAVE };