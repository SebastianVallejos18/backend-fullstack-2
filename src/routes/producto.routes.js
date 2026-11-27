const router = require('express').Router();
const { verificarToken, exigirRol } = require('../middlewares/auth.middleware');
const c = require('../controllers/producto.controller');

router.get('/', c.listarProductos);        // público: el catálogo lo ve cualquiera
router.get('/categorias', c.listarCategorias); // público (antes de /:id para que no lo confunda con un id)
router.get('/:id', c.obtenerProducto);     // público
router.post('/', verificarToken, exigirRol('ADMIN', 'VENDEDOR'), c.crearProducto);
router.put('/:id', verificarToken, exigirRol('ADMIN', 'VENDEDOR'), c.actualizarProducto);
router.delete('/:id', verificarToken, exigirRol('ADMIN'), c.desactivarProducto);

module.exports = router;