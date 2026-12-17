const pool = require('../configuracion/conexionBD');
const pacientes = require('../modelos/pacientes');
const turnos = require('../modelos/turnos');
const horarios = require('../modelos/horarios');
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
      hoy: turnos.ahoraLocal().slice(0, 10)
    });
  } catch (err) {
    next(err);
  }
}

// Vuelve al formulario de turno con el error. Conserva el médico y el día elegidos, y marca un campo visible
// (el horario viaja oculto: se marca el día; el médico es un grupo de opciones: se marca la especialidad)
function volverAlTurno(req, res, error, campo) {
  const visible = { fecha_turno: 'dia_turno', medico_id: 'especialidad' }[campo] || campo;
  const medico = /^\d+$/.test(req.body.medico_id || '') ? `&medico=${req.body.medico_id}` : '';
  const dia = /^\d{4}-\d{2}-\d{2}/.test(req.body.fecha_turno || '') ? `&dia=${req.body.fecha_turno.slice(0, 10)}` : '';
  res.redirect(`/turno?error=${encodeURIComponent(error)}${conCampo(visible)}${medico}${dia}`);
}

// El paciente pide un turno con el médico y el horario que eligió: queda esperando que admisión lo acepte
async function crear(req, res, next) {
  const pacienteId = req.session.usuario.id;

  const datos = turnos.validarTurno(req.body);
  if (datos.error) return volverAlTurno(req, res, datos.error, datos.campo);
  const obra = leerObraSocial(req.body);
  if (obra.error) return volverAlTurno(req, res, obra.error, obra.campo);

  try {
    const resultado = await pool.enTransaccion(async (client) => {
      // El médico elegido tiene que atender esa especialidad y el horario tiene que ser suyo y estar libre
      const horario = await horarios.validarHorario(client, {
        medicoId: Number(req.body.medico_id), especialidad: datos.especialidad, fechaTurno: req.body.fecha_turno
      });
      if (horario.error) return horario;
      // Completa solo los datos que le faltan al paciente de la sesión (el DNI lo carga admisión)
      await pacientes.completarDatos(client, pacienteId, { ...req.body, obra_social: obra.valor });
      await turnos.crearTurno(client, { pacienteId, ...datos, fechaTurno: horario.fechaTurno, medicoId: Number(req.body.medico_id) });
      return { ok: true };
    });
    if (resultado.error) return volverAlTurno(req, res, resultado.error, resultado.campo);

    res.redirect("/mis-turnos?success=turno");
  } catch (error) {
    // Dos pedidos al mismo tiempo para el mismo horario: el índice único frena el segundo
    if (error.code === '23505') return volverAlTurno(req, res, 'Ese horario lo acaba de tomar otra persona: elegí otro.', 'fecha_turno');
    next(error);
  }
}

// Médicos que atienden una especialidad, con su horario (para elegir al sacar o aceptar un turno)
async function medicosDisponibles(req, res, next) {
  try {
    const especialidad = typeof req.query.especialidad === 'string' ? req.query.especialidad : '';
    if (!turnos.ESPECIALIDADES.includes(especialidad)) return res.status(400).json({ error: 'Especialidad inválida' });
    res.json({ medicos: await horarios.medicosParaEspecialidad(pool, especialidad) });
  } catch (err) {
    next(err);
  }
}

// Horarios libres de un médico en un día
async function horariosDisponibles(req, res, next) {
  try {
    const medicoId = Number(req.query.medico);
    const fecha = typeof req.query.fecha === 'string' ? req.query.fecha : '';
    if (!Number.isInteger(medicoId) || medicoId <= 0) return res.status(400).json({ error: 'Médico inválido' });
    // Admisión ve quién ocupa cada horario y puede excluir el turno que está reservando; el paciente solo ve "No disponible"
    const esAdmision = req.session.usuario.rol === 'admision';
    const excepto = esAdmision && /^\d+$/.test(req.query.excepto || '') ? Number(req.query.excepto) : null;
    res.json(await horarios.horariosLibres(pool, medicoId, fecha, new Date(), { excepto, conNombres: esAdmision }));
  } catch (err) {
    next(err);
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

  try {
    const resultado = await pool.enTransaccion(async (client) => {
      const { rows } = await client.query(
        `SELECT especialidad, medico_id, to_char(fecha_turno AT TIME ZONE 'America/Argentina/Buenos_Aires', 'YYYY-MM-DD"T"HH24:MI') AS fecha
         FROM turnos WHERE id = $1`, [turnoId]);
      if (!rows[0]) return { error: 'Turno inexistente' };
      // Si admisión no cambia el médico o el horario, quedan los que eligió el paciente; igual tienen que estar libres
      const medicoId = Number(req.body.medico_id) || rows[0].medico_id;
      const horario = await horarios.validarHorario(client, {
        medicoId, especialidad: rows[0].especialidad, fechaTurno: req.body.fecha_turno || rows[0].fecha, excepto: turnoId
      });
      if (horario.error) return horario;
      return turnos.aceptarTurno(client, { turnoId, admisionId: req.session.usuario.id, medicoId, fechaTurno: horario.fechaTurno });
    });
    if (resultado.error) return volverAgenda(req, res, 'error=' + encodeURIComponent(resultado.error));
    volverAgenda(req, res, 'success=turno_aceptado');
  } catch (err) {
    if (err.code === '23505') return volverAgenda(req, res, 'error=' + encodeURIComponent('Ese médico ya tiene un turno en ese horario.'));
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
  medicosDisponibles, horariosDisponibles,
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
