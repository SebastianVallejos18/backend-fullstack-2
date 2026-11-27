const router = require('express').Router();
const { verificarToken, exigirRol } = require('../middlewares/auth.middleware');
const c = require('../controllers/usuario.controller');

router.use(verificarToken);
router.get('/', exigirRol('ADMIN'), c.listarUsuarios);
router.post('/', exigirRol('ADMIN'), c.crearUsuario);                 
router.get('/:id', c.obtenerUsuario);
router.put('/:id', exigirRol('ADMIN'), c.actualizarUsuario);
router.delete('/:id', exigirRol('ADMIN'), c.desactivarUsuario);
router.patch('/:id/activar', exigirRol('ADMIN'), c.activarUsuario);   

module.exports = router;
