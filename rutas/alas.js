const express = require('express');
const { soloAdmision } = require('../middlewares/auth');
const alas = require('../controladores/alas');

const router = express.Router();

// Alas (solo admisión)
router.get('/alas', soloAdmision, alas.listar);
router.post('/alas', soloAdmision, alas.crear);
router.post('/alas/:id/edit', soloAdmision, alas.editar);
router.post('/alas/:id/delete', soloAdmision, alas.eliminar);

module.exports = router;
