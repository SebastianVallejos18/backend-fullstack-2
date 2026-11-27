const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, pool, request, prepararBase, crearUsuario, token, CLAVE } = require('./helpers');

describe('CRUD de usuarios (solo ADMIN)', () => {
  let admin;
  let cliente;
  let idAdmin;
  let idCreado;

  before(async () => {
    await prepararBase();
    idAdmin = await crearUsuario('Admin', 'admin@prueba.cl', 'ADMIN');
    await crearUsuario('Cliente', 'cliente@prueba.cl', 'CLIENTE');
    admin = await token('admin@prueba.cl');
    cliente = await token('cliente@prueba.cl');
  });
  after(() => pool.end());

  it('CREATE: el admin crea un vendedor (201)', async () => {
    const r = await request(app).post('/api/v1/usuarios').set('Authorization', admin)
      .send({ nombre: 'Vendedor', email: 'vendedor@prueba.cl', password: CLAVE, rol: 'VENDEDOR' });
    assert.equal(r.status, 201);
    assert.equal(r.body.rol, 'VENDEDOR');
    idCreado = r.body.id;
  });

  it('READ: el admin lista todos los usuarios (200)', async () => {
    const r = await request(app).get('/api/v1/usuarios').set('Authorization', admin);
    assert.equal(r.status, 200);
    assert.equal(r.body.length, 3);
  });

  it('UPDATE: el admin cambia nombre y email (200)', async () => {
    const r = await request(app).put('/api/v1/usuarios/' + idCreado).set('Authorization', admin)
      .send({ nombre: 'Vendedor Editado', email: 'nuevo@prueba.cl' });
    assert.equal(r.status, 200);
    assert.equal(r.body.nombre, 'Vendedor Editado');
    assert.equal(r.body.email, 'nuevo@prueba.cl');
  });

  it('DELETE: desactivar es borrado lógico y el usuario ya no puede iniciar sesión', async () => {
    const r = await request(app).delete('/api/v1/usuarios/' + idCreado).set('Authorization', admin);
    assert.equal(r.status, 200);
    assert.equal(r.body.activo, false);

    const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM usuarios WHERE id = $1', [idCreado]);
    assert.equal(rows[0].n, 1); // la fila sigue en la base

    const login = await request(app).post('/api/v1/auth/login').send({ email: 'nuevo@prueba.cl', password: CLAVE });
    assert.equal(login.status, 401);
  });

  it('activar devuelve el acceso al usuario (200)', async () => {
    const r = await request(app).patch(`/api/v1/usuarios/${idCreado}/activar`).set('Authorization', admin);
    assert.equal(r.status, 200);
    assert.equal(r.body.activo, true);
  });

  it('regla de negocio: no se puede desactivar al último administrador (409)', async () => {
    const r = await request(app).delete('/api/v1/usuarios/' + idAdmin).set('Authorization', admin);
    assert.equal(r.status, 409);
  });

  it('crear con un email repetido responde 409', async () => {
    const r = await request(app).post('/api/v1/usuarios').set('Authorization', admin)
      .send({ nombre: 'Repetido', email: 'cliente@prueba.cl', password: CLAVE, rol: 'CLIENTE' });
    assert.equal(r.status, 409);
  });

  it('un CLIENTE no puede listar usuarios (403)', async () => {
    const r = await request(app).get('/api/v1/usuarios').set('Authorization', cliente);
    assert.equal(r.status, 403);
  });
});