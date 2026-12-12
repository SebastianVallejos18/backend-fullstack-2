const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, pool, request, prepararBase, crearUsuario, token } = require('./helpers');
const { crearSlug } = require('../src/controllers/categoria.controller');

describe('CRUD de categorías', () => {
  let admin;
  let vendedor;
  let cliente;

  before(async () => {
    await prepararBase();
    await crearUsuario('Admin', 'admin@prueba.cl', 'ADMIN');
    await crearUsuario('Vendedor', 'vendedor@prueba.cl', 'VENDEDOR');
    await crearUsuario('Cliente', 'cliente@prueba.cl', 'CLIENTE');
    admin = await token('admin@prueba.cl');
    vendedor = await token('vendedor@prueba.cl');
    cliente = await token('cliente@prueba.cl');
  });
  after(() => pool.end());

  it('el slug se arma del título sin tildes ni espacios', () => {
    assert.equal(crearSlug('Guitarras Acústicas'), 'guitarras-acusticas');
    assert.equal(crearSlug('  Ukeleles & Más  '), 'ukeleles-mas');
  });

  it('READ: con sesión lista las 10 categorías con cuántos productos activos tiene cada una', async () => {
    const r = await request(app).get('/api/v1/categorias').set('Authorization', cliente);
    assert.equal(r.status, 200);
    assert.equal(r.body.length, 10);
    assert.ok(r.body.every((c) => typeof c.productos === 'number'));
    assert.equal((await request(app).get('/api/v1/categorias')).status, 401);
  });

  it('CREATE: el vendedor crea una categoría (201); el cliente no (403); nombre repetido (409); inválido (400)', async () => {
    const r = await request(app).post('/api/v1/categorias').set('Authorization', vendedor).send({ titulo: 'Ukeleles' });
    assert.equal(r.status, 201);
    assert.equal(r.body.slug, 'ukeleles');
    assert.equal(r.body.productos, 0);

    assert.equal((await request(app).post('/api/v1/categorias').set('Authorization', cliente).send({ titulo: 'Arpas' })).status, 403);
    assert.equal((await request(app).post('/api/v1/categorias').set('Authorization', admin).send({ titulo: 'ukeleles' })).status, 409);
    assert.equal((await request(app).post('/api/v1/categorias').set('Authorization', admin).send({ titulo: 'ab' })).status, 400);
  });

  it('asociar productos: un producto se puede mover a la categoría nueva y el catálogo lo muestra ahí', async () => {
    const { rows } = await pool.query("SELECT id FROM categorias WHERE slug = 'ukeleles'");
    const nueva = await request(app).post('/api/v1/productos').set('Authorization', vendedor)
      .send({ nombre: 'Ukelele Soprano', descripcion: 'Caoba', precio: 39990, stock: 5, categoria_id: rows[0].id });
    assert.equal(nueva.status, 201);
    assert.equal(nueva.body.categoria, 'Ukeleles');

    const lista = await request(app).get('/api/v1/categorias').set('Authorization', cliente);
    assert.equal(lista.body.find((c) => c.slug === 'ukeleles').productos, 1);
  });

  it('UPDATE: renombrar cambia también el slug (200)', async () => {
    const { rows } = await pool.query("SELECT id FROM categorias WHERE slug = 'ukeleles'");
    const r = await request(app).put(`/api/v1/categorias/${rows[0].id}`).set('Authorization', vendedor).send({ titulo: 'Ukeleles y Más' });
    assert.equal(r.status, 200);
    assert.equal(r.body.slug, 'ukeleles-y-mas');
    assert.equal((await request(app).put('/api/v1/categorias/9999').set('Authorization', admin).send({ titulo: 'Nada' })).status, 404);
  });

  it('regla de negocio: no se desactiva una categoría con productos activos (409); vacía sí, y deja de verse', async () => {
    const { rows } = await pool.query("SELECT id FROM categorias WHERE slug = 'ukeleles-y-mas'");
    const id = rows[0].id;
    assert.equal((await request(app).delete(`/api/v1/categorias/${id}`).set('Authorization', vendedor)).status, 403);

    const conProductos = await request(app).delete(`/api/v1/categorias/${id}`).set('Authorization', admin);
    assert.equal(conProductos.status, 409);
    assert.match(conProductos.body.error, /1 producto/);

    await pool.query("UPDATE productos SET activo = FALSE WHERE nombre = 'Ukelele Soprano'");
    const vacia = await request(app).delete(`/api/v1/categorias/${id}`).set('Authorization', admin);
    assert.equal(vacia.status, 200);
    assert.equal(vacia.body.activo, false);

    // Ya no aparece en el catálogo ni se pueden asignar productos a ella
    const publica = await request(app).get('/api/v1/productos/categorias').set('Authorization', cliente);
    assert.ok(!publica.body.some((c) => c.id === id));
    const asignar = await request(app).post('/api/v1/productos').set('Authorization', vendedor)
      .send({ nombre: 'Ukelele Tenor', descripcion: 'x', precio: 49990, stock: 2, categoria_id: id });
    assert.equal(asignar.status, 400);

    // El personal la sigue viendo con ?todas=true, y el admin la puede reactivar
    const todas = await request(app).get('/api/v1/categorias?todas=true').set('Authorization', admin);
    assert.ok(todas.body.some((c) => c.id === id && c.activo === false));
    const activar = await request(app).patch(`/api/v1/categorias/${id}/activar`).set('Authorization', admin);
    assert.equal(activar.body.activo, true);
  });
});