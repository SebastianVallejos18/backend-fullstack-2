const repo = require('../repositories/pedido.repository');

const METODOS = ['DESPACHO', 'RETIRO'];
// El estado solo avanza en este orden
const ESTADOS = ['EN_PREPARACION', 'DESPACHADO', 'ENTREGADO'];
const TELEFONO_RE = /^(\+?56)?9\d{8}$/;
const idValido = (valor) => Number.isInteger(Number(valor)) && Number(valor) > 0;
const esPersonal = (rol) => rol === 'ADMIN' || rol === 'VENDEDOR';

const validarPedido = (cuerpo) => {
  const { metodo, direccion, telefono, ubicacion_retiro_id, items } = cuerpo ?? {};
  if (!METODOS.includes(metodo)) return 'metodo debe ser DESPACHO o RETIRO';
  if (metodo === 'DESPACHO' && (typeof direccion !== 'string' || direccion.trim().length < 5)) {
    return 'direccion es obligatoria para despacho (mínimo 5 caracteres)';
  }
  if (metodo === 'RETIRO' && (!Number.isInteger(ubicacion_retiro_id) || ubicacion_retiro_id < 1)) {
    return 'ubicacion_retiro_id es obligatorio para retiro (elige la tienda o un punto de retiro)';
  }
  if (typeof telefono !== 'string' || !TELEFONO_RE.test(telefono.replace(/\s/g, ''))) {
    return 'telefono debe ser un celular chileno, ej: +56912345678';
  }
  if (!Array.isArray(items) || items.length === 0) return 'items debe tener al menos un producto';
  const ids = new Set();
  for (const item of items) {
    if (!Number.isInteger(item?.producto_id) || item.producto_id < 1) return 'cada item necesita producto_id';
    if (!Number.isInteger(item.cantidad) || item.cantidad < 1) return 'cada item necesita cantidad mayor a 0';
    if (ids.has(item.producto_id)) return 'no repitas el mismo producto en items';
    ids.add(item.producto_id);
  }
  return null;
};

// Solo el CLIENTE compra; el usuario sale del token, no del cuerpo
const crearPedido = async (req, res) => {
  const error = validarPedido(req.body);
  if (error) return res.status(400).json({ error });
  const { metodo, direccion, telefono, ubicacion_retiro_id, items } = req.body;
  try {
    const id = await repo.crear({
      usuarioId: req.usuario.id,
      metodo,
      direccion: metodo === 'DESPACHO' ? direccion.trim() : null,
      telefono: telefono.replace(/\s/g, ''),
      ubicacionRetiroId: metodo === 'RETIRO' ? ubicacion_retiro_id : null,
      items,
    });
    res.status(201).json(await repo.buscarPorId(id));
  } catch (err) {
    if (err instanceof repo.ErrorNegocio) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error al crear el pedido' });
  }
};

// El cliente ve solo los suyos. El personal ve todos, y el ADMIN puede pedir
// el historial de un usuario con ?usuario_id=
const listarPedidos = async (req, res) => {
  const { usuario_id } = req.query;
  if (usuario_id !== undefined) {
    if (req.usuario.rol !== 'ADMIN') return res.status(403).json({ error: 'Solo el administrador consulta el historial de otro usuario' });
    if (!idValido(usuario_id)) return res.status(400).json({ error: 'usuario_id inválido' });
  }
  try {
    let usuarioId = null;
    if (!esPersonal(req.usuario.rol)) usuarioId = req.usuario.id;
    else if (usuario_id !== undefined) usuarioId = Number(usuario_id);
    res.json(await repo.listar(usuarioId));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al listar pedidos' });
  }
};

const obtenerPedido = async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ error: 'id inválido' });
  try {
    const pedido = await repo.buscarPorId(Number(req.params.id));
    if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado' });
    if (!esPersonal(req.usuario.rol) && pedido.usuario_id !== req.usuario.id) {
      return res.status(403).json({ error: 'Permiso insuficiente' });
    }
    res.json(pedido);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar el pedido' });
  }
};

