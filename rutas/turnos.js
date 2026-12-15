const express = require('express');
const { medicoOAdmision, soloAdmision, soloMedico, soloPaciente } = require('../middlewares/auth');
const turnos = require('../controladores/turnos');

const router = express.Router();

// Turnos del paciente
router.get('/turno', soloPaciente, turnos.formulario);
router.post('/turno-nuevo', soloPaciente, turnos.crear);
router.get('/mis-turnos', soloPaciente, turnos.misTurnos);
router.post('/mis-turnos/:id/cancelar', soloPaciente, turnos.cancelarPropio);

// Agenda del personal
router.get('/turnos', medicoOAdmision, turnos.agenda);
router.post('/turnos/:id/aceptar', soloAdmision, turnos.aceptar);
router.post('/turnos/:id/rechazar', soloAdmision, turnos.rechazar);
router.post('/turnos/:id/confirmar', soloMedico, turnos.confirmar);
router.post('/turnos/:id/devolver', soloMedico, turnos.devolver);
router.post('/turnos/:id/atender', soloMedico, turnos.atender);
router.post('/turnos/:id/cancelar', medicoOAdmision, turnos.cancelar);

module.exports = router;
