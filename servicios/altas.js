// Lógica del alta de internación. Recibe un client dentro de una transacción abierta por el llamador.

const TIPOS_ALTA = ['medica', 'voluntaria', 'derivacion_externa', 'fallecimiento'];

// Da de alta al paciente de una cama. Devuelve { error } si no corresponde, o los ids creados.
async function darDeAlta(client, { camaId, medicoId, tipoAlta, diagnostico, indicaciones, receta, seguimiento }) {
  const texto = (v) => (v || '').trim() || null;
  const diagnosticoFinal = texto(diagnostico);

  if (!TIPOS_ALTA.includes(tipoAlta)) return { error: 'Seleccione un tipo de alta válido.' };
  if (!diagnosticoFinal) return { error: 'El diagnóstico final es obligatorio.' };

  // La cama queda bloqueada hasta el final de la transacción
  const cama = await client.query(
    'SELECT id, habitacion_id, paciente_id, estado FROM camas WHERE id = $1 FOR UPDATE',
    [camaId]
  );
  if (!cama.rowCount) return { error: 'La cama no existe.' };
  const { habitacion_id: habitacionId, paciente_id: pacienteId, estado } = cama.rows[0];
  if (estado !== 'ocupada' || !pacienteId) return { error: 'La cama no tiene un paciente internado.' };

  let internacion = await client.query(
    "SELECT id FROM internaciones WHERE paciente_id = $1 AND estado = 'activa' FOR UPDATE",
    [pacienteId]
  );
  // Cama asignada antes de que se registraran las internaciones: se crea la estadía para poder cerrarla
  if (!internacion.rowCount) {
    internacion = await client.query(`
      INSERT INTO internaciones (paciente_id, habitacion_id, cama_id, motivo, origen)
      VALUES ($1, $2, $3, COALESCE(
        (SELECT motivo_derivacion FROM derivaciones WHERE paciente_id = $1 ORDER BY creado_en DESC, id DESC LIMIT 1),
        'Sin especificar'), 'admision')
      RETURNING id
    `, [pacienteId, habitacionId, camaId]);
  }
  const internacionId = internacion.rows[0].id;

  const historial = await client.query(`
    INSERT INTO historial_clinico
      (internacion_id, medico_alta_id, tipo_alta, diagnostico_final, indicaciones, receta, seguimiento)
    VALUES ($1, $2, $3, $4, $5, $6, $7)
    RETURNING id
  `, [internacionId, medicoId, tipoAlta, diagnosticoFinal, texto(indicaciones), texto(receta), texto(seguimiento)]);

  await client.query(
    "UPDATE internaciones SET estado = 'alta', fecha_egreso = now() WHERE id = $1",
    [internacionId]
  );
  await client.query(
    "UPDATE emergencias SET estado = 'cerrada', cerrada_en = now() WHERE internacion_id = $1 AND estado = 'activa'",
    [internacionId]
  );

  // La cama pasa a higienización; conserva el sexo solo si otra cama de la habitación sigue ocupada
  await client.query(`
    UPDATE camas SET estado = 'higienizando', paciente_id = NULL,
      sexo = CASE WHEN EXISTS (
        SELECT 1 FROM camas WHERE habitacion_id = $2 AND id <> $1 AND (paciente_id IS NOT NULL OR estado = 'ocupada')
      ) THEN sexo ELSE NULL END
    WHERE id = $1
  `, [camaId, habitacionId]);

  return { historialId: historial.rows[0].id, internacionId, pacienteId };
}

module.exports = { darDeAlta, TIPOS_ALTA };
