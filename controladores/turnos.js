const pool = require('../configuracion/conexionBD');
const pacientes = require('../modelos/pacientes');
const turnos = require('../modelos/turnos');
const { formatearFecha, calcularEdad } = require('../utilidades/formato');
const { leerObraSocial } = require('../utilidades/obraSocial');
const { conCampo } = require('../utilidades/redirigir');

const ESTADOS = {
  solicitado: 'Esperando aprobación', reservado: 'Esperando al médico', pendiente: 'Confirmado', atendido: 'Atendido',
  cancelado: 'Cancelado', rechazado: 'Rechazado'
};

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

// El paciente pide un turno: queda esperando que admisión lo acepte (puede pedir varios)
async function crear(req, res, next) {
  const pacienteId = req.session.usuario.id;

  const datos = turnos.validarTurno(req.body);
  if (datos.error) return res.redirect(`/turno?error=${encodeURIComponent(datos.error)}${conCampo(datos.campo)}`);
  const obra = leerObraSocial(req.body);
  if (obra.error) return res.redirect(`/turno?error=${encodeURIComponent(obra.error)}${conCampo(obra.campo)}`);

  try {
    await pool.enTransaccion(async (client) => {
      // Completa solo los datos que le faltan al paciente de la sesión (el DNI lo carga admisión)
      await pacientes.completarDatos(client, pacienteId, { ...req.body, obra_social: obra.valor });
      await turnos.crearTurno(client, { pacienteId, ...datos });
    });

    res.redirect("/mis-turnos?success=turno");
  } catch (error) {
    next(error);
  }
}

// Turnos del paciente: los que esperan aprobación o están confirmados primero y luego el historial
async function misTurnos(req, res, next) {
  try {
    const lista = await turnos.listarTurnosPaciente(pool, req.session.usuario.id);
    const paciente = await pacientes.buscarPorId(pool, req.session.usuario.id);
    res.render("admisiones/mis-turnos", {
      turnos: lista,
      sinDni: !paciente || !paciente.dni,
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

// Agenda de turnos (?estado=solicitado|reservado|pendiente|atendido|cancelado|rechazado|todos).
// Admisión entra viendo los pedidos por aprobar y ve todos; el médico ve solo los suyos, empezando por los confirmados
async function agenda(req, res, next) {
  try {
    const esMedico = req.session.usuario.rol === 'medico';
    const medicoId = esMedico ? req.session.usuario.id : null;
    const { filtro, turnos: lista } = await turnos.listarAgenda(pool, req.query.estado, esMedico ? 'pendiente' : 'solicitado', medicoId);
    res.render("admisiones/agenda", {
      turnos: lista,
      filtro,
      medicos: esMedico ? [] : await turnos.listarMedicos(pool),
      paraAceptar: esMedico ? await turnos.contarParaAceptar(pool, medicoId) : 0,
      puedeAtender: turnos.puedeAtender,
      calcularEdad,
      estados: ESTADOS,
      formatearFecha,
      aLocal: turnos.ahoraLocal,
      minimoTurno: turnos.ahoraLocal(),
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

// Admisión acepta el pedido con la fecha propuesta o con otra, y se lo reserva a un médico
async function aceptar(req, res, next) {
  const turnoId = Number(req.params.id);
  if (!Number.isInteger(turnoId)) return volverAgenda(req, res, 'error=Turno inexistente');

  let fechaTurno = null;
  if (req.body.fecha_turno) {
    const fecha = turnos.validarFecha(req.body.fecha_turno);
    if (fecha.error) return volverAgenda(req, res, 'error=' + encodeURIComponent(fecha.error));
    fechaTurno = fecha.fechaTurno;
  }

  try {
    const medicoId = Number(req.body.medico_id) || null;
    const resultado = await pool.enTransaccion(client =>
      turnos.aceptarTurno(client, { turnoId, admisionId: req.session.usuario.id, medicoId, fechaTurno })
    );
    if (resultado.error) return volverAgenda(req, res, 'error=' + encodeURIComponent(resultado.error));
    volverAgenda(req, res, 'success=turno_aceptado');
  } catch (err) {
    next(err);
  }
}

// El médico acepta (confirmar) o devuelve a admisión un turno que le reservaron
function respuestaMedico(accion, exito) {
  return async (req, res, next) => {
    const turnoId = Number(req.params.id);
    if (!Number.isInteger(turnoId)) return volverAgenda(req, res, 'error=Turno inexistente');
    try {
      const hecho = await accion(pool, { turnoId, medicoId: req.session.usuario.id });
      if (!hecho) return volverAgenda(req, res, 'error=Ese turno ya no está esperando tu respuesta');
      volverAgenda(req, res, 'success=' + exito);
    } catch (err) {
      next(err);
    }
  };
}
const confirmar = respuestaMedico(turnos.confirmarTurno, 'turno_confirmado');
const devolver = respuestaMedico(turnos.devolverTurno, 'turno_devuelto');

async function rechazar(req, res, next) {
  const turnoId = Number(req.params.id);
  if (!Number.isInteger(turnoId)) return volverAgenda(req, res, 'error=Turno inexistente');

  try {
    const rechazado = await turnos.rechazarTurno(pool, turnoId);
    if (!rechazado) return volverAgenda(req, res, 'error=El turno ya no está esperando aprobación');
    volverAgenda(req, res, 'success=turno_rechazado');
  } catch (err) {
    next(err);
  }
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
    const medicoId = req.session.usuario.rol === 'medico' ? req.session.usuario.id : null;
    const cancelado = await turnos.cancelarTurnoMedico(pool, turnoId, medicoId);
    if (!cancelado) return volverAgenda(req, res, 'error=El turno ya no se puede cancelar');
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
  aceptar,
  confirmar,
  devolver,
  rechazar,
  atender,
  cancelar
};
