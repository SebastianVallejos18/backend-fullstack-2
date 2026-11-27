const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, pool, request, prepararBase, crearUsuario, token, CLAVE } = require('./helpers');

describe('Autenticación (registro, login y JWT)', () => {
  before(async () => {
    await prepararBase();
    await crearUsuario('Admin', 'admin@prueba.cl', 'ADMIN');
  });
  after(() => pool.end());

  it('registro crea un CLIENTE (201) y guarda la contraseña con hash', async () => {
    const r = await request(app).post('/api/v1/auth/registro')
      .send({ nombre: 'Ana', email: 'ana@prueba.cl', password: CLAVE });
    assert.equal(r.status, 201);
    assert.equal(r.body.rol, 'CLIENTE');
    assert.equal(r.body.password_hash, undefined); // nunca se devuelve el hash

    const { rows } = await pool.query('SELECT password_hash FROM usuarios WHERE email = $1', ['ana@prueba.cl']);
    assert.notEqual(rows[0].password_hash, CLAVE); // en la base no queda la clave en texto plano
    assert.match(rows[0].password_hash, /^\$2[aby]\$/); // formato bcrypt
  });

  it('registro con un email repetido responde 409', async () => {
    const r = await request(app).post('/api/v1/auth/registro')
      .send({ nombre: 'Otra Ana', email: 'ana@prueba.cl', password: CLAVE });
    assert.equal(r.status, 409);
  });

  it('registro con datos inválidos responde 400', async () => {
    const r = await request(app).post('/api/v1/auth/registro')
      .send({ nombre: 'X', email: 'no-es-email', password: '123' });
    assert.equal(r.status, 400);
  });

  it('login correcto devuelve 200 con token JWT y datos del usuario', async () => {
    const r = await request(app).post('/api/v1/auth/login')
      .send({ email: 'admin@prueba.cl', password: CLAVE });
    assert.equal(r.status, 200);
    assert.equal(r.body.token.split('.').length, 3); // header.payload.firma
    assert.equal(r.body.usuario.rol, 'ADMIN');
  });

  it('login con contraseña incorrecta responde 401', async () => {
    const r = await request(app).post('/api/v1/auth/login')
      .send({ email: 'admin@prueba.cl', password: 'otraClave99' });
    assert.equal(r.status, 401);
  });

  it('una ruta protegida sin token responde 401', async () => {
    const r = await request(app).get('/api/v1/usuarios');
    assert.equal(r.status, 401);
  });

  it('un token alterado responde 401', async () => {
    const valido = await token('admin@prueba.cl');
    const r = await request(app).get('/api/v1/usuarios').set('Authorization', valido + 'x');
    assert.equal(r.status, 401);
  });
});