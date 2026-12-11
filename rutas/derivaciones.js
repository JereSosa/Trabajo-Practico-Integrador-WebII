const express = require('express');
const { soloMedico } = require('../middlewares/auth');
const derivaciones = require('../controladores/derivaciones');

const router = express.Router();

// Derivación médica
router.get('/derivacion', soloMedico, derivaciones.formulario);
router.post('/derivacion-nuevo', soloMedico, derivaciones.guardar);

module.exports = router;
