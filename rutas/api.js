const express = require('express');
const { soloMedico } = require('../middlewares/auth');
const api = require('../controladores/api');

const router = express.Router();

router.get('/api/pacientes-con-turno', soloMedico, api.pacientesPorAla);
router.get('/test-db', soloMedico, api.probarConexion);

module.exports = router;
