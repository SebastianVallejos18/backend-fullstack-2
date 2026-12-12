const router = require('express').Router();
const { verificarToken, exigirRol } = require('../middlewares/auth.middleware');
const c = require('../controllers/pedido.controller');

router.use(verificarToken); // todos los pedidos exigen sesión
router.post('/', exigirRol('CLIENTE'), c.crearPedido);
router.get('/resumen', exigirRol('ADMIN'), c.resumenVentas);
router.get('/estados', exigirRol('ADMIN'), c.resumenEstados);
router.get('/', c.listarPedidos);              // el controller filtra según el rol
router.get('/:id', c.obtenerPedido);           // el cliente solo ve los suyos
router.patch('/:id/estado', exigirRol('ADMIN', 'VENDEDOR'), c.cambiarEstado);

module.exports = router;