const express = require('express');
const auth = require('../controladores/auth');

const router = express.Router();

// Inicio
router.get('/', auth.raiz);
router.get('/inicio', auth.inicio);
router.post('/proceso-ingreso', auth.procesarIngreso);

// Registro, login y logout
router.post('/registro-paciente', auth.registrarPaciente);
router.post('/registro-staff', auth.registrarPersonal);
router.post('/login/staff', auth.loginPersonal);
router.post('/login/paciente', auth.loginPaciente);
router.get('/logout', auth.logout);

module.exports = router;
