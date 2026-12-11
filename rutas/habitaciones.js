const express = require('express');
const { personal, soloAdmision, soloMedico } = require('../middlewares/auth');
const habitaciones = require('../controladores/habitaciones');
const camas = require('../controladores/camas');

const router = express.Router();

// Habitaciones
router.get('/habitaciones', personal, habitaciones.listar);
router.post('/habitaciones', soloAdmision, habitaciones.crear);
router.post('/habitaciones/:id/delete', soloAdmision, habitaciones.eliminar);

// Camas
router.post('/camas', soloAdmision, camas.crear);
router.post('/camas/:id/edit', personal, camas.editar);
router.post('/camas/:id/alta', soloMedico, camas.darDeAlta);
router.post('/camas/:id/delete', soloAdmision, camas.eliminar);

module.exports = router;
