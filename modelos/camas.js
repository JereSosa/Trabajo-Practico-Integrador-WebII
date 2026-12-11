// Reglas de asignación de camas. Las funciones reciben un client dentro de una transacción
// abierta por el llamador: la cama queda bloqueada hasta que esa transacción termine.

const esAlaEmergencia = (nombreAla) => String(nombreAla || '').toLowerCase().includes('emergencia');

// Bloquea la cama y devuelve su habitación, ala y ocupante (o null si no existe)
async function bloquearCama(client, camaId) {
  const { rows } = await client.query(`
    SELECT c.id, c.habitacion_id, c.paciente_id, c.estado, c.sexo, a.nombre AS ala
    FROM camas c
    JOIN habitaciones h ON h.id = c.habitacion_id
    JOIN alas a ON a.id = h.ala_id
    WHERE c.id = $1
    FOR UPDATE OF c
  `, [camaId]);
  if (!rows[0]) return null;
  return { ...rows[0], esEmergencia: esAlaEmergencia(rows[0].ala) };
}

// Otras camas de la habitación: sexo asignado y si hay alguien ocupándolas
async function ocupacionHabitacion(client, habitacionId, camaId) {
  const { rows } = await client.query(
    'SELECT sexo, estado, paciente_id FROM camas WHERE habitacion_id = $1 AND id <> $2',
    [habitacionId, camaId]
  );
  return {
    sexos: new Set(rows.map(c => c.sexo).filter(s => s)),
    hayOcupados: rows.some(c => c.paciente_id || c.estado === 'ocupada')
  };
}

// Verifica que un paciente (o un sexo, si todavía no existe) pueda ocupar la cama.
// Con exigirLibre la cama debe estar libre e higienizada; sin él se admite la cama que el paciente ya ocupa.
// exceptoCama: cama que el paciente deja (traslado) y no cuenta como "ya internado".
// Devuelve { error } con el código o mensaje del rechazo, o { cama, sexo, habitacionId, ... } si corresponde.
async function verificarCamaAsignable(client, camaId, pacienteId, { exigirLibre = true, sexo = null, exceptoCama = null } = {}) {
  const cama = await bloquearCama(client, camaId);
  if (!cama) return { error: 'cama_inexistente' };

  if (pacienteId) {
    if (cama.paciente_id && cama.paciente_id !== pacienteId) return { error: 'cama_ocupada' };
    const otra = await client.query(
      'SELECT 1 FROM camas WHERE paciente_id = $1 AND id <> $2 AND id IS DISTINCT FROM $3',
      [pacienteId, camaId, exceptoCama]
    );
    if (otra.rowCount) return { error: 'paciente_ya_internado' };
  } else if (cama.paciente_id) {
    return { error: 'cama_ocupada' };
  }
  if (exigirLibre && (cama.paciente_id || cama.estado !== 'libre_higienizada')) {
    return { error: 'La cama no está libre e higienizada.' };
  }

  // Con paciente asignado cuenta su sexo real, salvo que se indique el que se va a registrar
  let sexoFinal = sexo;
  if (pacienteId) {
    const p = await client.query('SELECT sexo FROM pacientes WHERE id = $1', [pacienteId]);
    if (!p.rowCount) return { error: 'paciente_inexistente' };
    sexoFinal = sexo || p.rows[0].sexo;
  }

  // En habitaciones comunes no se mezclan sexos; en emergencias sí se permite
  const otras = await ocupacionHabitacion(client, cama.habitacion_id, camaId);
  if (!cama.esEmergencia && sexoFinal && otras.sexos.size && !otras.sexos.has(sexoFinal)) {
    return { error: 'sexo_mixto' };
  }
  return { cama, sexo: sexoFinal, habitacionId: cama.habitacion_id, hayOtrosOcupados: otras.hayOcupados };
}

// Deja la cama ocupada por el paciente con su sexo
async function ocuparCama(client, camaId, pacienteId, sexo) {
  await client.query(
    "UPDATE camas SET estado = 'ocupada', sexo = $1, paciente_id = $2 WHERE id = $3",
    [sexo || null, pacienteId, camaId]
  );
}

