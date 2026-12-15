// Lógica de turnos: validación, alta, listado y cancelación.
// Las funciones que tocan la base reciben un `client` (o el pool) para poder probarlas dentro de una transacción.

const ESPECIALIDADES = [
  'Clínica médica', 'Cardiología', 'Traumatología', 'Pediatría',
  'Ginecología', 'Cirugía general', 'Otra'
];

const ZONA = 'America/Argentina/Buenos_Aires';
const OFFSET_ZONA = '-03:00'; // Argentina no usa horario de verano

// Fecha y hora actual de Argentina con el formato de <input type="datetime-local">
function ahoraLocal(ahora = new Date()) {
  return ahora.toLocaleString('sv-SE', { timeZone: ZONA }).replace(' ', 'T').slice(0, 16);
}

// Valida una fecha de <input type="datetime-local">. Devuelve { error } o { fechaTurno }
function validarFecha(fecha_turno, ahora = new Date()) {
  if (typeof fecha_turno !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(fecha_turno)) {
    return { error: 'Fecha y hora inválidas' };
  }
  const fechaTurno = new Date(`${fecha_turno}:00${OFFSET_ZONA}`);
  if (Number.isNaN(fechaTurno.getTime())) return { error: 'Fecha y hora inválidas' };
  if (fechaTurno <= ahora) return { error: 'La fecha del turno debe ser futura' };
  return { fechaTurno };
}

// Valida los datos del formulario. Devuelve { error } o { fechaTurno, especialidad, motivo }
function validarTurno({ fecha_turno, especialidad, motivo_turno }, ahora = new Date()) {
  const motivo = typeof motivo_turno === 'string' ? motivo_turno.trim() : '';
  if (!motivo) return { error: 'El motivo del turno es obligatorio' };
  if (motivo.length > 500) return { error: 'El motivo del turno es demasiado largo' };

  if (!ESPECIALIDADES.includes(especialidad)) return { error: 'Especialidad inválida' };

  const fecha = validarFecha(fecha_turno, ahora);
  if (fecha.error) return fecha;

  return { fechaTurno: fecha.fechaTurno, especialidad, motivo };
}

// El paciente pide un turno: queda 'solicitado' hasta que admisión lo acepte (puede pedir varios)
async function crearTurno(client, { pacienteId, fechaTurno, especialidad, motivo }) {
  const { rows } = await client.query(
    `INSERT INTO turnos (paciente_id, motivo_turno, fecha, fecha_turno, especialidad, estado)
     VALUES ($1, $2, NOW(), $3, $4, 'solicitado')
     RETURNING id`,
    [pacienteId, motivo, fechaTurno, especialidad]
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
     ORDER BY (t.estado IN ('solicitado', 'pendiente')) DESC,
              CASE WHEN t.estado IN ('solicitado', 'pendiente') THEN t.fecha_turno END ASC,
              t.fecha_turno DESC, t.id DESC`,
    [pacienteId]
  );
  return rows;
}

// El paciente cancela un turno propio que espera aprobación o está confirmado. Devuelve true si se canceló
async function cancelarTurnoPaciente(client, { turnoId, pacienteId }) {
  const { rowCount } = await client.query(
    `UPDATE turnos SET estado = 'cancelado'
     WHERE id = $1 AND paciente_id = $2 AND estado IN ('solicitado', 'pendiente')`,
    [turnoId, pacienteId]
  );
  return rowCount === 1;
}

const ESTADOS_AGENDA = ['solicitado', 'pendiente', 'atendido', 'cancelado', 'rechazado', 'todos'];

// Agenda del personal: por defecto los confirmados, los de hoy en adelante primero y luego los vencidos
async function listarAgenda(client, estado, porDefecto = 'pendiente') {
  const filtro = ESTADOS_AGENDA.includes(estado) ? estado : porDefecto;
  const { rows } = await client.query(
    `SELECT t.id, t.fecha_turno, t.especialidad, t.motivo_turno, t.estado, t.atendido_en,
            p.id AS paciente_id, p.nombre AS paciente, p.dni, p.es_nn,
            m.nombre AS medico
     FROM turnos t
     JOIN pacientes p ON p.id = t.paciente_id
     LEFT JOIN medicos m ON m.id = t.medico_id
     WHERE $1 = 'todos' OR t.estado = $1
     ORDER BY (t.estado IN ('solicitado', 'pendiente')) DESC,
              (t.fecha_turno >= date_trunc('day', now() AT TIME ZONE '${ZONA}') AT TIME ZONE '${ZONA}') DESC,
              CASE WHEN t.estado IN ('solicitado', 'pendiente') THEN t.fecha_turno END ASC,
              t.fecha_turno DESC, t.id DESC
     LIMIT 200`,
    [filtro]
  );
  return { filtro, turnos: rows };
}

// Admisión acepta un pedido: con la fecha que propuso el paciente o con otra.
// Un paciente sin DNI está incompleto y no se le puede confirmar un turno. Devuelve { error } o { ok }
async function aceptarTurno(client, { turnoId, admisionId, fechaTurno = null }, ahora = new Date()) {
  const { rows } = await client.query(
    `SELECT t.fecha_turno, p.dni
     FROM turnos t JOIN pacientes p ON p.id = t.paciente_id
     WHERE t.id = $1 AND t.estado = 'solicitado'
     FOR UPDATE OF t, p`,
    [turnoId]
  );
  if (!rows.length) return { error: 'El turno ya no está esperando aprobación' };
  if (!rows[0].dni) return { error: 'El paciente no tiene DNI: cargalo antes de aceptar el turno' };

  const fecha = fechaTurno || rows[0].fecha_turno;
  if (fecha <= ahora) return { error: 'La fecha propuesta ya pasó: elegí otra antes de aceptar' };

  await client.query(
    `UPDATE turnos SET estado = 'pendiente', fecha_turno = $2, aceptado_por = $3, aceptado_en = now()
     WHERE id = $1`,
    [turnoId, fecha, admisionId]
  );
  return { ok: true };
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

// Cuántos turnos del paciente esperan aprobación y cuántos están confirmados a futuro
async function resumenPaciente(client, pacienteId) {
  const { rows } = await client.query(
    `SELECT count(*) FILTER (WHERE estado = 'solicitado')::int AS esperando,
            count(*) FILTER (WHERE estado = 'pendiente' AND fecha_turno >= now())::int AS confirmados
     FROM turnos WHERE paciente_id = $1`,
    [pacienteId]
  );
  return rows[0];
}

// El médico atiende un turno pendiente: queda registrado quién lo atendió y cuándo
async function atenderTurno(client, { turnoId, medicoId }) {
  const { rowCount } = await client.query(
    `UPDATE turnos SET estado = 'atendido', medico_id = $2, atendido_en = now()
     WHERE id = $1 AND estado = 'pendiente'`,
    [turnoId, medicoId]
  );
  return rowCount === 1;
}

// El médico cancela cualquier turno que siga pendiente
async function cancelarTurnoMedico(client, turnoId) {
  const { rowCount } = await client.query(
    "UPDATE turnos SET estado = 'cancelado' WHERE id = $1 AND estado = 'pendiente'",
    [turnoId]
  );
  return rowCount === 1;
}

module.exports = {
  ESPECIALIDADES, ESTADOS_AGENDA, ahoraLocal, validarFecha, validarTurno, crearTurno,
  listarTurnosPaciente, cancelarTurnoPaciente,
  listarAgenda, aceptarTurno, rechazarTurno, contarSolicitados, resumenPaciente, atenderTurno, cancelarTurnoMedico
};
