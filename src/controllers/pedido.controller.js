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

// El cliente ve solo sus pedidos; vendedor y admin ven todos
const listarPedidos = async (req, res) => {
  try {
    const usuarioId = esPersonal(req.usuario.rol) ? null : req.usuario.id;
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
  const { estado } = req.body ?? {};
  if (!ESTADOS.includes(estado)) {
    return res.status(400).json({ error: 'estado debe ser EN_PREPARACION, DESPACHADO o ENTREGADO' });
  }
  try {
    const pedido = await repo.buscarPorId(Number(req.params.id));
    if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado' });
    if (ESTADOS.indexOf(estado) <= ESTADOS.indexOf(pedido.estado)) {
      return res.status(409).json({ error: `El pedido está ${pedido.estado}: el estado solo puede avanzar` });
    }
    res.json(await repo.cambiarEstado(pedido.id, estado));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al cambiar el estado' });
  }
};

module.exports = { crearPedido, listarPedidos, obtenerPedido, cambiarEstado };