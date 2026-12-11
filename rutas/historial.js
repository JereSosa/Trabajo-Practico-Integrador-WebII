const express = require('express');
const { soloMedico } = require('../middlewares/auth');
const historial = require('../controladores/historial');

const router = express.Router();

// Historial clínico: altas registradas
router.get('/historial', soloMedico, historial.listar);
router.get('/historial/:id', soloMedico, historial.detalle);

module.exports = router;
