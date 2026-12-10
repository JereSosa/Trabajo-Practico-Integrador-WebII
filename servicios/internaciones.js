// Lógica de la ficha de internación: datos del ingreso y antecedentes del paciente.
// Las funciones reciben un `client` (o el pool) para poder usarse dentro de una transacción.

const MAX_TEXTO = 2000;

const CAMPOS_ANTECEDENTES = [
  'enfermedades_previas', 'cirugias', 'alergias', 'medicacion_habitual', 'antecedentes_familiares'
];

const texto = (v) => (typeof v === 'string' ? v.trim() : '');

// Ficha completa: paciente (con contacto de emergencia), internación, ubicación, quién internó,
// derivación y antecedentes. Devuelve null si la internación no existe.
async function obtenerFicha(client, internacionId) {
  const { rows } = await client.query(`
    SELECT i.id, i.paciente_id, i.estado, i.origen, i.motivo, i.fecha_ingreso, i.fecha_egreso, i.cama_id,
           p.nombre AS paciente_nombre, p.dni, p.sexo, p.fecha_nacimiento, p.tipo_sangre, p.obra_social,
           p.telefono, p.direccion, p.contacto_emergencia, p.es_nn,
           h.nombre AS habitacion, a.nombre AS ala,
           mi.nombre AS medico_ingreso,
           i.derivacion_id, d.motivo_derivacion, md.nombre AS medico_derivante,
           md.especialidad AS medico_derivante_especialidad,
           hc.id AS historial_id
    FROM internaciones i
    JOIN pacientes p ON p.id = i.paciente_id
    JOIN habitaciones h ON h.id = i.habitacion_id
    JOIN alas a ON a.id = h.ala_id
    LEFT JOIN medicos mi ON mi.id = i.medico_ingreso_id
    LEFT JOIN derivaciones d ON d.id = i.derivacion_id
    LEFT JOIN medicos md ON md.id = d.medico_id
    LEFT JOIN historial_clinico hc ON hc.internacion_id = i.id
    WHERE i.id = $1
  `, [internacionId]);
  if (!rows[0]) return null;

  const ant = await client.query(`
    SELECT an.*, m.nombre AS actualizado_por_nombre
    FROM antecedentes an
    LEFT JOIN medicos m ON m.id = an.actualizado_por
    WHERE an.paciente_id = $1
  `, [rows[0].paciente_id]);

  return { ...rows[0], antecedentes: ant.rows[0] || null };
}

// Solo una internación activa admite registros nuevos. La fila queda bloqueada hasta el final
// de la transacción para que un alta simultánea no se cruce con el registro.
async function internacionActiva(client, internacionId) {
  const { rows } = await client.query(
    'SELECT id, paciente_id, estado FROM internaciones WHERE id = $1 FOR SHARE',
    [internacionId]
  );
  if (!rows[0]) return { error: 'La internación no existe.' };
  if (rows[0].estado !== 'activa') return { error: 'La internación está cerrada: solo se puede consultar.' };
  return { internacion: rows[0] };
}

// Valida los antecedentes (todos opcionales). Devuelve { error } o el objeto con los cinco campos
function validarAntecedentes(body) {
  const datos = {};
  for (const campo of CAMPOS_ANTECEDENTES) {
    const valor = texto(body[campo]);
    if (valor.length > MAX_TEXTO) return { error: `El campo ${campo.replace(/_/g, ' ')} es demasiado largo (máximo ${MAX_TEXTO} caracteres).` };
    datos[campo] = valor || null;
  }
  return datos;
}

// Crea o actualiza los antecedentes del paciente de la internación (una fila por paciente)
async function guardarAntecedentes(client, internacionId, medicoId, datos) {
  const { internacion, error } = await internacionActiva(client, internacionId);
  if (error) return { error };

  await client.query(`
    INSERT INTO antecedentes (paciente_id, enfermedades_previas, cirugias, alergias, medicacion_habitual,
                              antecedentes_familiares, actualizado_por, actualizado_en)
    VALUES ($1, $2, $3, $4, $5, $6, $7, now())
    ON CONFLICT (paciente_id) DO UPDATE SET
      enfermedades_previas = EXCLUDED.enfermedades_previas,
      cirugias = EXCLUDED.cirugias,
      alergias = EXCLUDED.alergias,
      medicacion_habitual = EXCLUDED.medicacion_habitual,
      antecedentes_familiares = EXCLUDED.antecedentes_familiares,
      actualizado_por = EXCLUDED.actualizado_por,
      actualizado_en = now()
  `, [
    internacion.paciente_id, datos.enfermedades_previas, datos.cirugias, datos.alergias,
    datos.medicacion_habitual, datos.antecedentes_familiares, medicoId
  ]);
  return { ok: true };
}

module.exports = {
  MAX_TEXTO, texto, obtenerFicha, internacionActiva, validarAntecedentes, guardarAntecedentes
};
