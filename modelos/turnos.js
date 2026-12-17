// Lógica de turnos: validación, alta, listado y cancelación.
// Las funciones que tocan la base reciben un `client` (o el pool) para poder probarlas dentro de una transacción.

const { ESPECIALIDADES, PARA_TODOS } = require('../utilidades/etiquetas');

const ZONA = 'America/Argentina/Buenos_Aires';
const OFFSET_ZONA = '-03:00'; // Argentina no usa horario de verano

// Fecha y hora actual de Argentina con el formato de <input type="datetime-local">
function ahoraLocal(ahora = new Date()) {
  return ahora.toLocaleString('sv-SE', { timeZone: ZONA }).replace(' ', 'T').slice(0, 16);
}

// Valida una fecha de <input type="datetime-local">. Devuelve { error } o { fechaTurno }
function validarFecha(fecha_turno, ahora = new Date()) {
  if (typeof fecha_turno !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(fecha_turno)) {
    return { error: 'Fecha y hora inválidas', campo: 'fecha_turno' };
  }
  const fechaTurno = new Date(`${fecha_turno}:00${OFFSET_ZONA}`);
  if (Number.isNaN(fechaTurno.getTime())) return { error: 'Fecha y hora inválidas', campo: 'fecha_turno' };
  if (fechaTurno <= ahora) return { error: 'La fecha del turno debe ser futura', campo: 'fecha_turno' };
  return { fechaTurno };
}

// Valida los datos del formulario. Devuelve { error } o { fechaTurno, especialidad, motivo }
function validarTurno({ fecha_turno, especialidad, motivo_turno }, ahora = new Date()) {
  const motivo = typeof motivo_turno === 'string' ? motivo_turno.trim() : '';
  if (!motivo) return { error: 'El motivo del turno es obligatorio', campo: 'motivo_turno' };
  if (motivo.length > 500) return { error: 'El motivo del turno es demasiado largo', campo: 'motivo_turno' };

  if (!ESPECIALIDADES.includes(especialidad)) return { error: 'Especialidad inválida', campo: 'especialidad' };

  const fecha = validarFecha(fecha_turno, ahora);
  if (fecha.error) return fecha;

  return { fechaTurno: fecha.fechaTurno, especialidad, motivo };
}

// El paciente pide un turno: queda 'solicitado' hasta que admisión lo acepte (puede pedir varios)
async function crearTurno(client, { pacienteId, fechaTurno, especialidad, motivo, medicoId = null }) {
  const { rows } = await client.query(
    `INSERT INTO turnos (paciente_id, motivo_turno, fecha, fecha_turno, especialidad, estado, medico_id)
     VALUES ($1, $2, NOW(), $3, $4, 'solicitado', $5)
     RETURNING id`,
    [pacienteId, motivo, fechaTurno, especialidad, medicoId]
  );
  return rows[0].id;
}

// Turnos del paciente: los que esperan aprobación o están confirmados primero (el más próximo arriba), después el historial
async function listarTurnosPaciente(client, pacienteId) {
  const { rows } = await client.query(
    `SELECT t.id, t.fecha_turno, t.especialidad, t.motivo_turno, t.estado, t.atendido_en,
            m.nombre AS medico, m.especialidad AS medico_especialidad
     FROM turnos t
     LEFT JOIN medicos m ON m.id = t.medico_id
     WHERE t.paciente_id = $1
     ORDER BY (t.estado IN ('solicitado', 'reservado', 'pendiente')) DESC,
              CASE WHEN t.estado IN ('solicitado', 'reservado', 'pendiente') THEN t.fecha_turno END ASC,
              t.fecha_turno DESC, t.id DESC`,
    [pacienteId]
  );
  return rows;
}

// El paciente cancela un turno propio que espera aprobación o está confirmado. Devuelve true si se canceló
async function cancelarTurnoPaciente(client, { turnoId, pacienteId }) {
  const { rowCount } = await client.query(
    `UPDATE turnos SET estado = 'cancelado'
     WHERE id = $1 AND paciente_id = $2 AND estado IN ('solicitado', 'reservado', 'pendiente')`,
    [turnoId, pacienteId]
  );
  return rowCount === 1;
}

