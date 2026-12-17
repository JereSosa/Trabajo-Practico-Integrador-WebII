// Lógica de emergencias. Recibe un client dentro de una transacción abierta por el llamador.

const { bloquearCama, verificarCamaAsignable, ocupacionHabitacion, ocuparCama, liberarCama } = require('./camas');

// Registra una emergencia: paciente NN + internación + emergencia + cama ocupada.
// Devuelve null si no hay cama de emergencia disponible.
async function asignarEmergencia(client, { motivo, sexo, medicoId }) {
  // Cama libre e higienizada en Emergencias del mismo sexo (o sin sexo asignado).
  // FOR UPDATE SKIP LOCKED evita que dos pedidos simultáneos tomen la misma cama.
  const cama = await client.query(`
    SELECT camas.id, camas.habitacion_id
    FROM camas
    JOIN habitaciones ON habitaciones.id = camas.habitacion_id
    JOIN alas ON alas.id = habitaciones.ala_id
    WHERE alas.nombre ILIKE '%emergencia%'
      AND camas.estado = 'libre_higienizada'
      AND (camas.sexo IS NULL OR camas.sexo = $1)
    ORDER BY camas.id
    LIMIT 1
    FOR UPDATE OF camas SKIP LOCKED
  `, [sexo]);

  if (cama.rows.length === 0) return null;
  const { id: camaId, habitacion_id: habitacionId } = cama.rows[0];

  // El nombre NN lleva el id del paciente: se inserta y luego se completa
  const paciente = await client.query(
    "INSERT INTO pacientes (nombre, sexo, es_nn) VALUES ('NN', $1, true) RETURNING id",
    [sexo]
  );
  const pacienteId = paciente.rows[0].id;
  const nombre = 'NN-' + pacienteId;
  await client.query('UPDATE pacientes SET nombre = $1 WHERE id = $2', [nombre, pacienteId]);

  const internacion = await client.query(`
    INSERT INTO internaciones (paciente_id, habitacion_id, cama_id, motivo, origen, medico_ingreso_id)
    VALUES ($1, $2, $3, $4, 'emergencia', $5)
    RETURNING id
  `, [pacienteId, habitacionId, camaId, motivo, medicoId || null]);
  const internacionId = internacion.rows[0].id;

  const emergencia = await client.query(`
    INSERT INTO emergencias (paciente_id, internacion_id, cama_id, motivo, sexo, estado)
    VALUES ($1, $2, $3, $4, $5, 'activa')
    RETURNING id
  `, [pacienteId, internacionId, camaId, motivo, sexo]);

  await client.query(
    "UPDATE camas SET estado = 'ocupada', sexo = $1, paciente_id = $2 WHERE id = $3",
    [sexo, pacienteId, camaId]
  );

  return { camaId, pacienteId, nombre, internacionId, emergenciaId: emergencia.rows[0].id };
}

// Bloquea una internación activa de un paciente NN. Devuelve { error } o { nnId, sexo }
async function obtenerNN(client, internacionId) {
  const { rows } = await client.query(
    'SELECT i.estado, i.paciente_id, p.es_nn, p.sexo FROM internaciones i JOIN pacientes p ON p.id = i.paciente_id WHERE i.id = $1 FOR UPDATE OF i',
    [internacionId]
  );
  if (!rows[0]) return { error: 'La internación no existe.' };
  if (rows[0].estado !== 'activa') return { error: 'La internación está cerrada: solo se puede consultar.' };
  if (!rows[0].es_nn) return { error: 'El paciente de esta internación ya está identificado.' };
  return { nnId: rows[0].paciente_id, sexo: rows[0].sexo };
}

// Cama que ocupa el NN. El sexo real no puede chocar con la habitación (en emergencias se permite mezclar).
// Devuelve { error } o { camaId } (null si no ocupa ninguna)
async function camaDelNN(client, nnId, sexo) {
  const { rows } = await client.query('SELECT id FROM camas WHERE paciente_id = $1', [nnId]);
  if (!rows[0]) return { camaId: null };
  const cama = await bloquearCama(client, rows[0].id);
  const otras = await ocupacionHabitacion(client, cama.habitacion_id, cama.id);
  if (!cama.esEmergencia && sexo && otras.sexos.size && !otras.sexos.has(sexo)) {
    return { error: 'El sexo del paciente no es compatible con la habitación donde está internado.' };
  }
  return { camaId: cama.id };
}

