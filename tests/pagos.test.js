const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, pool, request, prepararBase, crearUsuario, token } = require('./helpers');
const mp = require('../src/config/mercadopago');

// Las pruebas no llaman a Mercado Pago de verdad: se reemplazan sus dos operaciones
// por versiones falsas que responden como lo haría la API de prueba.
let ultimaPreferencia;
mp.preferencias.create = async ({ body }) => {
  ultimaPreferencia = body;
  return { id: 'pref-123', init_point: 'https://www.mercadopago.cl/checkout/v1/redirect?pref_id=pref-123' };
};
let pagoFalso;
mp.pagos.get = async () => pagoFalso;

let pagosBuscados = [];
mp.pagos.search = async () => ({ results: pagosBuscados });

describe('Pago con Mercado Pago (Checkout Pro)', () => {
  let ana;
  let beto;
  let vendedor;
  let p1;
  let stockInicial;

  const comprar = async (cantidad) => {
    const r = await request(app).post('/api/v1/pedidos').set('Authorization', ana).send({
      metodo: 'DESPACHO', direccion: 'Av. Libertad 123', telefono: '+56912345678',
      items: [{ producto_id: p1, cantidad }],
    });
    return r.body;
  };
  const stockDe = async (id) => (await pool.query('SELECT stock FROM productos WHERE id = $1', [id])).rows[0].stock;

  before(async () => {
    await prepararBase();
    await pool.query('UPDATE productos SET stock = 10'); // Stock parejo (10) para que las cuentas de estas pruebas no dependan del stock real del Excel
    await crearUsuario('Ana', 'ana@prueba.cl', 'CLIENTE');
    await crearUsuario('Beto', 'beto@prueba.cl', 'CLIENTE');
    await crearUsuario('Vendedor', 'vendedor@prueba.cl', 'VENDEDOR');
    ana = await token('ana@prueba.cl');
    beto = await token('beto@prueba.cl');
    vendedor = await token('vendedor@prueba.cl');
    const { rows } = await pool.query('SELECT id, stock FROM productos ORDER BY id LIMIT 1');
    p1 = rows[0].id;
    stockInicial = rows[0].stock;
  });
  after(() => pool.end());

  it('el pedido nace con el pago PENDIENTE y el stock ya descontado (opción A)', async () => {
    const pedido = await comprar(2);
    assert.equal(pedido.estado_pago, 'PENDIENTE');
    assert.equal(await stockDe(p1), stockInicial - 2);
  });

  it('crea el cobro con los precios del pedido guardado y devuelve el link de pago (201)', async () => {
    const pedido = await comprar(1);
    const r = await request(app).post('/api/v1/pagos/preferencia').set('Authorization', ana).send({ pedido_id: pedido.id });
    assert.equal(r.status, 201);
    assert.match(r.body.init_point, /mercadopago/);
    assert.equal(ultimaPreferencia.external_reference, String(pedido.id));
    assert.equal(ultimaPreferencia.items[0].unit_price, pedido.items[0].precio_unitario);
    assert.equal(ultimaPreferencia.items[0].currency_id, 'CLP');
  });

  it('nadie paga un pedido ajeno (403), sin sesión (401) ni un vendedor (403)', async () => {
    const pedido = await comprar(1);
    const ajeno = await request(app).post('/api/v1/pagos/preferencia').set('Authorization', beto).send({ pedido_id: pedido.id });
    assert.equal(ajeno.status, 403);
    const sinToken = await request(app).post('/api/v1/pagos/preferencia').send({ pedido_id: pedido.id });
    assert.equal(sinToken.status, 401);
    const deVendedor = await request(app).post('/api/v1/pagos/preferencia').set('Authorization', vendedor).send({ pedido_id: pedido.id });
    assert.equal(deVendedor.status, 403);
  });

  it('pago aprobado: el pedido queda pagado y el vendedor ya puede despacharlo', async () => {
    const pedido = await comprar(1);
    pagoFalso = { id: 9001, status: 'approved', external_reference: String(pedido.id), transaction_amount: pedido.total };
    const r = await request(app).post('/api/v1/pagos/confirmar').set('Authorization', ana).send({ pago_id: 9001 });
    assert.equal(r.status, 200);
    assert.equal(r.body.estado_pago, 'APROBADO');

    const despachar = await request(app).patch(`/api/v1/pedidos/${pedido.id}/estado`)
      .set('Authorization', vendedor).send({ estado: 'DESPACHADO' });
    assert.equal(despachar.status, 200);

    // Ya pagado, no se puede volver a cobrar
    const otraVez = await request(app).post('/api/v1/pagos/preferencia').set('Authorization', ana).send({ pedido_id: pedido.id });
    assert.equal(otraVez.status, 409);
  });

  it('pago rechazado: el pedido se ANULA y el stock vuelve, una sola vez aunque se confirme dos veces', async () => {
    const antes = await stockDe(p1);
    const pedido = await comprar(3);
    assert.equal(await stockDe(p1), antes - 3);

    pagoFalso = { id: 9002, status: 'rejected', external_reference: String(pedido.id), transaction_amount: pedido.total };
    const r = await request(app).post('/api/v1/pagos/confirmar').set('Authorization', ana).send({ pago_id: 9002 });
    assert.equal(r.status, 200);
    assert.equal(r.body.estado_pago, 'RECHAZADO');
    assert.equal(r.body.estado, 'ANULADO');
    assert.equal(r.body.historial.at(-1).estado, 'ANULADO');
    assert.equal(r.body.historial.at(-1).detalle, 'Pago rechazado en Mercado Pago');
    assert.equal(await stockDe(p1), antes);

    await request(app).post('/api/v1/pagos/confirmar').set('Authorization', ana).send({ pago_id: 9002 });
    assert.equal(await stockDe(p1), antes);
  });

  it('pago pendiente: el pedido sigue PENDIENTE y no se puede despachar (409)', async () => {
    const pedido = await comprar(1);
    pagoFalso = { id: 9003, status: 'in_process', external_reference: String(pedido.id), transaction_amount: pedido.total };
    const r = await request(app).post('/api/v1/pagos/confirmar').set('Authorization', ana).send({ pago_id: 9003 });
    assert.equal(r.body.estado_pago, 'PENDIENTE');
    const despachar = await request(app).patch(`/api/v1/pedidos/${pedido.id}/estado`)
      .set('Authorization', vendedor).send({ estado: 'DESPACHADO' });
    assert.equal(despachar.status, 409);
  });

  it('verificar: sin volver a la tienda, busca el pago del pedido en Mercado Pago y lo registra', async () => {
    const pedido = await comprar(1);
    pagosBuscados = [];
    const sinPagos = await request(app).post('/api/v1/pagos/verificar').set('Authorization', ana).send({ pedido_id: pedido.id });
    assert.equal(sinPagos.status, 200);
    assert.equal(sinPagos.body.estado_pago, 'PENDIENTE');

    // Un intento rechazado y luego uno aprobado: manda el aprobado
    pagosBuscados = [
      { id: 9007, status: 'rejected', external_reference: String(pedido.id), transaction_amount: pedido.total },
      { id: 9006, status: 'approved', external_reference: String(pedido.id), transaction_amount: pedido.total },
    ];
    const r = await request(app).post('/api/v1/pagos/verificar').set('Authorization', ana).send({ pedido_id: pedido.id });
    assert.equal(r.status, 200);
    assert.equal(r.body.estado_pago, 'APROBADO');

    const ajeno = await request(app).post('/api/v1/pagos/verificar').set('Authorization', beto).send({ pedido_id: pedido.id });
    assert.equal(ajeno.status, 403);
  });


  it('monto distinto al total (409), pago de otro cliente (403) y pago_id inválido (400)', async () => {
    const pedido = await comprar(1);
    pagoFalso = { id: 9004, status: 'approved', external_reference: String(pedido.id), transaction_amount: 1 };
    const monto = await request(app).post('/api/v1/pagos/confirmar').set('Authorization', ana).send({ pago_id: 9004 });
    assert.equal(monto.status, 409);

    pagoFalso = { id: 9005, status: 'approved', external_reference: String(pedido.id), transaction_amount: pedido.total };
    const ajeno = await request(app).post('/api/v1/pagos/confirmar').set('Authorization', beto).send({ pago_id: 9005 });
    assert.equal(ajeno.status, 403);

    const invalido = await request(app).post('/api/v1/pagos/confirmar').set('Authorization', ana).send({ pago_id: 'abc' });
    assert.equal(invalido.status, 400);
  });
});