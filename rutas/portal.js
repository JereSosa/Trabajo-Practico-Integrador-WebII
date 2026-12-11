const express = require('express');
const { soloPaciente } = require('../middlewares/auth');
const portal = require('../controladores/portal');

const router = express.Router();

// Portal del paciente: cada uno ve y edita solo lo suyo
router.get('/mi-perfil', soloPaciente, portal.verPerfil);
router.post('/mi-perfil', soloPaciente, portal.actualizarPerfil);
router.get('/mi-historial', soloPaciente, portal.verHistorial);

module.exports = router;
