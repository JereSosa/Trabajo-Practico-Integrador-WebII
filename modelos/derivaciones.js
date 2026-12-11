// Derivaciones médicas: cada paciente tiene una, que se reemplaza al volver a derivarlo.

async function guardar(client, { pacienteId, medicoId, motivo, especialidad }) {
  const actualizada = await client.query(`
    UPDATE derivaciones
    SET medico_id = $1, motivo_derivacion = $2, especialidad_derivacion = $3, creado_en = NOW()
    WHERE paciente_id = $4
  `, [medicoId, motivo, especialidad, pacienteId]);

  if (!actualizada.rowCount) {
    await client.query(`
      INSERT INTO derivaciones (paciente_id, medico_id, motivo_derivacion, especialidad_derivacion, creado_en)
      VALUES ($1, $2, $3, $4, NOW())
    `, [pacienteId, medicoId, motivo, especialidad]);
  }

  // El último turno pendiente pasa a tener el motivo derivado
  await client.query(`
    UPDATE turnos SET motivo_turno = $1, fecha = NOW()
    WHERE id = (
      SELECT id FROM turnos WHERE paciente_id = $2 AND estado = 'pendiente'
      ORDER BY fecha DESC, id DESC LIMIT 1
    )
  `, [motivo, pacienteId]);
}

module.exports = { guardar };
