const router = require('express').Router();
const { verificarToken, exigirRol } = require('../middlewares/auth.middleware');
const c = require('../controllers/producto.controller');

// Regla de seguridad del caso: todo el catálogo exige sesión (cualquier rol puede leerlo)
router.use(verificarToken);
router.get('/categorias', c.listarCategorias);
router.get('/criticos', exigirRol('ADMIN', 'VENDEDOR'), c.listarCriticos);
router.get('/', c.listarProductos);
router.get('/:id', c.obtenerProducto);
router.post('/', exigirRol('ADMIN', 'VENDEDOR'), c.crearProducto);
router.put('/:id', exigirRol('ADMIN', 'VENDEDOR'), c.actualizarProducto);
router.delete('/:id', exigirRol('ADMIN'), c.desactivarProducto);

module.exports = router;