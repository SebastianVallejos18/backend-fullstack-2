const router = require('express').Router();
const { verificarToken, exigirRol } = require('../middlewares/auth.middleware');
const c = require('../controllers/categoria.controller');

// Mismos permisos que el catálogo: ver con sesión; crear y editar el personal; desactivar solo el ADMIN
router.use(verificarToken);
router.get('/', c.listarCategorias);
router.post('/', exigirRol('ADMIN', 'VENDEDOR'), c.crearCategoria);
router.put('/:id', exigirRol('ADMIN', 'VENDEDOR'), c.actualizarCategoria);
router.delete('/:id', exigirRol('ADMIN'), c.desactivarCategoria);
router.patch('/:id/activar', exigirRol('ADMIN'), c.activarCategoria);

module.exports = router;