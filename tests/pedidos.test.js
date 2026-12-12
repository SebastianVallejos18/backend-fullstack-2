const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, pool, request, prepararBase, crearUsuario, token, stockDe } = require('./helpers');

const entrega = { metodo: 'DESPACHO', direccion: 'Av. Libertad 123, Viña', telefono: '+56912345678' };

describe('Pedidos (flujo principal y regla de stock)', () => {
  let ana;
  let beto;
  let vendedor;
  let idPedidoAna;
  let p1;
  let p2;

  before(async () => {
    await prepararBase();
    await pool.query('UPDATE productos SET stock = 10'); // Stock parejo (10) para que las cuentas de estas pruebas no dependan del stock real del Excel
    await crearUsuario('Ana', 'ana@prueba.cl', 'CLIENTE');
    await crearUsuario('Beto', 'beto@prueba.cl', 'CLIENTE');
    await crearUsuario('Vendedor', 'vendedor@prueba.cl', 'VENDEDOR');
    ana = await token('ana@prueba.cl');
    beto = await token('beto@prueba.cl');
    vendedor = await token('vendedor@prueba.cl');
    const { rows } = await pool.query('SELECT id FROM productos ORDER BY id LIMIT 2');
    [p1, p2] = rows.map((fila) => fila.id);
  });
  after(() => pool.end());

  it('CREATE: el cliente crea un pedido (201), el total lo calcula el servidor y se descuenta el stock', async () => {
    const { rows } = await pool.query('SELECT precio, descuento FROM productos WHERE id = $1', [p1]);
    const esperado = Math.round(rows[0].precio * (1 - rows[0].descuento / 100)) * 2;

    const r = await request(app).post('/api/v1/pedidos').set('Authorization', ana)
      .send({ ...entrega, items: [{ producto_id: p1, cantidad: 2 }] });

    assert.equal(r.status, 201);
    assert.equal(r.body.estado, 'EN_PREPARACION');
    assert.equal(r.body.total, esperado);
    assert.equal(await stockDe(p1), 8); // 10 - 2
    idPedidoAna = r.body.id;
  });

  it('regla de negocio: sin stock responde 409 y la transacción no deja nada a medias', async () => {
    const r = await request(app).post('/api/v1/pedidos').set('Authorization', ana)
      .send({ ...entrega, items: [{ producto_id: p2, cantidad: 1 }, { producto_id: p1, cantidad: 999 }] });

    assert.equal(r.status, 409);
    assert.equal(await stockDe(p2), 10); // el descuento de p2 se deshizo (ROLLBACK)
    const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM pedidos');
    assert.equal(rows[0].n, 1); // no se creó un segundo pedido
  });

  it('regla de negocio: compras simultáneas no venden más unidades de las que hay', async () => {
    const compras = [1, 2, 3, 4].map(() =>
      request(app).post('/api/v1/pedidos').set('Authorization', beto)
        .send({ ...entrega, items: [{ producto_id: p2, cantidad: 3 }] })
    );
    const estados = (await Promise.all(compras)).map((r) => r.status);

    assert.equal(estados.filter((s) => s === 201).length, 3); // 3 x 3 = 9 de 10
    assert.equal(estados.filter((s) => s === 409).length, 1);
    assert.equal(await stockDe(p2), 1);
  });

  it('despacho sin dirección responde 400', async () => {
    const r = await request(app).post('/api/v1/pedidos').set('Authorization', ana)
      .send({ metodo: 'DESPACHO', telefono: '+56912345678', items: [{ producto_id: p1, cantidad: 1 }] });
    assert.equal(r.status, 400);
  });

  it('READ: cada cliente ve solo sus pedidos; el vendedor ve todos', async () => {
    const deAna = await request(app).get('/api/v1/pedidos').set('Authorization', ana);
    assert.ok(deAna.body.every((p) => p.cliente === 'Ana'));
    const todos = await request(app).get('/api/v1/pedidos').set('Authorization', vendedor);
    assert.equal(todos.body.length, 4);
  });

  it('un cliente no puede ver el detalle de un pedido ajeno (403)', async () => {
    const r = await request(app).get('/api/v1/pedidos/' + idPedidoAna).set('Authorization', beto);
    assert.equal(r.status, 403);
  });

   it('UPDATE: sin pago aprobado no se puede avanzar (409); pagado, avanza y no retrocede (409)', async () => {
    const sinPagar = await request(app).patch(`/api/v1/pedidos/${idPedidoAna}/estado`)
      .set('Authorization', vendedor).send({ estado: 'DESPACHADO' });
    assert.equal(sinPagar.status, 409);

    await pool.query("UPDATE pedidos SET estado_pago = 'APROBADO' WHERE id = $1", [idPedidoAna]);

   
    const avanzar = await request(app).patch(`/api/v1/pedidos/${idPedidoAna}/estado`)
      .set('Authorization', vendedor).send({ estado: 'DESPACHADO' });
    assert.equal(avanzar.status, 200);
    assert.equal(avanzar.body.estado, 'DESPACHADO');


    const retroceder = await request(app).patch(`/api/v1/pedidos/${idPedidoAna}/estado`)
      .set('Authorization', vendedor).send({ estado: 'EN_PREPARACION' });
    assert.equal(retroceder.status, 409);
  });

  it('un cliente no puede cambiar estados (403) y un vendedor no puede comprar (403)', async () => {
    const r1 = await request(app).patch(`/api/v1/pedidos/${idPedidoAna}/estado`)
      .set('Authorization', ana).send({ estado: 'ENTREGADO' });
    assert.equal(r1.status, 403);
    const r2 = await request(app).post('/api/v1/pedidos').set('Authorization', vendedor)
      .send({ ...entrega, items: [{ producto_id: p1, cantidad: 1 }] });
    assert.equal(r2.status, 403);
  });

  it('retiro: exige elegir una ubicación activa (400) y el pedido muestra dónde retirar', async () => {
    const retiro = { metodo: 'RETIRO', telefono: '+56912345678', items: [{ producto_id: p1, cantidad: 1 }] };

    const sinUbicacion = await request(app).post('/api/v1/pedidos').set('Authorization', ana).send(retiro);
    assert.equal(sinUbicacion.status, 400);

    const inexistente = await request(app).post('/api/v1/pedidos').set('Authorization', ana)
      .send({ ...retiro, ubicacion_retiro_id: 999 });
    assert.equal(inexistente.status, 400);

    const { rows } = await pool.query("SELECT id FROM ubicaciones WHERE tipo = 'RETIRO' ORDER BY id LIMIT 1");
    const r = await request(app).post('/api/v1/pedidos').set('Authorization', ana)
      .send({ ...retiro, ubicacion_retiro_id: rows[0].id });
    assert.equal(r.status, 201);
    assert.equal(r.body.retiro_nombre, 'Punto de retiro Reñaca');
    assert.equal(typeof r.body.retiro_latitud, 'number');
    assert.equal(r.body.direccion, null);
  });

  it('historial: registra la creación y cada cambio de estado con quién lo hizo, y el código de seguimiento', async () => {
    const r = await request(app).post('/api/v1/pedidos').set('Authorization', ana)
      .send({ ...entrega, items: [{ producto_id: p2, cantidad: 1 }] });
    const id = r.body.id;
    assert.deepEqual(r.body.historial.map((h) => h.estado), ['EN_PREPARACION']);
    await pool.query("UPDATE pedidos SET estado_pago = 'APROBADO' WHERE id = $1", [id]);

    // Código de seguimiento inválido (400) y solo al despachar (400)
    const malo = await request(app).patch(`/api/v1/pedidos/${id}/estado`).set('Authorization', vendedor)
      .send({ estado: 'DESPACHADO', codigo_seguimiento: 'a b' });
    assert.equal(malo.status, 400);

    const despachar = await request(app).patch(`/api/v1/pedidos/${id}/estado`).set('Authorization', vendedor)
      .send({ estado: 'DESPACHADO', codigo_seguimiento: 'cx-12345678' });
    assert.equal(despachar.status, 200);
    assert.equal(despachar.body.codigo_seguimiento, 'CX-12345678');

    const entregar = await request(app).patch(`/api/v1/pedidos/${id}/estado`).set('Authorization', vendedor)
      .send({ estado: 'ENTREGADO', codigo_seguimiento: 'CX-999999' });
    assert.equal(entregar.status, 400);
    const entregado = await request(app).patch(`/api/v1/pedidos/${id}/estado`).set('Authorization', vendedor)
      .send({ estado: 'ENTREGADO' });

    // El cliente ve el historial completo de su pedido
    const detalle = await request(app).get(`/api/v1/pedidos/${id}`).set('Authorization', ana);
    assert.equal(entregado.status, 200);
    assert.deepEqual(detalle.body.historial.map((h) => h.estado), ['EN_PREPARACION', 'DESPACHADO', 'ENTREGADO']);
    assert.equal(detalle.body.historial[1].usuario, 'Vendedor');
    assert.equal(detalle.body.historial[1].detalle, 'Código de seguimiento: CX-12345678');
    assert.equal(detalle.body.codigo_seguimiento, 'CX-12345678');
  });

  it('historial por usuario: el ADMIN ve los pedidos de un usuario; el vendedor y el cliente no (403)', async () => {
    await crearUsuario('Admin', 'admin@prueba.cl', 'ADMIN');
    const admin = await token('admin@prueba.cl');
    const { rows } = await pool.query("SELECT id FROM usuarios WHERE email IN ('ana@prueba.cl', 'beto@prueba.cl') ORDER BY email");
    const [idAna, idBeto] = rows.map((fila) => fila.id);

    const deAna = await request(app).get(`/api/v1/pedidos?usuario_id=${idAna}`).set('Authorization', admin);
    assert.equal(deAna.status, 200);
    assert.ok(deAna.body.length > 0);
    assert.ok(deAna.body.every((pedido) => pedido.usuario_id === idAna));

    const deBeto = await request(app).get(`/api/v1/pedidos?usuario_id=${idBeto}`).set('Authorization', admin);
    assert.ok(deBeto.body.every((pedido) => pedido.usuario_id === idBeto));

    assert.equal((await request(app).get(`/api/v1/pedidos?usuario_id=${idAna}`).set('Authorization', vendedor)).status, 403);
    assert.equal((await request(app).get(`/api/v1/pedidos?usuario_id=${idAna}`).set('Authorization', beto)).status, 403);
    assert.equal((await request(app).get('/api/v1/pedidos?usuario_id=abc').set('Authorization', admin)).status, 400);
  });
});