const cambiarEstado = async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ error: 'id inválido' });
  const { estado, codigo_seguimiento } = req.body ?? {};
  if (!ESTADOS.includes(estado)) {
    return res.status(400).json({ error: 'estado debe ser EN_PREPARACION, DESPACHADO o ENTREGADO' });
  }
  // Código de seguimiento: opcional, solo al despachar; letras, números o guiones
  const codigo = typeof codigo_seguimiento === 'string' ? codigo_seguimiento.trim().toUpperCase() : '';
  if (codigo_seguimiento !== undefined && codigo_seguimiento !== null && codigo_seguimiento !== '') {
    if (estado !== 'DESPACHADO') return res.status(400).json({ error: 'El código de seguimiento se ingresa al despachar' });
    if (!/^[A-Z0-9-]{4,30}$/.test(codigo)) {
      return res.status(400).json({ error: 'El código de seguimiento debe tener entre 4 y 30 letras, números o guiones' });
    }
  }
  try {
    const pedido = await repo.buscarPorId(Number(req.params.id));
    if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado' });
    if (pedido.estado_pago !== 'APROBADO') {
      return res.status(409).json({ error: 'El pedido no tiene el pago aprobado: no se puede avanzar su estado' });
    }
    if (ESTADOS.indexOf(estado) <= ESTADOS.indexOf(pedido.estado)) {
      return res.status(409).json({ error: `El pedido está ${pedido.estado}: el estado solo puede avanzar` });
    }
    if (codigo && pedido.metodo !== 'DESPACHO') {
      return res.status(400).json({ error: 'Los pedidos con retiro no llevan código de seguimiento' });
    }
    res.json(await repo.cambiarEstado(pedido.id, estado, { usuarioId: req.usuario.id, codigoSeguimiento: codigo || null }));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al cambiar el estado' });
  }
};

// ---------- Resumen de ventas por período (solo ADMIN) ----------

const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
const AGRUPACIONES = ['dia', 'mes'];

// Fecha de hoy en Chile, en formato YYYY-MM-DD
const hoyEnChile = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Santiago' });

const restarDias = (fecha, dias) => {
  const d = new Date(fecha + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
};

// Rechaza formatos raros y fechas imposibles como 2026-02-31
const fechaValida = (texto) => {
  if (!FECHA_RE.test(texto)) return false;
  const d = new Date(texto + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === texto;
};

// Lee desde/hasta de la URL (sin fechas: últimos 30 días). Devuelve el error a mostrar, si hay.
const leerRango = (query) => {
  const hasta = query.hasta ?? hoyEnChile();
  const desde = query.desde ?? restarDias(hasta, 29);
  if (!fechaValida(desde) || !fechaValida(hasta)) {
    return { error: 'desde y hasta deben ser fechas válidas con formato AAAA-MM-DD' };
  }
  if (desde > hasta) return { error: 'desde no puede ser posterior a hasta' };
  return { desde, hasta };
};

// Sin fechas: últimos 30 días. Agrupa por día (o por mes).
const resumenVentas = async (req, res) => {
  const { desde, hasta, error } = leerRango(req.query);
  if (error) return res.status(400).json({ error });
  const agrupar = req.query.agrupar ?? 'dia';
  if (!AGRUPACIONES.includes(agrupar)) return res.status(400).json({ error: 'agrupar debe ser dia o mes' });

  try {
    res.json(await repo.resumenVentas({ desde, hasta, agrupar }));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al calcular el resumen de ventas' });
  }
};

// GET /pedidos/estados: cuántos pedidos hay en cada estado (entrega y pago) en el período
const resumenEstados = async (req, res) => {
  const { desde, hasta, error } = leerRango(req.query);
  if (error) return res.status(400).json({ error });
  try {
    res.json(await repo.resumenEstados({ desde, hasta }));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al calcular los pedidos por estado' });
  }
};

module.exports = { crearPedido, listarPedidos, obtenerPedido, cambiarEstado, resumenVentas, resumenEstados };