const express = require('express');
const { soloAdmision } = require('../middlewares/auth');
const emergencias = require('../controladores/emergencias');

const router = express.Router();

// Emergencias (solo admisión)
router.get('/emergencia', soloAdmision, emergencias.formulario);
router.post('/emergencia/asignar', soloAdmision, emergencias.asignar);

module.exports = router;
