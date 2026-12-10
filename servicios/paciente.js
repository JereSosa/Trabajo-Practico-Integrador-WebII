// Lógica del portal del paciente: perfil (solo datos de contacto) e historial propio.
// Las funciones reciben un `client` (o el pool) para poder probarlas dentro de una transacción.

const TELEFONO = /^[0-9\-+ ]{8,20}$/;

const texto = (v) => (typeof v === 'string' ? v.trim() : '');

// Valida los datos de contacto editables. Devuelve { error } o { telefono, direccion, contactoEmergencia, obraSocial }
function validarContacto({ telefono, direccion, contacto_emergencia, obra_social }) {
  const tel = texto(telefono);
  const emergencia = texto(contacto_emergencia);
  const dir = texto(direccion);
  const obra = texto(obra_social);

  if (!TELEFONO.test(tel)) return { error: 'Teléfono inválido' };
  if (emergencia && !TELEFONO.test(emergencia)) return { error: 'Contacto de emergencia inválido' };
  if (dir.length > 200) return { error: 'La dirección es demasiado larga' };
  if (obra.length > 100) return { error: 'La obra social es demasiado larga' };

  return { telefono: tel, direccion: dir || null, contactoEmergencia: emergencia || null, obraSocial: obra || null };
}

// Solo se modifican los datos de contacto: identidad y datos clínicos quedan fuera
async function actualizarContacto(client, pacienteId, datos) {
  const { rowCount } = await client.query(
    `UPDATE pacientes
     SET telefono = $1, direccion = $2, contacto_emergencia = $3, obra_social = $4
     WHERE id = $5`,
    [datos.telefono, datos.direccion, datos.contactoEmergencia, datos.obraSocial, pacienteId]
  );
  return rowCount === 1;
}

async function obtenerPerfil(client, pacienteId) {
  const { rows } = await client.query(
    `SELECT id, nombre, email, dni, sexo, fecha_nacimiento, tipo_sangre,
            telefono, direccion, contacto_emergencia, obra_social
     FROM pacientes WHERE id = $1`,
    [pacienteId]
  );
  return rows[0] || null;
}

// Todo lo que el paciente puede ver de su historia: internaciones (con sus médicos), altas, estudios, derivaciones y turnos atendidos
async function obtenerHistorial(client, pacienteId) {
  const internaciones = await client.query(
    `SELECT i.id, i.fecha_ingreso, i.fecha_egreso, i.origen, i.motivo, i.estado, i.cama_id, i.motivo_cancelacion,
            h.nombre AS habitacion, a.nombre AS ala, m.nombre AS medico_ingreso
     FROM internaciones i
     JOIN habitaciones h ON h.id = i.habitacion_id
     JOIN alas a ON a.id = h.ala_id
     LEFT JOIN medicos m ON m.id = i.medico_ingreso_id
     WHERE i.paciente_id = $1
     ORDER BY i.fecha_ingreso DESC, i.id DESC`,
    [pacienteId]
  );

  const altas = await client.query(
    `SELECT id, internacion_id, fecha_alta, tipo_alta, diagnostico_final, indicaciones,
            receta, seguimiento, medico_alta, medico_alta_especialidad
     FROM vista_historial_clinico
     WHERE paciente_id = $1
     ORDER BY fecha_alta DESC, id DESC`,
    [pacienteId]
  );

  const derivaciones = await client.query(
    `SELECT d.id, d.creado_en, d.motivo_derivacion, d.especialidad_derivacion, m.nombre AS medico
     FROM derivaciones d
     LEFT JOIN medicos m ON m.id = d.medico_id
     WHERE d.paciente_id = $1
     ORDER BY d.creado_en DESC, d.id DESC`,
    [pacienteId]
  );

  const turnos = await client.query(
    `SELECT t.id, t.fecha_turno, t.atendido_en, t.especialidad, t.motivo_turno,
            m.nombre AS medico, m.especialidad AS medico_especialidad
     FROM turnos t
     JOIN medicos m ON m.id = t.medico_id
     WHERE t.paciente_id = $1 AND t.estado = 'atendido'
     ORDER BY t.atendido_en DESC, t.id DESC`,
    [pacienteId]
  );

  // Estudios propios: el resultado solo se muestra cuando el estudio está realizado
  const estudios = await client.query(
    `SELECT e.id, e.internacion_id, e.tipo, e.descripcion, e.estado, e.solicitado_en, e.realizado_en,
            CASE WHEN e.estado = 'realizado' THEN e.resultado END AS resultado,
            m.nombre AS medico, m.especialidad AS medico_especialidad
     FROM estudios e
     JOIN internaciones i ON i.id = e.internacion_id
     JOIN medicos m ON m.id = e.solicitado_por
     WHERE i.paciente_id = $1
     ORDER BY e.solicitado_en DESC, e.id DESC`,
    [pacienteId]
  );

  // Médicos que atendieron cada internación: quienes evaluaron más el que dio el alta (sin repetir)
  const atendieron = await client.query(
    `SELECT i.id AS internacion_id, m.id, m.nombre, m.especialidad
     FROM internaciones i
     JOIN evaluaciones_medicas em ON em.internacion_id = i.id
     JOIN medicos m ON m.id = em.medico_id
     WHERE i.paciente_id = $1
     UNION
     SELECT i.id, m.id, m.nombre, m.especialidad
     FROM internaciones i
     JOIN historial_clinico hc ON hc.internacion_id = i.id
     JOIN medicos m ON m.id = hc.medico_alta_id
     WHERE i.paciente_id = $1
     ORDER BY 1, 3`,
    [pacienteId]
  );
  for (const i of internaciones.rows) {
    i.medicos = atendieron.rows.filter(a => a.internacion_id === i.id);
  }

  return {
    internaciones: internaciones.rows,
    estudios: estudios.rows,
    altas: altas.rows,
    derivaciones: derivaciones.rows,
    turnosAtendidos: turnos.rows
  };
}

module.exports = { validarContacto, actualizarContacto, obtenerPerfil, obtenerHistorial };
