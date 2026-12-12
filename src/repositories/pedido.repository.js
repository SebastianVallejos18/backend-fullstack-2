const db = require('../config/db');
const pool = db.pool || db;

// Error con código HTTP para que el controller sepa qué responder
class ErrorNegocio extends Error {
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
  }
}

// LEFT JOIN: los pedidos con despacho no tienen ubicación de retiro
const SELECT_PEDIDO = `
  SELECT p.id, p.usuario_id, u.nombre AS cliente, u.email, p.metodo, p.direccion,
         p.telefono, p.estado, p.estado_pago, p.codigo_seguimiento,  p.total, p.creado_en, 
         p.ubicacion_retiro_id, r.nombre AS retiro_nombre, r.tipo AS retiro_tipo,
         r.direccion AS retiro_direccion, r.latitud::float AS retiro_latitud, r.longitud::float AS retiro_longitud
  FROM pedidos p
  JOIN usuarios u ON u.id = p.usuario_id
  LEFT JOIN ubicaciones r ON r.id = p.ubicacion_retiro_id`;

// Guarda un cambio de estado en el historial. Recibe el cliente de la transacción en curso.
const registrarEstado = (cliente, pedidoId, estado, usuarioId, detalle) =>
  cliente.query(
    'INSERT INTO pedido_estados (pedido_id, estado, usuario_id, detalle) VALUES ($1, $2, $3, $4)',
    [pedidoId, estado, usuarioId, detalle]
  );

