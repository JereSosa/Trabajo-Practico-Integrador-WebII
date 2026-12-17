const pool = require('../configuracion/conexionBD');
const { formatearFecha, calcularEdad } = require('../utilidades/formato');
const { ORIGENES, ESTADOS_INTERNACION } = require('../utilidades/etiquetas');
const { volverAFicha: volver } = require('../utilidades/redirigir');
const { armarHojas } = require('../utilidades/hojas');
const internaciones = require('../modelos/internaciones');
const tratamientos = require('../modelos/tratamientos');
const admision = require('../modelos/admision');
const emergencias = require('../modelos/emergencias');
const camas = require('../modelos/camas');

// Ficha de la internación: datos del paciente y del ingreso, antecedentes y registros clínicos
async function verFicha(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  try {
    const ficha = await internaciones.obtenerFicha(pool, id);
    if (!ficha) return next();
    const evaluacionesEnfermeria = await internaciones.listarEvaluacionesEnfermeria(pool, id);
    const evaluacionesMedicas = await internaciones.listarEvaluacionesMedicas(pool, id);
    const estudios = await tratamientos.listarEstudios(pool, id);
    const medicaciones = await tratamientos.listarMedicaciones(pool, id);
    const otras = await internaciones.otrasInternaciones(pool, ficha.paciente_id, id);

    // Dos modos: "ver" (solo lectura, en hojas por día) y "cargar" (formularios), este solo para quien carga datos
    const rol = req.session.usuario.rol;
    const puedeCargar = ficha.estado === 'activa' && (rol === 'medico' || rol === 'enfermero');
    const modo = puedeCargar && req.query.modo === 'cargar' ? 'cargar' : 'ver';

    // Una internación activa en emergencias se puede trasladar a una cama libre de sala
    const enEmergencia = ficha.estado === 'activa' && camas.esAlaEmergencia(ficha.ala);
    const camasSala = enEmergencia ? await camas.camasAsignables(pool, ficha.sexo) : [];

    // Un NN internado se puede vincular con un paciente ya registrado (solo lo ve quien puede identificarlo)
    const puedeIdentificar = ficha.estado === 'activa' && ficha.es_nn && ['medico', 'admision'].includes(req.session.usuario.rol);
    const buscar = typeof req.query.buscar === 'string' ? req.query.buscar.trim().slice(0, 100) : '';
    const vinculables = puedeIdentificar ? await emergencias.pacientesVinculables(pool, buscar) : [];

    res.render('internaciones/ficha', {
      ficha,
      vinculables,
      buscar,
      enEmergencia,
      camasSala,
      evaluacionesEnfermeria,
      evaluacionesMedicas,
      estudios,
      medicaciones,
      hojas: armarHojas({ fechaIngreso: ficha.fecha_ingreso, enfermeria: evaluacionesEnfermeria, medicas: evaluacionesMedicas, estudios, medicaciones }),
      otras,
      modo,
      puedeCargar,
      tiposEstudio: tratamientos.TIPOS_ESTUDIO,
      estadosEstudio: tratamientos.ESTADOS_ESTUDIO,
      vias: tratamientos.VIAS,
      edad: calcularEdad(ficha.fecha_nacimiento),
      origenes: ORIGENES,
      estados: ESTADOS_INTERNACION,
      formatearFecha,
      showSidebar: false,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    next(err);
  }
}

// Antecedentes del paciente (alta o actualización)
async function guardarAntecedentes(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  const datos = internaciones.validarAntecedentes(req.body);
  if (datos.error) return volver(res, id, 'error', datos.error, datos.campo);

  try {
    const resultado = await pool.enTransaccion(client =>
      internaciones.guardarAntecedentes(client, id, req.session.usuario.id, datos));
    if (resultado.error) return volver(res, id, 'error', resultado.error, resultado.campo);
    volver(res, id, 'success', 'antecedentes');
  } catch (err) {
    next(err);
  }
}

// Nueva evaluación de enfermería (signos vitales, aspecto general, síntomas y plan de cuidados)
async function registrarEnfermeria(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  const datos = internaciones.validarEvaluacionEnfermeria(req.body);
  if (datos.error) return volver(res, id, 'error', datos.error, datos.campo);

  try {
    const resultado = await pool.enTransaccion(client =>
      internaciones.registrarEvaluacionEnfermeria(client, id, req.session.usuario.id, datos));
    if (resultado.error) return volver(res, id, 'error', resultado.error, resultado.campo);
    volver(res, id, 'success', 'enfermeria');
  } catch (err) {
    next(err);
  }
}

// Nueva evaluación médica (diagnóstico, plan de tratamiento y observaciones)
async function registrarEvaluacionMedica(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  const datos = internaciones.validarEvaluacionMedica(req.body);
  if (datos.error) return volver(res, id, 'error', datos.error, datos.campo);

  try {
    const resultado = await pool.enTransaccion(client =>
      internaciones.registrarEvaluacionMedica(client, id, req.session.usuario.id, datos));
    if (resultado.error) return volver(res, id, 'error', resultado.error, resultado.campo);
    volver(res, id, 'success', 'evaluacion_medica');
  } catch (err) {
    next(err);
  }
}

// Cancelación de la internación (error de admisión o paciente arrepentido)
async function cancelar(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  try {
    const resultado = await pool.enTransaccion(client => internaciones.cancelarInternacion(client, {
      internacionId: id,
      medicoId: req.session.usuario.id,
      motivo: req.body.motivo_cancelacion,
      camaSinUso: req.body.cama_sin_uso === 'on'
    }));
    if (resultado.error) return volver(res, id, 'error', resultado.error, resultado.campo);
    volver(res, id, 'success', 'cancelada');
  } catch (err) {
    next(err);
  }
}

// Identificación de un paciente NN: completa sus datos o lo fusiona con el paciente que ya existe con ese DNI
async function identificar(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  const datos = admision.validarPaciente(req.body, new Date(), { obraSocialObligatoria: false });
  if (datos.error) return volver(res, id, 'error', datos.error, datos.campo);

  try {
    const resultado = await pool.enTransaccion(client => emergencias.identificarPaciente(client, id, datos));
    if (resultado.error) return volver(res, id, 'error', resultado.error, resultado.campo);
    volver(res, id, 'success', resultado.fusionado ? 'identificado_fusionado' : 'identificado');
  } catch (err) {
    // Otro alta con el mismo DNI en simultáneo
    if (err.code === '23505') return volver(res, id, 'error', 'Ese DNI ya está registrado: vuelva a intentar la identificación.');
    next(err);
  }
}

// Vincula un paciente NN con un paciente ya registrado, elegido de la lista
async function vincular(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  const pacienteId = Number(req.body.paciente_id);
  if (!Number.isInteger(pacienteId) || pacienteId <= 0) return volver(res, id, 'error', 'Seleccione el paciente a vincular.');

  try {
    const resultado = await pool.enTransaccion(client => emergencias.vincularPaciente(client, id, pacienteId));
    if (resultado.error) return volver(res, id, 'error', resultado.error, resultado.campo);
    volver(res, id, 'success', 'identificado_fusionado');
  } catch (err) {
    next(err);
  }
}

// Traslado de emergencias a una cama de sala (el paciente ya está registrado: solo cambia la ubicación)
async function trasladar(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  const camaId = Number(req.body.cama_id);
  if (!Number.isInteger(camaId) || camaId <= 0) return volver(res, id, 'error', 'Seleccione la cama de destino.');

  try {
    const resultado = await pool.enTransaccion(client => emergencias.trasladarASala(client, id, camaId));
    if (resultado.error) return volver(res, id, 'error', resultado.error, resultado.campo);
    volver(res, id, 'success', 'trasladado');
  } catch (err) {
    if (err.code === '23505') return volver(res, id, 'error', 'La cama fue tomada por otro paciente: elija otra.');
    next(err);
  }
}

module.exports = {
  verFicha,
  guardarAntecedentes,
  registrarEnfermeria,
  registrarEvaluacionMedica,
  cancelar,
  identificar,
  vincular,
  trasladar
};
