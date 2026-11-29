const router = require('express').Router();
const { verificarToken, exigirRol } = require('../middlewares/auth.middleware');
const c = require('../controllers/ubicacion.controller');

router.use(verificarToken); //el mapa también exige sesión
router.get('/', c.listarUbicaciones);
router.post('/', exigirRol('ADMIN'), c.crearUbicacion);
router.put('/:id', exigirRol('ADMIN'), c.actualizarUbicacion);
router.delete('/:id', exigirRol('ADMIN'), c.desactivarUbicacion);

module.exports = router;