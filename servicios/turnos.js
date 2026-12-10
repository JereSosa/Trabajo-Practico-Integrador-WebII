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

// Valida los datos del formulario. Devuelve { error } o { fechaTurno, especialidad, motivo }
function validarTurno({ fecha_turno, especialidad, motivo_turno }, ahora = new Date()) {
  const motivo = typeof motivo_turno === 'string' ? motivo_turno.trim() : '';
  if (!motivo) return { error: 'El motivo del turno es obligatorio' };
  if (motivo.length > 500) return { error: 'El motivo del turno es demasiado largo' };

  if (!ESPECIALIDADES.includes(especialidad)) return { error: 'Especialidad inválida' };

  if (typeof fecha_turno !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(fecha_turno)) {
    return { error: 'Fecha y hora inválidas' };
  }
  const fechaTurno = new Date(`${fecha_turno}:00${OFFSET_ZONA}`);
  if (Number.isNaN(fechaTurno.getTime())) return { error: 'Fecha y hora inválidas' };
  if (fechaTurno <= ahora) return { error: 'La fecha del turno debe ser futura' };

  return { fechaTurno, especialidad, motivo };
}

// Siempre inserta un turno pendiente nuevo (un paciente puede tener varios)
async function crearTurno(client, { pacienteId, fechaTurno, especialidad, motivo }) {
  const { rows } = await client.query(
    `INSERT INTO turnos (paciente_id, motivo_turno, fecha, fecha_turno, especialidad)
     VALUES ($1, $2, NOW(), $3, $4)
     RETURNING id`,
    [pacienteId, motivo, fechaTurno, especialidad]
  );
  return rows[0].id;
}

// Turnos del paciente: pendientes primero (el más próximo arriba), después el historial
async function listarTurnosPaciente(client, pacienteId) {
  const { rows } = await client.query(
    `SELECT t.id, t.fecha_turno, t.especialidad, t.motivo_turno, t.estado, t.atendido_en,
            m.nombre AS medico, m.especialidad AS medico_especialidad
     FROM turnos t
     LEFT JOIN medicos m ON m.id = t.medico_id
     WHERE t.paciente_id = $1
     ORDER BY (t.estado = 'pendiente') DESC,
              CASE WHEN t.estado = 'pendiente' THEN t.fecha_turno END ASC,
              t.fecha_turno DESC, t.id DESC`,
    [pacienteId]
  );
  return rows;
}

// El paciente cancela un turno propio y pendiente. Devuelve true si se canceló
async function cancelarTurnoPaciente(client, { turnoId, pacienteId }) {
  const { rowCount } = await client.query(
    `UPDATE turnos SET estado = 'cancelado'
     WHERE id = $1 AND paciente_id = $2 AND estado = 'pendiente'`,
    [turnoId, pacienteId]
  );
  return rowCount === 1;
}

const ESTADOS_AGENDA = ['pendiente', 'atendido', 'cancelado', 'todos'];

// Agenda de los médicos: por defecto los pendientes, los de hoy en adelante primero y luego los vencidos
async function listarAgenda(client, estado = 'pendiente') {
  const filtro = ESTADOS_AGENDA.includes(estado) ? estado : 'pendiente';
  const { rows } = await client.query(
    `SELECT t.id, t.fecha_turno, t.especialidad, t.motivo_turno, t.estado, t.atendido_en,
            p.id AS paciente_id, p.nombre AS paciente, p.dni,
            m.nombre AS medico
     FROM turnos t
     JOIN pacientes p ON p.id = t.paciente_id
     LEFT JOIN medicos m ON m.id = t.medico_id
     WHERE $1 = 'todos' OR t.estado = $1
     ORDER BY (t.estado = 'pendiente') DESC,
              (t.fecha_turno >= date_trunc('day', now() AT TIME ZONE '${ZONA}') AT TIME ZONE '${ZONA}') DESC,
              CASE WHEN t.estado = 'pendiente' THEN t.fecha_turno END ASC,
              t.fecha_turno DESC, t.id DESC
     LIMIT 200`,
    [filtro]
  );
  return { filtro, turnos: rows };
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
  ESPECIALIDADES, ESTADOS_AGENDA, ahoraLocal, validarTurno, crearTurno,
  listarTurnosPaciente, cancelarTurnoPaciente,
  listarAgenda, atenderTurno, cancelarTurnoMedico
};
