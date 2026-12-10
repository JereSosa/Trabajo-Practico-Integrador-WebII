const express = require('express');
const pool = require('../configuracion/conexionBD');
const { soloDoctor } = require('../middlewares/auth');
const { formatearFecha } = require('../servicios/formato');
const internaciones = require('../servicios/internaciones');

const router = express.Router();

const ORIGENES = {
  turno: 'Turno',
  derivacion: 'Derivación médica',
  emergencia: 'Emergencia',
  admision: 'Admisión'
};

const ESTADOS = { activa: 'Internado', alta: 'Alta', cancelada: 'Cancelada' };

function calcularEdad(fecha) {
  if (!fecha) return null;
  const f = new Date(fecha);
  const hoy = new Date();
  let edad = hoy.getFullYear() - f.getFullYear();
  if (hoy.getMonth() < f.getMonth() || (hoy.getMonth() === f.getMonth() && hoy.getDate() < f.getDate())) edad--;
  return edad;
}

// Redirige a la ficha con un aviso (?success= / ?error=)
const volver = (res, id, tipo, mensaje) =>
  res.redirect(`/internaciones/${id}?${tipo}=${encodeURIComponent(mensaje)}`);

// Ficha de la internación: datos del paciente y del ingreso, antecedentes y registros clínicos
router.get('/internaciones/:id', soloDoctor, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  try {
    const ficha = await internaciones.obtenerFicha(pool, id);
    if (!ficha) return next();
    const evaluacionesEnfermeria = await internaciones.listarEvaluacionesEnfermeria(pool, id);
    const evaluacionesMedicas = await internaciones.listarEvaluacionesMedicas(pool, id);

    res.render('internaciones/ficha', {
      ficha,
      evaluacionesEnfermeria,
      evaluacionesMedicas,
      edad: calcularEdad(ficha.fecha_nacimiento),
      origenes: ORIGENES,
      estados: ESTADOS,
      formatearFecha,
      showSidebar: false,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    next(err);
  }
});

// Antecedentes del paciente (alta o actualización)
router.post('/internaciones/:id/antecedentes', soloDoctor, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  const datos = internaciones.validarAntecedentes(req.body);
  if (datos.error) return volver(res, id, 'error', datos.error);

  try {
    const resultado = await pool.enTransaccion(client =>
      internaciones.guardarAntecedentes(client, id, req.session.usuario.id, datos));
    if (resultado.error) return volver(res, id, 'error', resultado.error);
    volver(res, id, 'success', 'antecedentes');
  } catch (err) {
    next(err);
  }
});

// Nueva evaluación de enfermería (signos vitales, aspecto general, síntomas y plan de cuidados)
router.post('/internaciones/:id/enfermeria', soloDoctor, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  const datos = internaciones.validarEvaluacionEnfermeria(req.body);
  if (datos.error) return volver(res, id, 'error', datos.error);

  try {
    const resultado = await pool.enTransaccion(client =>
      internaciones.registrarEvaluacionEnfermeria(client, id, req.session.usuario.id, datos));
    if (resultado.error) return volver(res, id, 'error', resultado.error);
    volver(res, id, 'success', 'enfermeria');
  } catch (err) {
    next(err);
  }
});

// Nueva evaluación médica (diagnóstico, plan de tratamiento y observaciones)
router.post('/internaciones/:id/evaluacion-medica', soloDoctor, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  const datos = internaciones.validarEvaluacionMedica(req.body);
  if (datos.error) return volver(res, id, 'error', datos.error);

  try {
    const resultado = await pool.enTransaccion(client =>
      internaciones.registrarEvaluacionMedica(client, id, req.session.usuario.id, datos));
    if (resultado.error) return volver(res, id, 'error', resultado.error);
    volver(res, id, 'success', 'evaluacion_medica');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
