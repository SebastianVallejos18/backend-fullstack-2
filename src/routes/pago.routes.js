const router = require('express').Router();
const { verificarToken, exigirRol } = require('../middlewares/auth.middleware');
const c = require('../controllers/pago.controller');

router.use(verificarToken); // pagar exige sesión
router.post('/preferencia', exigirRol('CLIENTE', 'ADMIN'), c.crearPreferencia);
router.post('/confirmar', exigirRol('CLIENTE', 'ADMIN'), c.confirmarPago);

module.exports = router;