const ESTADOS_AGENDA = ['solicitado', 'reservado', 'pendiente', 'atendido', 'cancelado', 'rechazado', 'todos'];

// ¿Este médico puede atender un turno de esta especialidad? (Clínica médica y "Otra", cualquiera)
function puedeAtender(especialidadMedico, especialidadTurno) {
  return !especialidadTurno || PARA_TODOS.includes(especialidadTurno) || especialidadMedico === especialidadTurno;
}

// Médicos a los que admisión puede asignar turnos
async function listarMedicos(client) {
  const { rows } = await client.query("SELECT id, nombre, especialidad, franja FROM medicos WHERE rol = 'medico' ORDER BY nombre");
  return rows;
}

// Agenda del personal, los de hoy en adelante primero y luego los vencidos.
// Con medicoId, solo los turnos de ese médico (y los confirmados viejos sin médico que puede atender).
// Trae lo que el médico necesita para decidir: datos del paciente, alergias y la última derivación
async function listarAgenda(client, estado, porDefecto = 'pendiente', medicoId = null) {
  const filtro = ESTADOS_AGENDA.includes(estado) ? estado : porDefecto;
  const { rows } = await client.query(
    `SELECT t.id, t.fecha_turno, t.especialidad, t.motivo_turno, t.estado, t.atendido_en, t.medico_id,
            p.id AS paciente_id, p.nombre AS paciente, p.dni, p.es_nn, p.sexo, p.fecha_nacimiento,
            p.obra_social, p.tipo_sangre, a.alergias,
            d.motivo_derivacion, d.especialidad_derivacion,
            m.nombre AS medico
     FROM turnos t
     JOIN pacientes p ON p.id = t.paciente_id
     LEFT JOIN antecedentes a ON a.paciente_id = p.id
     LEFT JOIN LATERAL (
       SELECT motivo_derivacion, especialidad_derivacion FROM derivaciones
       WHERE paciente_id = p.id ORDER BY creado_en DESC LIMIT 1
     ) d ON true
     LEFT JOIN medicos m ON m.id = t.medico_id
     WHERE ($1 = 'todos' OR t.estado = $1)
       AND ($2::int IS NULL OR t.medico_id = $2 OR (
             t.medico_id IS NULL AND t.estado = 'pendiente' AND (t.especialidad IS NULL
               OR t.especialidad = ANY($3) OR t.especialidad = (SELECT especialidad FROM medicos WHERE id = $2))))
     ORDER BY (t.estado IN ('solicitado', 'reservado', 'pendiente')) DESC,
              (t.fecha_turno >= date_trunc('day', now() AT TIME ZONE '${ZONA}') AT TIME ZONE '${ZONA}') DESC,
              CASE WHEN t.estado IN ('solicitado', 'reservado', 'pendiente') THEN t.fecha_turno END ASC,
              t.fecha_turno DESC, t.id DESC
     LIMIT 200`,
    [filtro, medicoId, PARA_TODOS]
  );
  return { filtro, turnos: rows };
}

// Admisión acepta un pedido: fija la fecha (la propuesta u otra) y se lo reserva a un médico que pueda atenderlo.
// Un paciente sin DNI está incompleto y no se le puede dar un turno. Devuelve { error } o { ok }
async function aceptarTurno(client, { turnoId, admisionId, medicoId, fechaTurno = null }, ahora = new Date()) {
  const { rows } = await client.query(
    `SELECT t.fecha_turno, t.especialidad, p.dni
     FROM turnos t JOIN pacientes p ON p.id = t.paciente_id
     WHERE t.id = $1 AND t.estado = 'solicitado'
     FOR UPDATE OF t, p`,
    [turnoId]
  );
  if (!rows.length) return { error: 'El turno ya no está esperando aprobación' };
  if (!rows[0].dni) return { error: 'El paciente no tiene DNI: cargalo antes de aceptar el turno' };

  const fecha = fechaTurno || rows[0].fecha_turno;
  if (fecha <= ahora) return { error: 'La fecha propuesta ya pasó: elegí otra antes de aceptar' };

  const medico = await client.query("SELECT especialidad FROM medicos WHERE id = $1 AND rol = 'medico'", [medicoId]);
  if (!medico.rowCount) return { error: 'Elegí el médico que va a atender el turno' };
  if (!puedeAtender(medico.rows[0].especialidad, rows[0].especialidad)) {
    return { error: `Ese médico no atiende ${rows[0].especialidad}` };
  }

  await client.query(
    `UPDATE turnos SET estado = 'reservado', fecha_turno = $2, medico_id = $3, aceptado_por = $4, aceptado_en = now()
     WHERE id = $1`,
    [turnoId, fecha, medicoId, admisionId]
  );
  return { ok: true };
}

