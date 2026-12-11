// Listado, alta y baja de habitaciones y baja de camas. Las funciones que borran reciben un client dentro de una
// transacción abierta por el llamador. Devuelven { error } con el motivo del rechazo o { ok }.

const { calcularEdad } = require('../utilidades/formato');

const MAX_NOMBRE = 50;

// Ocupante de una cama con los datos que muestra la vista, o null si está vacía
function armarOcupante(r) {
  if (!r.paciente_id) return null;
  return {
    id: r.paciente_id,
    nombre: r.paciente_nombre,
    dni: r.dni,
    tipo_sangre: r.tipo_sangre,
    sexo: r.paciente_sexo,
    es_nn: r.es_nn,
    internacion_id: r.internacion_id,
    edad: r.fecha_nacimiento ? calcularEdad(r.fecha_nacimiento) : '-',
    motivo: r.motivo_internacion || r.motivo_derivacion || r.motivo_turno || 'Emergencia'
  };
}

// Alas con sus habitaciones y camas. La consulta trae una fila por cama: acá se agrupan.
// Devuelve { alas, camas }, donde camas es la lista completa sin agrupar
async function listarPorAla(client) {
  const { rows } = await client.query(`
    SELECT a.id AS ala_id, a.nombre AS ala,
           h.id AS hab_id, h.nombre AS habitacion,
           c.id AS cama_id, c.estado, c.sexo,
           p.id AS paciente_id, p.nombre AS paciente_nombre, p.dni, p.tipo_sangre, p.sexo AS paciente_sexo,
           p.fecha_nacimiento, p.es_nn, d.motivo_derivacion, t.motivo_turno,
           (SELECT motivo FROM internaciones WHERE paciente_id = p.id AND estado = 'activa' LIMIT 1) AS motivo_internacion,
           (SELECT id FROM internaciones WHERE paciente_id = p.id AND estado = 'activa' LIMIT 1) AS internacion_id
    FROM alas a
    LEFT JOIN habitaciones h ON h.ala_id = a.id
    LEFT JOIN camas c ON c.habitacion_id = h.id
    LEFT JOIN pacientes p ON p.id = c.paciente_id
    LEFT JOIN derivaciones d ON d.paciente_id = p.id
    LEFT JOIN LATERAL (
      SELECT motivo_turno FROM turnos WHERE paciente_id = p.id ORDER BY fecha DESC, id DESC LIMIT 1
    ) t ON true
    ORDER BY a.id, h.id, c.id
  `);

  const alas = {};
  const camas = [];
  // Una cama puede venir repetida (por los JOIN): se agrega una sola vez
  const agregar = (lista, cama) => { if (!lista.some(c => c.id === cama.id)) lista.push(cama); };

  for (const r of rows) {
    if (!alas[r.ala_id]) alas[r.ala_id] = { id: r.ala_id, nombre: r.ala, habitaciones: {} };
    if (!r.hab_id) continue;

    const { habitaciones } = alas[r.ala_id];
    if (!habitaciones[r.hab_id]) habitaciones[r.hab_id] = { id: r.hab_id, nombre: r.habitacion, camas: [] };

    const cama = { id: r.cama_id, estado: r.estado, sexo: r.sexo, paciente: armarOcupante(r) };
    agregar(camas, cama);
    agregar(habitaciones[r.hab_id].camas, cama);
  }

  return {
    alas: Object.values(alas).map(a => ({ ...a, habitaciones: Object.values(a.habitaciones) })),
    camas
  };
}

async function crearHabitacion(client, alaId, nombre) {
  const id = Number(alaId);
  const texto = typeof nombre === 'string' ? nombre.trim() : '';

  if (!texto) return { error: 'El nombre de la habitación es obligatorio.' };
  if (texto.length > MAX_NOMBRE) return { error: `El nombre admite hasta ${MAX_NOMBRE} caracteres.` };
  if (!Number.isInteger(id)) return { error: 'El ala no existe.' };

  const ala = await client.query('SELECT 1 FROM alas WHERE id = $1', [id]);
  if (!ala.rowCount) return { error: 'El ala no existe.' };

  const repetida = await client.query(
    'SELECT 1 FROM habitaciones WHERE ala_id = $1 AND lower(nombre) = lower($2)',
    [id, texto]
  );
  if (repetida.rowCount) return { error: 'Ya hay una habitación con ese nombre en el ala.' };

  await client.query('INSERT INTO habitaciones (ala_id, nombre) VALUES ($1, $2)', [id, texto]);
  return { ok: true };
}

// Elimina la habitación con sus camas. Se conserva si hay pacientes o si figura en alguna internación.
async function eliminarHabitacion(client, habitacionId) {
  const habitacion = await client.query('SELECT 1 FROM habitaciones WHERE id = $1 FOR UPDATE', [habitacionId]);
  if (!habitacion.rowCount) return { error: 'La habitación no existe.' };

  const camas = await client.query(
    'SELECT estado, paciente_id FROM camas WHERE habitacion_id = $1 FOR UPDATE',
    [habitacionId]
  );
  if (camas.rows.some(c => c.paciente_id || c.estado === 'ocupada')) {
    return { error: 'No se puede eliminar: hay pacientes internados en la habitación.' };
  }

  const internaciones = await client.query('SELECT 1 FROM internaciones WHERE habitacion_id = $1 LIMIT 1', [habitacionId]);
  if (internaciones.rowCount) {
    return { error: 'No se puede eliminar: la habitación figura en el historial de internaciones.' };
  }

  // Las camas se eliminan en cascada
  await client.query('DELETE FROM habitaciones WHERE id = $1', [habitacionId]);
  return { ok: true };
}

// Elimina una cama, salvo que esté ocupada (la internación quedaría sin ubicación)
async function eliminarCama(client, camaId) {
  const { rows } = await client.query('SELECT estado, paciente_id FROM camas WHERE id = $1 FOR UPDATE', [camaId]);
  if (!rows[0]) return { error: 'cama_inexistente' };
  if (rows[0].paciente_id || rows[0].estado === 'ocupada') {
    return { error: 'No se puede eliminar: la cama está ocupada.' };
  }

  await client.query('DELETE FROM camas WHERE id = $1', [camaId]);
  return { ok: true };
}

module.exports = { listarPorAla, crearHabitacion, eliminarHabitacion, eliminarCama };