// Libera la cama ('libre_higienizada' o 'higienizando'); conserva el sexo solo si otra cama de la habitación sigue ocupada
async function liberarCama(client, camaId, habitacionId, estado = 'higienizando') {
  await client.query(`
    UPDATE camas SET estado = $3, paciente_id = NULL,
      sexo = CASE WHEN EXISTS (
        SELECT 1 FROM camas WHERE habitacion_id = $2 AND id <> $1 AND (paciente_id IS NOT NULL OR estado = 'ocupada')
      ) THEN sexo ELSE NULL END
    WHERE id = $1
  `, [camaId, habitacionId, estado]);
}

// Camas libres e higienizadas fuera de emergencias donde puede ir un paciente de ese sexo
// (sexo null: no se filtra por habitación). Cada fila incluye el sexo ya asignado a la habitación.
async function camasAsignables(client, sexo = null) {
  const { rows } = await client.query(`
    SELECT c.id, c.habitacion_id, h.nombre AS habitacion, a.nombre AS ala,
           (SELECT o.sexo FROM camas o
             WHERE o.habitacion_id = c.habitacion_id AND o.id <> c.id AND o.sexo IS NOT NULL LIMIT 1) AS sexo_habitacion
    FROM camas c
    JOIN habitaciones h ON h.id = c.habitacion_id
    JOIN alas a ON a.id = h.ala_id
    WHERE c.estado = 'libre_higienizada' AND c.paciente_id IS NULL
      AND a.nombre NOT ILIKE '%emergencia%'
      AND ($1::char(1) IS NULL OR NOT EXISTS (
        SELECT 1 FROM camas o
        WHERE o.habitacion_id = c.habitacion_id AND o.id <> c.id AND o.sexo IS NOT NULL AND o.sexo <> $1::char(1)
      ))
    ORDER BY a.nombre, h.nombre, c.id
  `, [sexo]);
  return rows;
}

// Máximo de camas por habitación
const MAX_CAMAS_SALA = 2;
const MAX_CAMAS_EMERGENCIA = 6;

// Agrega una cama libre a la habitación. Devuelve { error } si la habitación ya está completa
async function crear(client, habitacionId) {
  const { rows } = await client.query(`
    SELECT a.nombre AS ala, c.sexo
    FROM habitaciones h
    JOIN alas a ON a.id = h.ala_id
    LEFT JOIN camas c ON c.habitacion_id = h.id
    WHERE h.id = $1
  `, [habitacionId]);

  const esEmergencia = esAlaEmergencia(rows[0] && rows[0].ala);
  const sexos = new Set(rows.map(r => r.sexo).filter(s => s));

  if (!esEmergencia && sexos.size > 1) {
    return { error: 'No se pueden mezclar sexos en una habitación no emergente.' };
  }
  if (!esEmergencia && rows.length >= MAX_CAMAS_SALA) {
    return { error: 'No se pueden agregar más de 2 camas en esta habitación.' };
  }
  if (esEmergencia && rows.length >= MAX_CAMAS_EMERGENCIA) {
    return { error: 'Máximo 6 camas en sala de emergencia.' };
  }

  await client.query("INSERT INTO camas (habitacion_id, estado) VALUES ($1, 'libre_higienizada')", [habitacionId]);
  return { ok: true };
}

// Elimina una cama, salvo que esté ocupada (la internación quedaría sin ubicación)
async function eliminar(client, camaId) {
  const { rows } = await client.query('SELECT estado, paciente_id FROM camas WHERE id = $1 FOR UPDATE', [camaId]);
  if (!rows[0]) return { error: 'cama_inexistente' };
  if (rows[0].paciente_id || rows[0].estado === 'ocupada') {
    return { error: 'No se puede eliminar: la cama está ocupada.' };
  }

  await client.query('DELETE FROM camas WHERE id = $1', [camaId]);
  return { ok: true };
}

module.exports = {
  crear, eliminar,
  esAlaEmergencia, bloquearCama, ocupacionHabitacion, verificarCamaAsignable, ocuparCama, liberarCama, camasAsignables
};
