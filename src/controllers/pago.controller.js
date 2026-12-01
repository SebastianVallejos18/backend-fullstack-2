const mp = require('../config/mercadopago');
const repo = require('../repositories/pedido.repository');

const idValido = (valor) => Number.isInteger(Number(valor)) && Number(valor) > 0;

// Estados de Mercado Pago que significan "el pago no se hizo": el pedido se anula
const ESTADOS_RECHAZO = ['rejected', 'cancelled', 'refunded', 'charged_back'];

// Solo el dueño del pedido (o un ADMIN) puede pagarlo o confirmarlo
const puedeOperar = (usuario, pedido) => usuario.rol === 'ADMIN' || pedido.usuario_id === usuario.id;

// POST /pagos/preferencia  { pedido_id }
// Crea el cobro en Mercado Pago con los productos y precios del PEDIDO GUARDADO
// (nunca con montos que mande el navegador) y devuelve el link de pago.
const crearPreferencia = async (req, res) => {
  const { pedido_id } = req.body ?? {};
  if (!idValido(pedido_id)) return res.status(400).json({ error: 'pedido_id inválido' });
  try {
    const pedido = await repo.buscarPorId(Number(pedido_id));
    if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado' });
    if (!puedeOperar(req.usuario, pedido)) return res.status(403).json({ error: 'Permiso insuficiente' });
    if (pedido.estado_pago !== 'PENDIENTE') {
      return res.status(409).json({ error: 'Este pedido ya fue pagado o anulado' });
    }

    const urlRetorno = `${process.env.APP_URL}/pago/resultado`;
    const preferencia = await mp.preferencias.create({
      body: {
        items: pedido.items.map((item) => ({
          id: String(item.producto_id),
          title: item.nombre,
          quantity: item.cantidad,
          unit_price: item.precio_unitario,
          currency_id: 'CLP',
        })),
        // Así, cuando vuelva el pago, sabemos a qué pedido corresponde
        external_reference: String(pedido.id),
        back_urls: { success: urlRetorno, failure: urlRetorno, pending: urlRetorno },
        ...(urlRetorno.startsWith('https://') ? { auto_return: 'approved' } : {}),
      },
    });

    await repo.guardarPreferencia(pedido.id, preferencia.id);
    res.status(201).json({ preferencia_id: preferencia.id, init_point: preferencia.init_point });
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: 'No se pudo crear el pago en Mercado Pago' });
  }
};

// POST /pagos/confirmar  { pago_id }
// Mercado Pago devuelve al cliente con el id del pago en la URL. No le creemos al navegador:
// el servidor consulta el pago DIRECTAMENTE a Mercado Pago y recién ahí actualiza el pedido.
const confirmarPago = async (req, res) => {
  const { pago_id } = req.body ?? {};
  if (!idValido(pago_id)) return res.status(400).json({ error: 'pago_id inválido' });

  let pago;
  try {
    pago = await mp.pagos.get({ id: String(pago_id) });
  } catch (err) {
    if (err?.status === 404) return res.status(404).json({ error: 'El pago no existe en Mercado Pago' });
    console.error(err);
    return res.status(502).json({ error: 'No se pudo consultar el pago en Mercado Pago' });
  }

   try {
    const pedido = await repo.buscarPorId(Number(pago.external_reference));
    if (!pedido) return res.status(404).json({ error: 'El pago no corresponde a ningún pedido' });
    if (!puedeOperar(req.usuario, pedido)) return res.status(403).json({ error: 'Permiso insuficiente' });
    await aplicarPago(res, pedido, pago);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al registrar el pago' });
  }
};

// Revisa el pago contra el pedido y lo registra (lo usan confirmar y verificar)
const aplicarPago = async (res, pedido, pago) => {
  // El monto pagado debe ser exactamente el total que calculó el servidor
  if (Number(pago.transaction_amount) !== pedido.total) {
    return res.status(409).json({ error: 'El monto pagado no coincide con el total del pedido' });
  }
  // approved = pagado; rechazado/cancelado = se anula; pending/in_process = sigue pendiente
  if (pago.status === 'approved' || ESTADOS_RECHAZO.includes(pago.status)) {
    const actualizado = await repo.registrarResultadoPago(pedido.id, {
      aprobado: pago.status === 'approved',
      mpPagoId: String(pago.id),
    });
    return res.json(actualizado);
  }
  res.json(pedido);
};

// POST /pagos/verificar  { pedido_id }
// Si el cliente no volvió a la tienda después de pagar (sin payment_id en la URL),
// se buscan en Mercado Pago los pagos hechos para ese pedido (external_reference).
const verificarPago = async (req, res) => {
  const { pedido_id } = req.body ?? {};
  if (!idValido(pedido_id)) return res.status(400).json({ error: 'pedido_id inválido' });
  try {
    const pedido = await repo.buscarPorId(Number(pedido_id));
    if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado' });
    if (!puedeOperar(req.usuario, pedido)) return res.status(403).json({ error: 'Permiso insuficiente' });
    if (pedido.estado_pago !== 'PENDIENTE') return res.json(pedido); // ya se registró antes

    let pagos;
    try {
      const respuesta = await mp.pagos.search({
        options: { external_reference: String(pedido.id), sort: 'date_created', criteria: 'desc' },
      });
      pagos = respuesta.results ?? [];
    } catch (err) {
      console.error(err);
      return res.status(502).json({ error: 'No se pudo consultar el pago en Mercado Pago' });
    }

    // Si hay uno aprobado, ese manda; si no, el intento más reciente
    const pago = pagos.find((p) => p.status === 'approved') ?? pagos[0];
    if (!pago) return res.json(pedido); // todavía no hay pagos: sigue pendiente
    await aplicarPago(res, pedido, pago);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al verificar el pago' });
  }
};
module.exports = { crearPreferencia, confirmarPago, verificarPago };