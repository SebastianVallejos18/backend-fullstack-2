const router = require('express').Router();
const { verificarToken } = require('../middlewares/auth.middleware');
const perfil = require('../controllers/perfil.controller');
const { registro, login } = require('../controllers/auth.controller');

router.post('/registro', registro);
router.post('/login', login);

// Perfil: cualquier rol, siempre sobre el usuario del token
router.get('/perfil', verificarToken, perfil.obtenerPerfil);
router.put('/perfil', verificarToken, perfil.actualizarPerfil);

module.exports = router;
