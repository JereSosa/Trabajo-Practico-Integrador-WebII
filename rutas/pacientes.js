const express = require('express');
const { medicoOAdmision, soloAdmision } = require('../middlewares/auth');
const pacientes = require('../controladores/pacientes');

const router = express.Router();

// Pacientes
router.get('/pacientes', medicoOAdmision, pacientes.listar);
router.get('/pacientes/:id/editar', soloAdmision, pacientes.formularioEdicion);
router.post('/pacientes/:id', soloAdmision, pacientes.actualizar);
router.post('/pacientes/:id/eliminar', soloAdmision, pacientes.eliminar);

module.exports = router;
