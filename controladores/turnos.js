const pool = require('../configuracion/conexionBD');
const pacientes = require('../modelos/pacientes');
const turnos = require('../modelos/turnos');
const { formatearFecha } = require('../utilidades/formato');

const ESTADOS = { pendiente: 'Pendiente', atendido: 'Atendido', cancelado: 'Cancelado' };

// Formulario para sacar un turno
async function formulario(req, res, next) {
  try {
    const paciente = await pacientes.buscarPorId(pool, req.session.usuario.id);
    res.render("admisiones/turno", {
      pacienteSeleccionado: paciente,
      error: req.query.error,
      especialidades: turnos.ESPECIALIDADES,
      minimoTurno: turnos.ahoraLocal()
    });
  } catch (err) {
    next(err);
  }
}

// Siempre se crea un turno pendiente nuevo: el paciente puede tener varios
async function crear(req, res, next) {
  const pacienteId = req.session.usuario.id;

  const datos = turnos.validarTurno(req.body);
  if (datos.error) return res.redirect(`/turno?error=${encodeURIComponent(datos.error)}`);

  try {
    await pool.enTransaccion(async (client) => {
      // Completa solo los datos que le faltan al paciente de la sesión
      await pacientes.completarDatos(client, pacienteId, req.body);
      await turnos.crearTurno(client, { pacienteId, ...datos });
    });

    res.redirect("/mis-turnos?success=turno");
  } catch (error) {
    if (error.code === '23505') return res.redirect('/turno?error=El DNI ya está registrado');
    next(error);
  }
}

// Turnos del paciente: pendientes primero y luego el historial
async function misTurnos(req, res, next) {
  try {
    const lista = await turnos.listarTurnosPaciente(pool, req.session.usuario.id);
    res.render("admisiones/mis-turnos", {
      turnos: lista,
      estados: ESTADOS,
      formatearFecha,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    next(err);
  }
}

// El paciente cancela un turno propio que siga pendiente
async function cancelarPropio(req, res, next) {
  const turnoId = Number(req.params.id);
  if (!Number.isInteger(turnoId)) return res.redirect('/mis-turnos?error=Turno inexistente');

  try {
    const cancelado = await turnos.cancelarTurnoPaciente(pool, { turnoId, pacienteId: req.session.usuario.id });
    if (!cancelado) return res.redirect('/mis-turnos?error=No se puede cancelar ese turno');
    res.redirect('/mis-turnos?success=turno_cancelado');
  } catch (err) {
    next(err);
  }
}

// Agenda de turnos para los médicos (?estado=pendiente|atendido|cancelado|todos)
async function agenda(req, res, next) {
  try {
    const { filtro, turnos: lista } = await turnos.listarAgenda(pool, req.query.estado);
    res.render("admisiones/agenda", {
      turnos: lista,
      filtro,
      estados: ESTADOS,
      formatearFecha,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    next(err);
  }
}

// Vuelve a la agenda conservando el filtro que se estaba usando
function volverAgenda(req, res, mensaje) {
  const filtro = turnos.ESTADOS_AGENDA.includes(req.query.estado) ? req.query.estado : 'pendiente';
  res.redirect(`/turnos?estado=${filtro}&${mensaje}`);
}

// El médico de la sesión marca el turno como atendido
async function atender(req, res, next) {
  const turnoId = Number(req.params.id);
  if (!Number.isInteger(turnoId)) return volverAgenda(req, res, 'error=Turno inexistente');

  try {
    const atendido = await turnos.atenderTurno(pool, { turnoId, medicoId: req.session.usuario.id });
    if (!atendido) return volverAgenda(req, res, 'error=El turno ya no está pendiente');
    volverAgenda(req, res, 'success=turno_atendido');
  } catch (err) {
    next(err);
  }
}

async function cancelar(req, res, next) {
  const turnoId = Number(req.params.id);
  if (!Number.isInteger(turnoId)) return volverAgenda(req, res, 'error=Turno inexistente');

  try {
    const cancelado = await turnos.cancelarTurnoMedico(pool, turnoId);
    if (!cancelado) return volverAgenda(req, res, 'error=El turno ya no está pendiente');
    volverAgenda(req, res, 'success=turno_cancelado');
  } catch (err) {
    next(err);
  }
}

module.exports = {
  formulario,
  crear,
  misTurnos,
  cancelarPropio,
  agenda,
  atender,
  cancelar
};
