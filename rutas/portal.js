const express = require('express');
const pool = require('../configuracion/conexionBD');
const { soloPaciente } = require('../middlewares/auth');
const paciente = require('../modelos/pacientes');
const { formatearFecha } = require('../utilidades/formato');
const { TIPOS_ALTA, ORIGENES, ESTADOS_INTERNACION } = require('../utilidades/etiquetas');
const { TIPOS_ESTUDIO, ESTADOS_ESTUDIO } = require('../modelos/tratamientos');

const router = express.Router();

// Perfil: datos personales de solo lectura y formulario de contacto
router.get('/mi-perfil', soloPaciente, async (req, res, next) => {
  try {
    const perfil = await paciente.obtenerPerfil(pool, req.session.usuario.id);
    if (!perfil) return next();
    res.render('paciente/perfil', {
      perfil,
      success: req.query.success,
      error: req.query.error,
      showSidebar: false
    });
  } catch (err) {
    next(err);
  }
});

// Solo se editan los datos de contacto; el resto del body se ignora
router.post('/mi-perfil', soloPaciente, async (req, res, next) => {
  const datos = paciente.validarContacto(req.body);
  if (datos.error) return res.redirect(`/mi-perfil?error=${encodeURIComponent(datos.error)}`);

  try {
    await paciente.actualizarContacto(pool, req.session.usuario.id, datos);
    res.redirect('/mi-perfil?success=perfil');
  } catch (err) {
    next(err);
  }
});

// Historial propio: internaciones, altas, derivaciones y turnos atendidos
router.get('/mi-historial', soloPaciente, async (req, res, next) => {
  try {
    const historial = await paciente.obtenerHistorial(pool, req.session.usuario.id);
    res.render('paciente/historial', {
      ...historial,
      tiposAlta: TIPOS_ALTA,
      origenes: ORIGENES,
      estadosInternacion: ESTADOS_INTERNACION,
      tiposEstudio: TIPOS_ESTUDIO,
      estadosEstudio: ESTADOS_ESTUDIO,
      formatearFecha,
      showSidebar: false
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
