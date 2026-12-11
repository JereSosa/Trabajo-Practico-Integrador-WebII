const express = require('express');
const { personal, medicoOEnfermero, soloMedico, medicoOAdmision } = require('../middlewares/auth');
const internaciones = require('../controladores/internaciones');

const router = express.Router();

// Ficha y registros clínicos
router.get('/internaciones/:id', personal, internaciones.verFicha);
router.post('/internaciones/:id/antecedentes', medicoOEnfermero, internaciones.guardarAntecedentes);
router.post('/internaciones/:id/enfermeria', medicoOEnfermero, internaciones.registrarEnfermeria);
router.post('/internaciones/:id/evaluacion-medica', soloMedico, internaciones.registrarEvaluacionMedica);

// Gestión de la internación
router.post('/internaciones/:id/cancelar', medicoOAdmision, internaciones.cancelar);
router.post('/internaciones/:id/identificar', medicoOAdmision, internaciones.identificar);
router.post('/internaciones/:id/vincular', medicoOAdmision, internaciones.vincular);
router.post('/internaciones/:id/trasladar', medicoOAdmision, internaciones.trasladar);

module.exports = router;
