const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, pool, request, prepararBase, crearUsuario, token } = require('./helpers');

// Inserta un pedido con fecha fija (hora de Chile) para probar los rangos y la agrupación
async function pedidoEnFecha(usuarioId, productoId, cantidad, precio, fechaChile) {
    const { rows } = await pool.query(
    `INSERT INTO pedidos (usuario_id, metodo, direccion, telefono, total, estado_pago, creado_en)
     VALUES ($1, 'DESPACHO', 'Av. Libertad 123', '+56912345678', $2, 'APROBADO', ($3::timestamp AT TIME ZONE 'America/Santiago'))
     RETURNING id`,
    [usuarioId, cantidad * precio, fechaChile]
  );
  await pool.query(
    'INSERT INTO detalle_pedido (pedido_id, producto_id, cantidad, precio_unitario) VALUES ($1, $2, $3, $4)',
    [rows[0].id, productoId, cantidad, precio]
  );
}

describe('Resumen de ventas por período (solo ADMIN)', () => {
  let admin;
  let vendedor;
  let cliente;

  before(async () => {
    await prepararBase();
    await crearUsuario('Admin', 'admin@prueba.cl', 'ADMIN');
    await crearUsuario('Vendedor', 'vendedor@prueba.cl', 'VENDEDOR');
    const idCliente = await crearUsuario('Cliente', 'cliente@prueba.cl', 'CLIENTE');
    admin = await token('admin@prueba.cl');
    vendedor = await token('vendedor@prueba.cl');
    cliente = await token('cliente@prueba.cl');

    const { rows } = await pool.query('SELECT id FROM productos ORDER BY id LIMIT 2');
    const [p1, p2] = rows.map((fila) => fila.id);
    // Enero: 2 pedidos el mismo día (uno a las 23:30 de Chile, que en UTC ya es el día siguiente)
    await pedidoEnFecha(idCliente, p1, 2, 10000, '2026-01-15 10:00');
    await pedidoEnFecha(idCliente, p2, 1, 50000, '2026-01-15 23:30');
    // Febrero: 1 pedido
    await pedidoEnFecha(idCliente, p1, 3, 10000, '2026-02-03 12:00');
    // Fuera del rango consultado
    await pedidoEnFecha(idCliente, p2, 9, 50000, '2026-03-01 09:00');
  });
  after(() => pool.end());

  it('sin token 401; VENDEDOR y CLIENTE no ven el reporte (403)', async () => {
    assert.equal((await request(app).get('/api/v1/pedidos/resumen')).status, 401);
    assert.equal((await request(app).get('/api/v1/pedidos/resumen').set('Authorization', vendedor)).status, 403);
    assert.equal((await request(app).get('/api/v1/pedidos/resumen').set('Authorization', cliente)).status, 403);
  });

  it('el ADMIN ve totales, ventas por día (hora de Chile) y productos más vendidos del período', async () => {
    const r = await request(app).get('/api/v1/pedidos/resumen?desde=2026-01-01&hasta=2026-02-28')
      .set('Authorization', admin);

    assert.equal(r.status, 200);
    assert.deepEqual(r.body.totales, { pedidos: 3, unidades: 6, monto: 100000, ticket_promedio: 33333 });
    assert.deepEqual(r.body.por_periodo, [
      { periodo: '2026-01-15', pedidos: 2, monto: 70000 },
      { periodo: '2026-02-03', pedidos: 1, monto: 30000 },
    ]);
    assert.equal(r.body.mas_vendidos[0].unidades, 5);
    assert.equal(r.body.mas_vendidos[0].monto, 50000);
  });

  it('agrupar=mes suma los pedidos de cada mes', async () => {
    const r = await request(app).get('/api/v1/pedidos/resumen?desde=2026-01-01&hasta=2026-03-31&agrupar=mes')
      .set('Authorization', admin);

    assert.equal(r.status, 200);
    assert.deepEqual(r.body.por_periodo.map((fila) => fila.periodo), ['2026-01', '2026-02', '2026-03']);
    assert.equal(r.body.totales.pedidos, 4);
  });

  it('un período sin ventas responde 200 con todo en cero', async () => {
    const r = await request(app).get('/api/v1/pedidos/resumen?desde=2025-06-01&hasta=2025-06-30')
      .set('Authorization', admin);

    assert.equal(r.status, 200);
    assert.deepEqual(r.body.totales, { pedidos: 0, unidades: 0, monto: 0, ticket_promedio: 0 });
    assert.deepEqual(r.body.por_periodo, []);
  });

  it('fechas inválidas, rango invertido o agrupación desconocida responden 400', async () => {
    const consultas = ['desde=2026-02-31&hasta=2026-03-01', 'desde=ayer', 'desde=2026-03-01&hasta=2026-01-01', 'agrupar=semana'];
    for (const consulta of consultas) {
      const r = await request(app).get('/api/v1/pedidos/resumen?' + consulta).set('Authorization', admin);
      assert.equal(r.status, 400, consulta);
    }
  });

  it('pedidos por estado: cuenta todos los pedidos del período por estado de entrega y de pago', async () => {
    // Además de los 3 pedidos pagados de enero y febrero, uno pendiente y uno anulado en febrero
    const { rows } = await pool.query("SELECT id FROM usuarios WHERE email = 'cliente@prueba.cl'");
    await pool.query(
      `INSERT INTO pedidos (usuario_id, metodo, direccion, telefono, total, estado, estado_pago, creado_en) VALUES
       ($1, 'DESPACHO', 'Av. 1', '+56912345678', 7000, 'EN_PREPARACION', 'PENDIENTE', '2026-02-10 12:00-03'),
       ($1, 'DESPACHO', 'Av. 1', '+56912345678', 9000, 'ANULADO', 'RECHAZADO', '2026-02-11 12:00-03')`,
      [rows[0].id]
    );

    const r = await request(app).get('/api/v1/pedidos/estados?desde=2026-01-01&hasta=2026-02-28').set('Authorization', admin);

    assert.equal(r.status, 200);
    assert.equal(r.body.total_pedidos, 5);
    // Siempre vienen los 4 estados de entrega y los 3 de pago, aunque alguno tenga 0
    assert.deepEqual(r.body.por_estado.map((f) => [f.estado, f.pedidos]),
      [['EN_PREPARACION', 4], ['DESPACHADO', 0], ['ENTREGADO', 0], ['ANULADO', 1]]);
    assert.deepEqual(r.body.por_pago.map((f) => [f.estado, f.pedidos]),
      [['PENDIENTE', 1], ['APROBADO', 3], ['RECHAZADO', 1]]);
    assert.equal(r.body.por_pago.find((f) => f.estado === 'APROBADO').monto, 100000);
  });

  it('pedidos por estado: solo ADMIN (403) y fechas inválidas (400)', async () => {
    assert.equal((await request(app).get('/api/v1/pedidos/estados').set('Authorization', vendedor)).status, 403);
    assert.equal((await request(app).get('/api/v1/pedidos/estados').set('Authorization', cliente)).status, 403);
    assert.equal((await request(app).get('/api/v1/pedidos/estados?desde=2026-02-31').set('Authorization', admin)).status, 400);
    // Sin fechas usa los últimos 30 días
    const r = await request(app).get('/api/v1/pedidos/estados').set('Authorization', admin);
    assert.equal(r.status, 200);
    assert.equal(r.body.por_estado.length, 4);
  });
});