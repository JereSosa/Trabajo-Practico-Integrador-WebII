const express = require('express');
const { soloAdmision } = require('../middlewares/auth');
const admisiones = require('../controladores/admisiones');

const router = express.Router();

// Admisión de pacientes: es tarea de admisión (el médico recibe los turnos que le reservan)
router.get('/admisiones', soloAdmision, admisiones.formulario);
router.post('/admisiones', soloAdmision, admisiones.admitir);

module.exports = router;
