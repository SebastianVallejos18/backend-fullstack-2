const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, pool, request, prepararBase, crearUsuario, token } = require('./helpers');

const punto = {
  nombre: 'Punto de retiro Quilpué', tipo: 'RETIRO', direccion: 'Av. Los Carrera 800, Quilpué',
  horario: 'Lun a Vie 10:00 - 18:00', latitud: -33.0469, longitud: -71.4425,
};

describe('Ubicaciones del mapa (tienda y puntos de retiro)', () => {
  let admin;
  let cliente;
  let idTienda;
  let idPunto;

  before(async () => {
    await prepararBase();
    await crearUsuario('Admin', 'admin@prueba.cl', 'ADMIN');
    await crearUsuario('Cliente', 'cliente@prueba.cl', 'CLIENTE');
    admin = await token('admin@prueba.cl');
    cliente = await token('cliente@prueba.cl');
  });
  after(() => pool.end());

  it('sin token responde 401', async () => {
    const r = await request(app).get('/api/v1/ubicaciones');
    assert.equal(r.status, 401);
  });

  it('con sesión, el cliente ve la tienda primero y los puntos de retiro, con coordenadas numéricas', async () => {
    const r = await request(app).get('/api/v1/ubicaciones').set('Authorization', cliente);
    assert.equal(r.status, 200);
    assert.equal(r.body.length, 3);
    assert.equal(r.body[0].tipo, 'TIENDA');
    assert.equal(typeof r.body[0].latitud, 'number');
    idTienda = r.body[0].id;
  });

  it('un CLIENTE no puede crear ni modificar ubicaciones (403)', async () => {
    const crear = await request(app).post('/api/v1/ubicaciones').set('Authorization', cliente).send(punto);
    assert.equal(crear.status, 403);
    const editar = await request(app).put('/api/v1/ubicaciones/' + idTienda).set('Authorization', cliente).send(punto);
    assert.equal(editar.status, 403);
  });

  it('CREATE: el ADMIN agrega un punto de retiro (201)', async () => {
    const r = await request(app).post('/api/v1/ubicaciones').set('Authorization', admin).send(punto);
    assert.equal(r.status, 201);
    assert.equal(r.body.latitud, -33.0469);
    idPunto = r.body.id;
  });

  it('datos inválidos (400) y una segunda tienda física (409)', async () => {
    const mala = await request(app).post('/api/v1/ubicaciones').set('Authorization', admin)
      .send({ ...punto, nombre: 'Fuera del mundo', latitud: 120 });
    assert.equal(mala.status, 400);
    const otraTienda = await request(app).post('/api/v1/ubicaciones').set('Authorization', admin)
      .send({ ...punto, nombre: 'Segunda tienda', tipo: 'TIENDA' });
    assert.equal(otraTienda.status, 409);
  });

  it('UPDATE: el ADMIN cambia la dirección y el marcador de la tienda (200)', async () => {
    const r = await request(app).put('/api/v1/ubicaciones/' + idTienda).set('Authorization', admin)
      .send({ nombre: 'Sonido Vivo - Tienda', direccion: 'Av. Libertad 1000, Viña del Mar', latitud: -33.0150, longitud: -71.5500 });
    assert.equal(r.status, 200);
    assert.equal(r.body.direccion, 'Av. Libertad 1000, Viña del Mar');
    assert.equal(r.body.tipo, 'TIENDA');
  });

  it('DELETE: la tienda física no se puede desactivar (409), un punto de retiro sí (200)', async () => {
    const tienda = await request(app).delete('/api/v1/ubicaciones/' + idTienda).set('Authorization', admin);
    assert.equal(tienda.status, 409);
    const r = await request(app).delete('/api/v1/ubicaciones/' + idPunto).set('Authorization', admin);
    assert.equal(r.status, 200);
    const lista = await request(app).get('/api/v1/ubicaciones').set('Authorization', cliente);
    assert.equal(lista.body.length, 3);
  });
});