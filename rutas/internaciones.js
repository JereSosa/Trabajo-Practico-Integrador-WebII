const express = require('express');
const pool = require('../configuracion/conexionBD');
const { personal, medicoOEnfermero, soloMedico, medicoOAdmision } = require('../middlewares/auth');
const { formatearFecha } = require('../servicios/formato');
const internaciones = require('../servicios/internaciones');
const tratamientos = require('../servicios/tratamientos');
const admision = require('../servicios/admision');
const emergencias = require('../servicios/emergencias');
const servicioCamas = require('../servicios/camas');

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
router.get('/internaciones/:id', personal, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  try {
    const ficha = await internaciones.obtenerFicha(pool, id);
    if (!ficha) return next();
    const evaluacionesEnfermeria = await internaciones.listarEvaluacionesEnfermeria(pool, id);
    const evaluacionesMedicas = await internaciones.listarEvaluacionesMedicas(pool, id);
    const estudios = await tratamientos.listarEstudios(pool, id);
    const medicaciones = await tratamientos.listarMedicaciones(pool, id);

    // Una internación activa en emergencias se puede trasladar a una cama libre de sala
    const enEmergencia = ficha.estado === 'activa' && servicioCamas.esAlaEmergencia(ficha.ala);
    const camasSala = enEmergencia ? await servicioCamas.camasAsignables(pool, ficha.sexo) : [];

    // Un NN internado se puede vincular con un paciente ya registrado (solo lo ve quien puede identificarlo)
    const puedeIdentificar = ficha.estado === 'activa' && ficha.es_nn && ['medico', 'admision'].includes(req.session.usuario.rol);
    const vinculables = puedeIdentificar ? await emergencias.pacientesVinculables(pool) : [];

    res.render('internaciones/ficha', {
      ficha,
      vinculables,
      enEmergencia,
      camasSala,
      evaluacionesEnfermeria,
      evaluacionesMedicas,
      estudios,
      medicaciones,
      tiposEstudio: tratamientos.TIPOS_ESTUDIO,
      estadosEstudio: tratamientos.ESTADOS_ESTUDIO,
      vias: tratamientos.VIAS,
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
router.post('/internaciones/:id/antecedentes', medicoOEnfermero, async (req, res, next) => {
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
router.post('/internaciones/:id/enfermeria', medicoOEnfermero, async (req, res, next) => {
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
router.post('/internaciones/:id/evaluacion-medica', soloMedico, async (req, res, next) => {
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

// Pedido de un estudio diagnóstico
router.post('/internaciones/:id/estudios', soloMedico, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  const datos = tratamientos.validarEstudio(req.body);
  if (datos.error) return volver(res, id, 'error', datos.error);

  try {
    const resultado = await pool.enTransaccion(client =>
      tratamientos.solicitarEstudio(client, id, req.session.usuario.id, datos));
    if (resultado.error) return volver(res, id, 'error', resultado.error);
    volver(res, id, 'success', 'estudio_solicitado');
  } catch (err) {
    next(err);
  }
});

// Indicación de medicación
router.post('/internaciones/:id/medicaciones', soloMedico, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  const datos = tratamientos.validarMedicacion(req.body);
  if (datos.error) return volver(res, id, 'error', datos.error);

  try {
    const resultado = await pool.enTransaccion(client =>
      tratamientos.indicarMedicacion(client, id, req.session.usuario.id, datos));
    if (resultado.error) return volver(res, id, 'error', resultado.error);
    volver(res, id, 'success', 'medicacion_indicada');
  } catch (err) {
    next(err);
  }
});

// Cancelación de la internación (error de admisión o paciente arrepentido)
router.post('/internaciones/:id/cancelar', medicoOAdmision, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  try {
    const resultado = await pool.enTransaccion(client => internaciones.cancelarInternacion(client, {
      internacionId: id,
      medicoId: req.session.usuario.id,
      motivo: req.body.motivo_cancelacion,
      camaSinUso: req.body.cama_sin_uso === 'on'
    }));
    if (resultado.error) return volver(res, id, 'error', resultado.error);
    volver(res, id, 'success', 'cancelada');
  } catch (err) {
    next(err);
  }
});

// Identificación de un paciente NN: completa sus datos o lo fusiona con el paciente que ya existe con ese DNI
router.post('/internaciones/:id/identificar', medicoOAdmision, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  const datos = admision.validarPaciente(req.body);
  if (datos.error) return volver(res, id, 'error', datos.error);

  try {
    const resultado = await pool.enTransaccion(client => emergencias.identificarPaciente(client, id, datos));
    if (resultado.error) return volver(res, id, 'error', resultado.error);
    volver(res, id, 'success', resultado.fusionado ? 'identificado_fusionado' : 'identificado');
  } catch (err) {
    // Otro alta con el mismo DNI en simultáneo
    if (err.code === '23505') return volver(res, id, 'error', 'Ese DNI ya está registrado: vuelva a intentar la identificación.');
    next(err);
  }
});

// Vincula un paciente NN con un paciente ya registrado, elegido de la lista
router.post('/internaciones/:id/vincular', medicoOAdmision, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  const pacienteId = Number(req.body.paciente_id);
  if (!Number.isInteger(pacienteId) || pacienteId <= 0) return volver(res, id, 'error', 'Seleccione el paciente a vincular.');

  try {
    const resultado = await pool.enTransaccion(client => emergencias.vincularPaciente(client, id, pacienteId));
    if (resultado.error) return volver(res, id, 'error', resultado.error);
    volver(res, id, 'success', 'identificado_fusionado');
  } catch (err) {
    next(err);
  }
});

// Traslado de emergencias a una cama de sala (el paciente ya está registrado: solo cambia la ubicación)
router.post('/internaciones/:id/trasladar', medicoOAdmision, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  const camaId = Number(req.body.cama_id);
  if (!Number.isInteger(camaId) || camaId <= 0) return volver(res, id, 'error', 'Seleccione la cama de destino.');

  try {
    const resultado = await pool.enTransaccion(client => emergencias.trasladarASala(client, id, camaId));
    if (resultado.error) return volver(res, id, 'error', resultado.error);
    volver(res, id, 'success', 'trasladado');
  } catch (err) {
    if (err.code === '23505') return volver(res, id, 'error', 'La cama fue tomada por otro paciente: elija otra.');
    next(err);
  }
});

// Acciones sobre un estudio o una medicación existente: vuelven a la ficha de su internación
function accionSobre(exito, ejecutar) {
  return async (req, res, next) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return next();
    try {
      const resultado = await pool.enTransaccion(client => ejecutar(client, id, req.body));
      if (!resultado) return next();
      if (resultado.error) return volver(res, resultado.internacionId, 'error', resultado.error);
      volver(res, resultado.internacionId, 'success', exito);
    } catch (err) {
      next(err);
    }
  };
}

router.post('/estudios/:id/resultado', soloMedico,
  accionSobre('resultado_cargado', (client, id, body) => tratamientos.cargarResultado(client, id, body.resultado)));
router.post('/estudios/:id/cancelar', soloMedico,
  accionSobre('estudio_cancelado', (client, id) => tratamientos.cancelarEstudio(client, id)));
router.post('/medicaciones/:id/suspender', soloMedico,
  accionSobre('medicacion_suspendida', (client, id) => tratamientos.suspenderMedicacion(client, id)));

module.exports = router;
