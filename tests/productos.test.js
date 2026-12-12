const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, pool, request, prepararBase, crearUsuario, token } = require('./helpers');

const nuevo = {
  nombre: 'Ukelele de Prueba', descripcion: 'Caoba', precio: 49990, stock: 5,
  imagen: '/guitarra.jpeg', descuento: 0, categoria_id: 1,
};

describe('Catálogo de productos', () => {
  let admin;
  let vendedor;
  let cliente;
  let idProducto;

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

  it('el catálogo exige sesión: sin token responde 401', async () => {
    const productos = await request(app).get('/api/v1/productos');
    assert.equal(productos.status, 401);
    const categorias = await request(app).get('/api/v1/productos/categorias');
    assert.equal(categorias.status, 401);
  });

  it('con sesión (cualquier rol) trae los 51 productos con su categoría', async () => {
    const r = await request(app).get('/api/v1/productos').set('Authorization', cliente);
    assert.equal(r.status, 200);
    assert.equal(r.body.length, 51);
    assert.ok(r.body[0].categoria);
  });

  it('con sesión trae las 10 categorías', async () => {
    const r = await request(app).get('/api/v1/productos/categorias').set('Authorization', cliente);
    assert.equal(r.status, 200);
    assert.equal(r.body.length, 10);
  });

  it('CREATE: un VENDEDOR crea un producto (201)', async () => {
    const r = await request(app).post('/api/v1/productos').set('Authorization', vendedor).send(nuevo);
    assert.equal(r.status, 201);
    assert.equal(r.body.categoria, 'Guitarras Acústicas');
    idProducto = r.body.id;
  });

  it('un CLIENTE no puede crear productos (403)', async () => {
    const r = await request(app).post('/api/v1/productos').set('Authorization', cliente)
      .send({ ...nuevo, nombre: 'Otro' });
    assert.equal(r.status, 403);
  });

  it('nombre repetido (409) y categoría inexistente (400)', async () => {
    const repetido = await request(app).post('/api/v1/productos').set('Authorization', admin).send(nuevo);
    assert.equal(repetido.status, 409);
    const sinCategoria = await request(app).post('/api/v1/productos').set('Authorization', admin)
      .send({ ...nuevo, nombre: 'Sin categoría', categoria_id: 999 });
    assert.equal(sinCategoria.status, 400);
  });

  it('UPDATE: el vendedor actualiza el stock (200)', async () => {
    const r = await request(app).put('/api/v1/productos/' + idProducto).set('Authorization', vendedor)
      .send({ ...nuevo, stock: 20 });
    assert.equal(r.status, 200);
    assert.equal(r.body.stock, 20);
  });

  it('DELETE: el vendedor no puede desactivar (403), el admin sí (200) y deja de verse (404)', async () => {
    const comoVendedor = await request(app).delete('/api/v1/productos/' + idProducto).set('Authorization', vendedor);
    assert.equal(comoVendedor.status, 403);
    const comoAdmin = await request(app).delete('/api/v1/productos/' + idProducto).set('Authorization', admin);
    assert.equal(comoAdmin.status, 200);
    const despues = await request(app).get('/api/v1/productos/' + idProducto).set('Authorization', admin);
    assert.equal(despues.status, 404);
  });

  it('el catálogo trae código, marca, modelo y el stock real del Excel', async () => {
    const r = await request(app).get('/api/v1/productos').set('Authorization', cliente);
    const folk = r.body.find((p) => p.codigo === 'GA001');
    assert.equal(folk.nombre, 'Guitarra Acústica Folk');
    assert.equal(folk.marca, 'Yamaha');
    assert.equal(folk.modelo, 'F310');
    assert.equal(folk.stock, 8);
    assert.equal(folk.stock_minimo, 3);
  });

  it('stock crítico: calculado en la base (stock <= mínimo), solo VENDEDOR y ADMIN', async () => {
    const r = await request(app).get('/api/v1/productos/criticos').set('Authorization', vendedor);
    assert.equal(r.status, 200);
    assert.ok(r.body.length > 0);
    assert.ok(r.body.every((p) => p.stock <= p.stock_minimo));
    // ordenados de menor a mayor stock
    assert.deepEqual(r.body.map((p) => p.stock), [...r.body.map((p) => p.stock)].sort((a, b) => a - b));

    const deCliente = await request(app).get('/api/v1/productos/criticos').set('Authorization', cliente);
    assert.equal(deCliente.status, 403);
  });

  it('al subir el stock mínimo de un producto, pasa a ser crítico (y al reponer stock, sale)', async () => {
    const { body: folk } = await request(app).get('/api/v1/productos').set('Authorization', vendedor)
      .then((r) => ({ body: r.body.find((p) => p.codigo === 'GA001') }));
    const datos = {
      codigo: folk.codigo, nombre: folk.nombre, marca: folk.marca, modelo: folk.modelo, descripcion: folk.descripcion,
      precio: folk.precio, stock: folk.stock, imagen: folk.imagen, descuento: folk.descuento, categoria_id: folk.categoria_id,
    };
    const criticos = async () => (await request(app).get('/api/v1/productos/criticos').set('Authorization', vendedor)).body.map((p) => p.id);

    await request(app).put(`/api/v1/productos/${folk.id}`).set('Authorization', vendedor).send({ ...datos, stock_minimo: 10 });
    assert.ok((await criticos()).includes(folk.id));

    await request(app).put(`/api/v1/productos/${folk.id}`).set('Authorization', vendedor).send({ ...datos, stock: 30, stock_minimo: 10 });
    assert.ok(!(await criticos()).includes(folk.id));
  });

  it('código repetido (409) y stock mínimo negativo (400)', async () => {
    const repetido = await request(app).post('/api/v1/productos').set('Authorization', vendedor)
      .send({ ...nuevo, nombre: 'Otro Ukelele', codigo: 'GA001' });
    assert.equal(repetido.status, 409);
    assert.match(repetido.body.error, /código/);

    const negativo = await request(app).post('/api/v1/productos').set('Authorization', vendedor)
      .send({ ...nuevo, nombre: 'Otro Ukelele', stock_minimo: -1 });
    assert.equal(negativo.status, 400);
  });
});