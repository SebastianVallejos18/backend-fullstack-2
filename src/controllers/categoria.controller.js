const repo = require('../repositories/categoria.repository');

const idValido = (valor) => Number.isInteger(Number(valor)) && Number(valor) > 0;
const esPersonal = (rol) => rol === 'ADMIN' || rol === 'VENDEDOR';

// "Guitarras Acústicas" -> "guitarras-acusticas" (para el filtro del catálogo en la URL)
const crearSlug = (titulo) =>
  titulo
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // quita tildes
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const leerTitulo = (cuerpo) => {
  const titulo = typeof cuerpo?.titulo === 'string' ? cuerpo.titulo.trim() : '';
  if (titulo.length < 3 || titulo.length > 100 || !crearSlug(titulo)) {
    return { error: 'titulo debe tener entre 3 y 100 caracteres' };
  }
  return { titulo, slug: crearSlug(titulo) };
};

// GET /categorias: el catálogo ve solo las activas; el personal puede pedir todas con ?todas=true
const listarCategorias = async (req, res) => {
  try {
    const todas = req.query.todas === 'true' && esPersonal(req.usuario.rol);
    res.json(await repo.listar(todas));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al listar las categorías' });
  }
};

const crearCategoria = async (req, res) => {
  const { titulo, slug, error } = leerTitulo(req.body);
  if (error) return res.status(400).json({ error });
  try {
    res.status(201).json(await repo.crear({ titulo, slug }));
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Ya existe una categoría con ese nombre' });
    console.error(err);
    res.status(500).json({ error: 'Error al crear la categoría' });
  }
};

const actualizarCategoria = async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ error: 'id inválido' });
  const { titulo, slug, error } = leerTitulo(req.body);
  if (error) return res.status(400).json({ error });
  try {
    const categoria = await repo.actualizar(Number(req.params.id), { titulo, slug });
    if (!categoria) return res.status(404).json({ error: 'Categoría no encontrada' });
    res.json(categoria);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Ya existe una categoría con ese nombre' });
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar la categoría' });
  }
};

// DELETE /categorias/:id: borrado lógico. Regla de negocio: no se desactiva
// una categoría que todavía tiene productos activos (quedarían sin categoría visible).
const desactivarCategoria = async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ error: 'id inválido' });
  try {
    const categoria = await repo.buscarPorId(Number(req.params.id));
    if (!categoria) return res.status(404).json({ error: 'Categoría no encontrada' });
    if (categoria.productos > 0) {
      return res.status(409).json({
        error: `La categoría tiene ${categoria.productos} producto(s) activo(s): muévelos o desactívalos primero`,
      });
    }
    res.json(await repo.cambiarActivo(categoria.id, false));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al desactivar la categoría' });
  }
};

const activarCategoria = async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ error: 'id inválido' });
  try {
    const categoria = await repo.buscarPorId(Number(req.params.id));
    if (!categoria) return res.status(404).json({ error: 'Categoría no encontrada' });
    res.json(await repo.cambiarActivo(categoria.id, true));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al activar la categoría' });
  }
};

module.exports = { listarCategorias, crearCategoria, actualizarCategoria, desactivarCategoria, activarCategoria, crearSlug };