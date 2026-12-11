const express = require('express');
const { soloMedico } = require('../middlewares/auth');
const tratamientos = require('../controladores/tratamientos');

const router = express.Router();

// Estudios
router.post('/internaciones/:id/estudios', soloMedico, tratamientos.solicitarEstudio);
router.post('/estudios/:id/resultado', soloMedico, tratamientos.cargarResultado);
router.post('/estudios/:id/cancelar', soloMedico, tratamientos.cancelarEstudio);

// Medicación
router.post('/internaciones/:id/medicaciones', soloMedico, tratamientos.indicarMedicacion);
router.post('/medicaciones/:id/suspender', soloMedico, tratamientos.suspenderMedicacion);

module.exports = router;
