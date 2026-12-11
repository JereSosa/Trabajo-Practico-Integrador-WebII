const express = require('express');
const { medicoOAdmision } = require('../middlewares/auth');
const admisiones = require('../controladores/admisiones');

const router = express.Router();

// Admisión de pacientes
router.get('/admisiones', medicoOAdmision, admisiones.formulario);
router.post('/admisiones', medicoOAdmision, admisiones.admitir);

module.exports = router;
