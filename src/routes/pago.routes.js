const router = require('express').Router();
const { verificarToken, exigirRol } = require('../middlewares/auth.middleware');
const c = require('../controllers/pago.controller');

router.use(verificarToken); // pagar exige sesión
router.post('/preferencia', exigirRol('CLIENTE', 'ADMIN'), c.crearPreferencia);
router.post('/confirmar', exigirRol('CLIENTE', 'ADMIN'), c.confirmarPago);
router.post('/verificar', exigirRol('CLIENTE', 'ADMIN'), c.verificarPago);

module.exports = router;