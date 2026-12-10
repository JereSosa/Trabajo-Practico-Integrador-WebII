// Lógica de emergencias. Recibe un client dentro de una transacción abierta por el llamador.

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
    WHERE alas.nombre ILIKE 'Emergencias'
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

module.exports = { asignarEmergencia };