// El médico acepta el turno que admisión le reservó: queda confirmado
async function confirmarTurno(client, { turnoId, medicoId }) {
  const { rowCount } = await client.query(
    "UPDATE turnos SET estado = 'pendiente' WHERE id = $1 AND medico_id = $2 AND estado = 'reservado'",
    [turnoId, medicoId]
  );
  return rowCount === 1;
}

// El médico no puede tomarlo: vuelve a admisión para que lo reasigne
async function devolverTurno(client, { turnoId, medicoId }) {
  const { rowCount } = await client.query(
    `UPDATE turnos SET estado = 'solicitado', medico_id = NULL, aceptado_por = NULL, aceptado_en = NULL
     WHERE id = $1 AND medico_id = $2 AND estado = 'reservado'`,
    [turnoId, medicoId]
  );
  return rowCount === 1;
}

// Admisión rechaza un pedido que todavía espera aprobación
async function rechazarTurno(client, turnoId) {
  const { rowCount } = await client.query(
    "UPDATE turnos SET estado = 'rechazado' WHERE id = $1 AND estado = 'solicitado'",
    [turnoId]
  );
  return rowCount === 1;
}

// Pedidos que esperan a admisión (el globito de la agenda)
async function contarSolicitados(client) {
  const { rows } = await client.query("SELECT count(*)::int AS n FROM turnos WHERE estado = 'solicitado'");
  return rows[0].n;
}

// Turnos que admisión le reservó al médico y todavía no aceptó (su globito)
async function contarParaAceptar(client, medicoId) {
  const { rows } = await client.query(
    "SELECT count(*)::int AS n FROM turnos WHERE estado = 'reservado' AND medico_id = $1",
    [medicoId]
  );
  return rows[0].n;
}

// Cuántos turnos del paciente esperan aprobación (de admisión o del médico) y cuántos están confirmados a futuro
async function resumenPaciente(client, pacienteId) {
  const { rows } = await client.query(
    `SELECT count(*) FILTER (WHERE estado IN ('solicitado', 'reservado'))::int AS esperando,
            count(*) FILTER (WHERE estado = 'pendiente' AND fecha_turno >= now())::int AS confirmados
     FROM turnos WHERE paciente_id = $1`,
    [pacienteId]
  );
  return rows[0];
}

// El médico atiende un turno confirmado suyo (o uno viejo sin médico): queda registrado quién y cuándo
async function atenderTurno(client, { turnoId, medicoId }) {
  const { rowCount } = await client.query(
    `UPDATE turnos SET estado = 'atendido', medico_id = $2, atendido_en = now()
     WHERE id = $1 AND estado = 'pendiente' AND (medico_id IS NULL OR medico_id = $2)`,
    [turnoId, medicoId]
  );
  return rowCount === 1;
}

// Cancela un turno reservado o confirmado. Admisión puede cualquiera; el médico (medicoId), solo los suyos
async function cancelarTurnoMedico(client, turnoId, medicoId = null) {
  const { rowCount } = await client.query(
    `UPDATE turnos SET estado = 'cancelado'
     WHERE id = $1 AND estado IN ('reservado', 'pendiente') AND ($2::int IS NULL OR medico_id IS NULL OR medico_id = $2)`,
    [turnoId, medicoId]
  );
  return rowCount === 1;
}

module.exports = {
  ESPECIALIDADES, ESTADOS_AGENDA, ahoraLocal, validarFecha, validarTurno, crearTurno,
  listarTurnosPaciente, cancelarTurnoPaciente,
  puedeAtender, listarMedicos, listarAgenda, aceptarTurno, confirmarTurno, devolverTurno, rechazarTurno,
  contarSolicitados, contarParaAceptar, resumenPaciente, atenderTurno, cancelarTurnoMedico
};
