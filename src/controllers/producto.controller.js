const repo = require('../repositories/producto.repository');

const idValido = (valor) => Number.isInteger(Number(valor)) && Number(valor) > 0;

// Valida en el servidor los datos de entrada (nunca se confía en el frontend)
const validarProducto = (cuerpo) => {
  const { codigo, nombre, marca, modelo, descripcion, precio, stock, stock_minimo, imagen, descuento, categoria_id } = cuerpo ?? {};
  const errores = [];
  if (typeof nombre !== 'string' || nombre.trim().length < 2 || nombre.trim().length > 100) {
    errores.push('nombre debe tener entre 2 y 100 caracteres');
  }
  if (!Number.isInteger(precio) || precio < 0) errores.push('precio debe ser un entero mayor o igual a 0');
  if (!Number.isInteger(stock) || stock < 0) errores.push('stock debe ser un entero mayor o igual a 0');
  if (descripcion !== undefined && descripcion !== null && typeof descripcion !== 'string') {
    errores.push('descripcion debe ser texto');
  }
  if (!Number.isInteger(categoria_id) || categoria_id < 1) errores.push('categoria_id es obligatorio');
  if (imagen !== undefined && imagen !== null && typeof imagen !== 'string') errores.push('imagen debe ser texto');
  if (descuento !== undefined && (!Number.isInteger(descuento) || descuento < 0 || descuento > 90)) {
    errores.push('descuento debe ser un entero entre 0 y 90');
  }
  if (stock_minimo !== undefined && (!Number.isInteger(stock_minimo) || stock_minimo < 0)) {
    errores.push('stock_minimo debe ser un entero mayor o igual a 0');
  }
  if (codigo !== undefined && codigo !== null && (typeof codigo !== 'string' || !/^[A-Za-z0-9-]{1,10}$/.test(codigo))) {
    errores.push('codigo debe tener hasta 10 letras, números o guiones');
  }
  for (const [campo, valor] of [['marca', marca], ['modelo', modelo]]) {
    if (valor !== undefined && valor !== null && (typeof valor !== 'string' || valor.length > 60)) {
      errores.push(`${campo} debe ser texto de hasta 60 caracteres`);
    }
  }
  return errores;
};

// Texto opcional: vacío se guarda como NULL
const textoOpcional = (valor) => (typeof valor === 'string' && valor.trim() ? valor.trim() : null);

const datosLimpios = (cuerpo) => ({
  codigo: textoOpcional(cuerpo.codigo)?.toUpperCase() ?? null,
  nombre: cuerpo.nombre.trim(),
  marca: textoOpcional(cuerpo.marca),
  modelo: textoOpcional(cuerpo.modelo),
  stockMinimo: cuerpo.stock_minimo ?? 3,
  descripcion: cuerpo.descripcion ?? null,
  precio: cuerpo.precio,
  stock: cuerpo.stock,
  imagen: cuerpo.imagen ?? null,
  descuento: cuerpo.descuento ?? 0,
  categoriaId: cuerpo.categoria_id,
});

const listarCategorias = async (req, res) => {
  try {
    res.json(await repo.listarCategorias());
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al listar categorías' });
  }
};

const listarProductos = async (req, res) => {
  try {
    res.json(await repo.listar());
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al listar productos' });
  }
};

// GET /productos/criticos: stock crítico calculado en la base (stock <= stock_minimo)
const listarCriticos = async (req, res) => {
  try {
    res.json(await repo.listarCriticos());
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al listar el stock crítico' });
  }
};

// Nombre o código repetidos chocan con un índice único (23505)
const mensajeDuplicado = (err) =>
  err.constraint === 'productos_codigo_unico' ? 'Ya existe un producto con ese código' : 'Ya existe un producto con ese nombre';

const obtenerProducto = async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ error: 'id inválido' });
  try {
    const producto = await repo.buscarPorId(Number(req.params.id));
    if (!producto) return res.status(404).json({ error: 'Producto no encontrado' });
    res.json(producto);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar el producto' });
  }
};

const crearProducto = async (req, res) => {
  const errores = validarProducto(req.body);
  if (errores.length) return res.status(400).json({ error: errores.join('. ') });
  try {
      if (!(await repo.existeCategoria(req.body.categoria_id))) {
        return res.status(400).json({ error: 'La categoría no existe' });
    }
    res.status(201).json(await repo.crear(datosLimpios(req.body)));
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: mensajeDuplicado(err) });
    console.error(err);
    res.status(500).json({ error: 'Error al crear el producto' });
  }
};

const actualizarProducto = async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ error: 'id inválido' });
  const errores = validarProducto(req.body);
  if (errores.length) return res.status(400).json({ error: errores.join('. ') });
  try {
    const producto = await repo.actualizar(Number(req.params.id), datosLimpios(req.body));
    if (!producto) return res.status(404).json({ error: 'Producto no encontrado' });
    res.json(producto);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: mensajeDuplicado(err) });
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar el producto' });
  }
};

// "Eliminar" desactiva el producto (no se borra la fila)
const desactivarProducto = async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ error: 'id inválido' });
  try {
    const producto = await repo.desactivar(Number(req.params.id));
    if (!producto) return res.status(404).json({ error: 'Producto no encontrado' });
    res.json(producto);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al desactivar el producto' });
  }
};

module.exports = { listarCategorias, listarProductos, listarCriticos, obtenerProducto, crearProducto, actualizarProducto, desactivarProducto };