// Crea el pedido y descuenta stock en UNA transacción:
// si un producto falla, no queda nada a medias (ROLLBACK)
const crear = async ({ usuarioId, metodo, direccion, telefono, ubicacionRetiroId, items }) => {
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');

    if (ubicacionRetiroId) {
      const { rows } = await cliente.query(
        'SELECT 1 FROM ubicaciones WHERE id = $1 AND activo = TRUE',
        [ubicacionRetiroId]
      );
      if (rows.length === 0) throw new ErrorNegocio(400, 'El punto de retiro no existe o no está disponible');
    }

    let total = 0;
    const lineas = [];
    for (const item of items) {
      // UPDATE condicional y atómico: solo descuenta si alcanza el stock.
      // Si dos compras llegan a la vez por la última unidad, solo una lo logra.
      const { rows } = await cliente.query(
        `UPDATE productos SET stock = stock - $2::int
         WHERE id = $1 AND activo = TRUE AND stock >= $2::int
         RETURNING id, nombre, precio, descuento`,
        [item.producto_id, item.cantidad]
      );
      if (rows.length === 0) {
        const { rows: existe } = await cliente.query(
          'SELECT nombre, stock FROM productos WHERE id = $1 AND activo = TRUE',
          [item.producto_id]
        );
        if (existe.length === 0) {
          throw new ErrorNegocio(400, `El producto ${item.producto_id} no existe`);
        }
        throw new ErrorNegocio(409, `Stock insuficiente para "${existe[0].nombre}" (quedan ${existe[0].stock})`);
      }
      const producto = rows[0];
      // El precio lo calcula el servidor, con el descuento vigente
      const precioUnitario = Math.round(producto.precio * (1 - producto.descuento / 100));
      total += precioUnitario * item.cantidad;
      lineas.push({ productoId: producto.id, cantidad: item.cantidad, precioUnitario });
    }

    const { rows } = await cliente.query(
      `INSERT INTO pedidos (usuario_id, metodo, direccion, telefono, total, ubicacion_retiro_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [usuarioId, metodo, direccion, telefono, total, ubicacionRetiroId]
    );
    const pedidoId = rows[0].id;
    await registrarEstado(cliente, pedidoId, 'EN_PREPARACION', usuarioId, 'Pedido creado');

    for (const linea of lineas) {
      await cliente.query(
        `INSERT INTO detalle_pedido (pedido_id, producto_id, cantidad, precio_unitario)
         VALUES ($1, $2, $3, $4)`,
        [pedidoId, linea.productoId, linea.cantidad, linea.precioUnitario]
      );
    }

    await cliente.query('COMMIT');
    return pedidoId;
  } catch (err) {
    await cliente.query('ROLLBACK');
    throw err;
  } finally {
    cliente.release();
  }
};

// usuarioId = null -> todos los pedidos (vendedor/admin)
const listar = async (usuarioId) => {
  const { rows } = usuarioId
    ? await pool.query(`${SELECT_PEDIDO} WHERE p.usuario_id = $1 ORDER BY p.id DESC`, [usuarioId])
    : await pool.query(`${SELECT_PEDIDO} ORDER BY p.id DESC`);
  return rows;
};

const buscarPorId = async (id) => {
  const { rows } = await pool.query(`${SELECT_PEDIDO} WHERE p.id = $1`, [id]);
  if (!rows[0]) return undefined;
  const { rows: items } = await pool.query(
    `SELECT d.producto_id, pr.nombre, pr.imagen, d.cantidad, d.precio_unitario
     FROM detalle_pedido d
     JOIN productos pr ON pr.id = d.producto_id
     WHERE d.pedido_id = $1 ORDER BY pr.nombre`,
    [id]
  );
  // Historial: cada cambio de estado, con quién lo hizo y cuándo
  const { rows: historial } = await pool.query(
    `SELECT h.estado, h.detalle, h.creado_en, u.nombre AS usuario
     FROM pedido_estados h
     LEFT JOIN usuarios u ON u.id = h.usuario_id
     WHERE h.pedido_id = $1 ORDER BY h.creado_en, h.id`,
    [id]
  );
  return { ...rows[0], items, historial };
};

// Cambia el estado y lo deja en el historial en UNA transacción.
// Al despachar se puede guardar el código de seguimiento del envío.
const cambiarEstado = async (id, estado, { usuarioId, codigoSeguimiento } = {}) => {
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    await cliente.query(
      'UPDATE pedidos SET estado = $2, codigo_seguimiento = COALESCE($3, codigo_seguimiento) WHERE id = $1',
      [id, estado, codigoSeguimiento ?? null]
    );
    const detalle = codigoSeguimiento ? `Código de seguimiento: ${codigoSeguimiento}` : null;
    await registrarEstado(cliente, id, estado, usuarioId ?? null, detalle);
    await cliente.query('COMMIT');
  } catch (err) {
    await cliente.query('ROLLBACK');
    throw err;
  } finally {
    cliente.release();
  }
  return buscarPorId(id);
};

// Registra el resultado del pago en UNA transacción.
// - aprobado: el pedido queda pagado y sigue su curso (EN_PREPARACION).
// - rechazado: el pedido se ANULA y el stock que se había descontado vuelve.
// Solo actúa si el pago seguía PENDIENTE: si llega dos veces el mismo aviso,
// no devuelve el stock dos veces.
// ---------- Pago con Mercado Pago ----------
// Guarda el id del cobro creado en Mercado Pago (la "preferencia")
const guardarPreferencia = async (pedidoId, preferenciaId) => {
  await pool.query('UPDATE pedidos SET mp_preferencia_id = $2 WHERE id = $1', [pedidoId, preferenciaId]);
};


const registrarResultadoPago = async (pedidoId, { aprobado, mpPagoId }) => {
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    // FOR UPDATE bloquea la fila: dos confirmaciones simultáneas no se pisan
    const { rows } = await cliente.query(
      'SELECT estado_pago FROM pedidos WHERE id = $1 FOR UPDATE',
      [pedidoId]
    );
    if (rows[0] && rows[0].estado_pago === 'PENDIENTE') {
      if (aprobado) {
        await cliente.query(
          "UPDATE pedidos SET estado_pago = 'APROBADO', mp_pago_id = $2 WHERE id = $1",
          [pedidoId, mpPagoId]
        );
      } else {
        await cliente.query(
          "UPDATE pedidos SET estado_pago = 'RECHAZADO', estado = 'ANULADO', mp_pago_id = $2 WHERE id = $1",
          [pedidoId, mpPagoId]
        );
        await registrarEstado(cliente, pedidoId, 'ANULADO', null, 'Pago rechazado en Mercado Pago');
        
        // Devuelve al stock las unidades de cada producto del pedido
        await cliente.query(
          `UPDATE productos SET stock = productos.stock + d.cantidad
           FROM detalle_pedido d
           WHERE d.pedido_id = $1 AND productos.id = d.producto_id`,
          [pedidoId]
        );
      }
    }
    await cliente.query('COMMIT');
  } catch (err) {
    await cliente.query('ROLLBACK');
    throw err;
  } finally {
    cliente.release();
  }
  return buscarPorId(pedidoId);
};

// ---------- Resumen de ventas (reporte del ADMIN) ----------

// Las fechas se interpretan en hora de Chile: "28-11" va de 00:00 a 23:59 de Santiago
const ZONA = "'America/Santiago'";
const RANGO_FECHAS = `p.creado_en >= ($1::date)::timestamp AT TIME ZONE ${ZONA}
  AND p.creado_en < ($2::date + 1)::timestamp AT TIME ZONE ${ZONA}`;
// Solo cuentan como venta los pedidos con el pago APROBADO
const EN_RANGO = `${RANGO_FECHAS}
  AND p.estado_pago = 'APROBADO'`;
// Formato del periodo: viene de esta lista fija, nunca del usuario
const FORMATOS = { dia: 'YYYY-MM-DD', mes: 'YYYY-MM' };

const resumenVentas = async ({ desde, hasta, agrupar }) => {
  const rango = [desde, hasta];

  const totales = await pool.query(
    `SELECT COUNT(*)::int AS pedidos, COALESCE(SUM(p.total), 0)::bigint AS monto
     FROM pedidos p WHERE ${EN_RANGO}`,
    rango
  );
  const unidades = await pool.query(
    `SELECT COALESCE(SUM(d.cantidad), 0)::int AS unidades
     FROM detalle_pedido d JOIN pedidos p ON p.id = d.pedido_id WHERE ${EN_RANGO}`,
    rango
  );
  const porPeriodo = await pool.query(
    `SELECT to_char(p.creado_en AT TIME ZONE ${ZONA}, '${FORMATOS[agrupar]}') AS periodo,
            COUNT(*)::int AS pedidos, SUM(p.total)::bigint AS monto
     FROM pedidos p WHERE ${EN_RANGO}
     GROUP BY periodo ORDER BY periodo`,
    rango
  );
  const masVendidos = await pool.query(
    `SELECT d.producto_id, pr.nombre, SUM(d.cantidad)::int AS unidades,
            SUM(d.cantidad * d.precio_unitario)::bigint AS monto
     FROM detalle_pedido d
     JOIN pedidos p ON p.id = d.pedido_id
     JOIN productos pr ON pr.id = d.producto_id
     WHERE ${EN_RANGO}
     GROUP BY d.producto_id, pr.nombre
     ORDER BY unidades DESC, monto DESC
     LIMIT 5`,
    rango
  );

  // pg devuelve los bigint como texto: se pasan a número
  const pedidos = totales.rows[0].pedidos;
  const monto = Number(totales.rows[0].monto);
  return {
    desde,
    hasta,
    agrupar,
    totales: {
      pedidos,
      unidades: unidades.rows[0].unidades,
      monto,
      ticket_promedio: pedidos > 0 ? Math.round(monto / pedidos) : 0,
    },
    por_periodo: porPeriodo.rows.map((fila) => ({ ...fila, monto: Number(fila.monto) })),
    mas_vendidos: masVendidos.rows.map((fila) => ({ ...fila, monto: Number(fila.monto) })),
  };
};

// ---------- Pedidos por estado (reporte y panel del ADMIN) ----------
// Cuenta TODOS los pedidos del período (pagados o no) por estado de entrega y por estado de pago.
// Los estados sin pedidos aparecen igual, con 0, para que el reporte siempre muestre la lista completa.
const ESTADOS_ENTREGA = ['EN_PREPARACION', 'DESPACHADO', 'ENTREGADO', 'ANULADO'];
const ESTADOS_PAGO = ['PENDIENTE', 'APROBADO', 'RECHAZADO'];

const contarPor = async (columna, estados, rango) => {
  // columna viene de este archivo ('estado' o 'estado_pago'), nunca del usuario
  const { rows } = await pool.query(
    `SELECT p.${columna} AS estado, COUNT(*)::int AS pedidos, COALESCE(SUM(p.total), 0)::bigint AS monto
     FROM pedidos p WHERE ${RANGO_FECHAS} GROUP BY p.${columna}`,
    rango
  );
  return estados.map((estado) => {
    const fila = rows.find((r) => r.estado === estado);
    return { estado, pedidos: fila ? fila.pedidos : 0, monto: fila ? Number(fila.monto) : 0 };
  });
};

const resumenEstados = async ({ desde, hasta }) => {
  const rango = [desde, hasta];
  const porEstado = await contarPor('estado', ESTADOS_ENTREGA, rango);
  const porPago = await contarPor('estado_pago', ESTADOS_PAGO, rango);
  return {
    desde,
    hasta,
    total_pedidos: porEstado.reduce((suma, fila) => suma + fila.pedidos, 0),
    por_estado: porEstado,
    por_pago: porPago,
  };
};

module.exports = {
  ErrorNegocio, crear, listar, buscarPorId, cambiarEstado, resumenVentas, resumenEstados,
  guardarPreferencia, registrarResultadoPago,
};