// Alta y baja de habitaciones y baja de camas. Las funciones que borran reciben un client dentro de una
// transacción abierta por el llamador. Devuelven { error } con el motivo del rechazo o { ok }.

const MAX_NOMBRE = 50;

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

module.exports = { crearHabitacion, eliminarHabitacion, eliminarCama };
