// Horarios de atención de turnos. El hospital atiende de corrido de 08:00 a 21:00, de lunes a viernes,
// en dos franjas: cada médico trabaja a la mañana o a la tarde. Los turnos duran 30 minutos.
// Las funciones que tocan la base reciben un `client` (o el pool).

const { puedeAtender } = require('./turnos');

const ZONA = 'America/Argentina/Buenos_Aires';
const OFFSET_ZONA = '-03:00'; // Argentina no usa horario de verano
const DURACION_MINUTOS = 30;
const ESTADOS_VIGENTES = ['solicitado', 'reservado', 'pendiente'];

const FRANJAS = {
  manana: { nombre: 'Mañana', desde: '08:00', hasta: '14:30' },
  tarde: { nombre: 'Tarde', desde: '14:30', hasta: '21:00' }
};

const aMinutos = (hora) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
const aHora = (minutos) => `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;

// Horas de inicio de los turnos de una franja: 08:00, 08:30 ... 14:00 (el último termina 14:30)
function horasDeFranja(franja) {
  const f = FRANJAS[franja];
  if (!f) return [];
  const horas = [];
  for (let m = aMinutos(f.desde); m + DURACION_MINUTOS <= aMinutos(f.hasta); m += DURACION_MINUTOS) horas.push(aHora(m));
  return horas;
}

const describirFranja = (franja) => (FRANJAS[franja] ? `${FRANJAS[franja].nombre} (${FRANJAS[franja].desde} a ${FRANJAS[franja].hasta})` : 'Sin horario');

// Fecha y hora actual de Argentina como { fecha: 'AAAA-MM-DD', hora: 'HH:MM' }
function ahoraArgentina(ahora = new Date()) {
  const [fecha, hora] = ahora.toLocaleString('sv-SE', { timeZone: ZONA }).split(' ');
  return { fecha, hora: hora.slice(0, 5) };
}

// Lunes a viernes. La fecha se interpreta como día calendario (sin zona horaria)
function esDiaHabil(fecha) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const d = new Date(fecha + 'T12:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== fecha) return false;
  const dia = d.getUTCDay();
  return dia >= 1 && dia <= 5;
}

// Médicos que atienden turnos de una especialidad (un turno de Clínica médica u Otra lo puede atender cualquiera)
async function medicosParaEspecialidad(client, especialidad) {
  const { rows } = await client.query(
    "SELECT id, nombre, especialidad, franja FROM medicos WHERE rol = 'medico' AND franja IS NOT NULL ORDER BY franja, nombre"
  );
  return rows
    .filter(m => puedeAtender(m.especialidad, especialidad))
    .map(m => ({ ...m, horario: describirFranja(m.franja) }));
}

// Horas ya tomadas de un médico en un día (turnos vigentes), sin contar el turno `excepto`
async function horasTomadas(client, medicoId, fecha, excepto = null) {
  const { rows } = await client.query(`
    SELECT to_char(fecha_turno AT TIME ZONE '${ZONA}', 'HH24:MI') AS hora
    FROM turnos
    WHERE medico_id = $1 AND estado = ANY($2)
      AND (fecha_turno AT TIME ZONE '${ZONA}')::date = $3::date
      AND ($4::int IS NULL OR id <> $4)
  `, [medicoId, ESTADOS_VIGENTES, fecha, excepto]);
  return new Set(rows.map(r => r.hora));
}

// Horarios libres de un médico en un día: los de su franja, sin los tomados ni los que ya pasaron
async function horariosLibres(client, medicoId, fecha, ahora = new Date()) {
  if (!esDiaHabil(fecha)) return { error: 'Los turnos se dan de lunes a viernes.', horas: [] };
  const { rows } = await client.query("SELECT franja FROM medicos WHERE id = $1 AND rol = 'medico'", [medicoId]);
  if (!rows[0] || !rows[0].franja) return { error: 'Ese médico no tiene horario de turnos.', horas: [] };

  const hoy = ahoraArgentina(ahora);
  if (fecha < hoy.fecha) return { error: 'La fecha ya pasó.', horas: [] };
  const tomadas = await horasTomadas(client, medicoId, fecha);
  const horas = horasDeFranja(rows[0].franja)
    .filter(h => !tomadas.has(h) && (fecha > hoy.fecha || h > hoy.hora));
  return { horas, franja: describirFranja(rows[0].franja) };
}

// Valida que el médico pueda atender esa especialidad y que el horario sea suyo y esté libre.
// fechaTurno: 'AAAA-MM-DDTHH:MM' (hora de Argentina). Devuelve { error, campo } o { fechaTurno: Date }
async function validarHorario(client, { medicoId, especialidad, fechaTurno, excepto = null }, ahora = new Date()) {
  if (!Number.isInteger(medicoId) || medicoId <= 0) return { error: 'Elegí el médico que te va a atender.', campo: 'medico_id' };
  const { rows } = await client.query("SELECT especialidad, franja FROM medicos WHERE id = $1 AND rol = 'medico'", [medicoId]);
  const medico = rows[0];
  if (!medico) return { error: 'Elegí un médico de la lista.', campo: 'medico_id' };
  if (!medico.franja) return { error: 'Ese médico no tiene horario de turnos.', campo: 'medico_id' };
  if (!puedeAtender(medico.especialidad, especialidad)) return { error: `Ese médico no atiende ${especialidad}.`, campo: 'medico_id' };

  if (typeof fechaTurno !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(fechaTurno)) {
    return { error: 'Elegí el día y uno de los horarios libres.', campo: 'fecha_turno' };
  }
  const [fecha, hora] = fechaTurno.split('T');
  if (!esDiaHabil(fecha)) return { error: 'Los turnos se dan de lunes a viernes.', campo: 'fecha_turno' };
  if (!horasDeFranja(medico.franja).includes(hora)) {
    return { error: `Ese médico atiende ${describirFranja(medico.franja)}, en turnos de ${DURACION_MINUTOS} minutos.`, campo: 'fecha_turno' };
  }
  const momento = new Date(`${fechaTurno}:00${OFFSET_ZONA}`);
  if (momento <= ahora) return { error: 'Ese horario ya pasó: elegí otro.', campo: 'fecha_turno' };
  if ((await horasTomadas(client, medicoId, fecha, excepto)).has(hora)) {
    return { error: 'Ese horario ya está tomado: elegí otro.', campo: 'fecha_turno' };
  }
  return { fechaTurno: momento };
}

module.exports = {
  FRANJAS, DURACION_MINUTOS, horasDeFranja, describirFranja, esDiaHabil,
  medicosParaEspecialidad, horariosLibres, validarHorario
};