// Identifica a un paciente NN de una internación activa con los datos reales (ver validarPaciente).
// DNI nuevo: se completa la fila NN. DNI de un paciente existente: se fusiona con él (ver fusionarNN).
// Devuelve { error } o { pacienteId, fusionado }
async function identificarPaciente(client, internacionId, datos) {
  const nn = await obtenerNN(client, internacionId);
  if (nn.error) return nn;
  const { nnId } = nn;

  const existente = await client.query('SELECT id, sexo FROM pacientes WHERE dni = $1 FOR UPDATE', [datos.dni]);
  if (existente.rowCount) return fusionarNN(client, internacionId, nnId, existente.rows[0], datos);

  const { error, camaId } = await camaDelNN(client, nnId, datos.sexo);
  if (error) return { error };
  await client.query(`
    UPDATE pacientes SET nombre = $1, dni = $2, sexo = $3, fecha_nacimiento = $4, telefono = $5, obra_social = $6,
      contacto_emergencia = $7, direccion = COALESCE($8, direccion), tipo_sangre = COALESCE($9, tipo_sangre), es_nn = false
    WHERE id = $10
  `, [datos.nombre, datos.dni, datos.sexo, datos.fecha_nacimiento, datos.telefono, datos.obra_social,
       datos.contacto_emergencia, datos.direccion, datos.tipo_sangre, nnId]);
  if (camaId) await client.query('UPDATE camas SET sexo = $1 WHERE id = $2', [datos.sexo, camaId]);
  return { pacienteId: nnId, fusionado: false };
}

// Vincula la internación de un NN con un paciente ya registrado, elegido de la lista (aunque no tenga DNI cargado).
// Devuelve { error } o { pacienteId, fusionado }
async function vincularPaciente(client, internacionId, pacienteId) {
  const nn = await obtenerNN(client, internacionId);
  if (nn.error) return nn;

  const { rows } = await client.query('SELECT id, sexo, es_nn FROM pacientes WHERE id = $1 FOR UPDATE', [pacienteId]);
  if (!rows[0]) return { error: 'El paciente elegido no existe.' };
  if (rows[0].es_nn) return { error: 'El paciente elegido tampoco está identificado.' };
  return fusionarNN(client, internacionId, nn.nnId, rows[0], { sexo: nn.sexo });
}

// Busca pacientes identificados para vincular un NN: por DNI (empieza con) o por nombre (contiene).
// Devuelve como mucho 10, para no listar a todo el hospital. Los internados se marcan (no se pueden elegir)
const MAX_VINCULABLES = 10;
async function pacientesVinculables(client, texto) {
  const buscado = typeof texto === 'string' ? texto.trim().replace(/\./g, '') : '';
  if (buscado.length < 3) return [];
  const { rows } = await client.query(`
    SELECT p.id, p.nombre, p.dni, p.sexo,
           (EXISTS (SELECT 1 FROM internaciones i WHERE i.paciente_id = p.id AND i.estado = 'activa')
            OR EXISTS (SELECT 1 FROM camas c WHERE c.paciente_id = p.id)) AS internado
    FROM pacientes p
    WHERE NOT p.es_nn
      AND (p.dni LIKE $1 || '%' OR p.nombre ILIKE '%' || $1 || '%')
    ORDER BY p.nombre, p.id
    LIMIT $2
  `, [buscado.replace(/[\\%_]/g, '\\$&'), MAX_VINCULABLES]);
  return rows;
}

// Fusiona un NN con un paciente existente: la cama, la internación, las emergencias y los antecedentes pasan al
// existente, que conserva sus datos y completa los vacíos, y se borra la fila NN. Valida todo antes de escribir.
async function fusionarNN(client, internacionId, nnId, destino, datos) {
  const destinoId = destino.id;
  const sexo = destino.sexo || datos.sexo;

  const activa = await client.query("SELECT 1 FROM internaciones WHERE paciente_id = $1 AND estado = 'activa'", [destinoId]);
  if (activa.rowCount) return { error: 'Ese paciente ya tiene una internación activa: no se puede vincular.' };
  const ocupada = await client.query('SELECT 1 FROM camas WHERE paciente_id = $1', [destinoId]);
  if (ocupada.rowCount) return { error: 'Ese paciente ocupa otra cama: no se puede vincular.' };
  const { error, camaId } = await camaDelNN(client, nnId, sexo);
  if (error) return { error };

  if (camaId) await client.query('UPDATE camas SET paciente_id = $1, sexo = $2 WHERE id = $3', [destinoId, sexo, camaId]);
  await client.query('UPDATE internaciones SET paciente_id = $1 WHERE id = $2', [destinoId, internacionId]);
  await client.query('UPDATE emergencias SET paciente_id = $1 WHERE paciente_id = $2', [destinoId, nnId]);
  await client.query(
    'UPDATE antecedentes SET paciente_id = $1 WHERE paciente_id = $2 AND NOT EXISTS (SELECT 1 FROM antecedentes WHERE paciente_id = $1)',
    [destinoId, nnId]
  );
  await client.query(`
    UPDATE pacientes SET fecha_nacimiento = COALESCE(fecha_nacimiento, $2), telefono = COALESCE(telefono, $3),
      obra_social = COALESCE(obra_social, $4), contacto_emergencia = COALESCE(contacto_emergencia, $5),
      direccion = COALESCE(direccion, $6), tipo_sangre = COALESCE(tipo_sangre, $7), sexo = COALESCE(sexo, $8)
    WHERE id = $1
  `, [destinoId, datos.fecha_nacimiento, datos.telefono, datos.obra_social, datos.contacto_emergencia,
       datos.direccion, datos.tipo_sangre, sexo]);
  // Los turnos, derivaciones y antecedentes que queden en la fila NN se eliminan en cascada
  await client.query('DELETE FROM pacientes WHERE id = $1', [nnId]);
  return { pacienteId: destinoId, fusionado: true };
}

// Traslada al paciente de una cama de emergencias a una cama libre de sala: ocupa la nueva, deja la anterior
// en higienización, actualiza la internación y cierra la emergencia. Devuelve { error } o { camaId }
async function trasladarASala(client, internacionId, camaDestinoId) {
  const internacion = await client.query(
    'SELECT id, estado, paciente_id FROM internaciones WHERE id = $1 FOR UPDATE',
    [internacionId]
  );
  if (!internacion.rowCount) return { error: 'La internación no existe.' };
  if (internacion.rows[0].estado !== 'activa') return { error: 'La internación está cerrada: no se puede trasladar.' };
  const pacienteId = internacion.rows[0].paciente_id;

  const actual = await client.query('SELECT id FROM camas WHERE paciente_id = $1', [pacienteId]);
  if (!actual.rowCount) return { error: 'El paciente no ocupa ninguna cama.' };
  const origenId = actual.rows[0].id;
  if (origenId === camaDestinoId) return { error: 'El paciente ya está en esa cama.' };

  // Ambas camas se bloquean en orden de id para no cruzarse con otro traslado
  const camas = {};
  for (const id of [origenId, camaDestinoId].sort((a, b) => a - b)) camas[id] = await bloquearCama(client, id);
  const origen = camas[origenId];
  if (!camas[camaDestinoId]) return { error: 'La cama elegida no existe.' };
  if (!origen.esEmergencia) return { error: 'Solo se traslada a sala a pacientes que están en una cama de emergencias.' };
  if (camas[camaDestinoId].esEmergencia) return { error: 'Elija una cama de sala fuera de emergencias.' };

  const verificacion = await verificarCamaAsignable(client, camaDestinoId, pacienteId, { exceptoCama: origenId });
  if (verificacion.error) return { error: verificacion.error === 'sexo_mixto'
    ? 'No se puede trasladar: la habitación ya aloja a un paciente de sexo diferente.'
    : verificacion.error === 'cama_ocupada' ? 'La cama elegida está ocupada.' : verificacion.error };

  await liberarCama(client, origenId, origen.habitacion_id, 'higienizando');
  await ocuparCama(client, camaDestinoId, pacienteId, verificacion.sexo);
  await client.query('UPDATE internaciones SET cama_id = $1, habitacion_id = $2 WHERE id = $3',
    [camaDestinoId, verificacion.habitacionId, internacionId]);
  await client.query(
    "UPDATE emergencias SET estado = 'cerrada', cerrada_en = now() WHERE internacion_id = $1 AND estado = 'activa'",
    [internacionId]
  );
  return { camaId: camaDestinoId };
}

// Últimas emergencias registradas
async function listarRecientes(client) {
  const { rows } = await client.query(`
    SELECT e.sexo, e.motivo, e.cama_id, e.estado, p.nombre AS paciente
    FROM emergencias e
    JOIN pacientes p ON p.id = e.paciente_id
    ORDER BY e.id DESC
    LIMIT 10;
  `);
  return rows;
}

module.exports = { asignarEmergencia, listarRecientes, identificarPaciente, vincularPaciente, pacientesVinculables, trasladarASala };
