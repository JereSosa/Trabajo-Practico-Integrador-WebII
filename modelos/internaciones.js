// Lógica de la ficha de internación: datos del ingreso y antecedentes del paciente.
// Las funciones reciben un `client` (o el pool) para poder usarse dentro de una transacción.

const { liberarCama } = require('./camas');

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
           hc.id AS historial_id,
           i.motivo_cancelacion, mc.nombre AS cancelada_por_nombre
    FROM internaciones i
    JOIN pacientes p ON p.id = i.paciente_id
    JOIN habitaciones h ON h.id = i.habitacion_id
    JOIN alas a ON a.id = h.ala_id
    LEFT JOIN medicos mi ON mi.id = i.medico_ingreso_id
    LEFT JOIN medicos mc ON mc.id = i.cancelada_por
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
    if (valor.length > MAX_TEXTO) return { error: `El campo ${campo.replace(/_/g, ' ')} es demasiado largo (máximo ${MAX_TEXTO} caracteres).`, campo };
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

// Signos vitales: [campo, etiqueta, mínimo, máximo]. Los mismos rangos que los CHECK de la tabla.
const SIGNOS_ENTEROS = [
  ['presion_sistolica', 'Presión sistólica', 50, 260],
  ['presion_diastolica', 'Presión diastólica', 30, 160],
  ['frecuencia_cardiaca', 'Frecuencia cardíaca', 20, 250],
  ['frecuencia_respiratoria', 'Frecuencia respiratoria', 5, 60]
];

// Valida una evaluación de enfermería: 4 signos vitales obligatorios, saturación opcional
// y textos libres opcionales. Devuelve { error } o los datos ya convertidos.
function validarEvaluacionEnfermeria(body) {
  const datos = {};

  for (const [campo, etiqueta, min, max] of SIGNOS_ENTEROS) {
    const valor = texto(body[campo]);
    if (!valor) return { error: `${etiqueta} es obligatoria.`, campo };
    if (!/^\d{1,3}$/.test(valor)) return { error: `${etiqueta} debe ser un número entero.`, campo };
    const numero = Number(valor);
    if (numero < min || numero > max) return { error: `${etiqueta} debe estar entre ${min} y ${max}.`, campo };
    datos[campo] = numero;
  }
  if (datos.presion_sistolica <= datos.presion_diastolica) {
    return { error: 'La presión sistólica debe ser mayor que la diastólica.', campo: 'presion_sistolica' };
  }

  const temperatura = texto(body.temperatura).replace(',', '.');
  if (!temperatura) return { error: 'La temperatura es obligatoria.', campo: 'temperatura' };
  if (!/^\d{2}(\.\d)?$/.test(temperatura)) return { error: 'La temperatura debe ser un número con a lo sumo un decimal.', campo: 'temperatura' };
  if (Number(temperatura) < 30 || Number(temperatura) > 45) return { error: 'La temperatura debe estar entre 30 y 45 °C.', campo: 'temperatura' };
  datos.temperatura = Number(temperatura);

  const saturacion = texto(body.saturacion_oxigeno);
  if (saturacion) {
    if (!/^\d{1,3}$/.test(saturacion) || Number(saturacion) < 50 || Number(saturacion) > 100) {
      return { error: 'La saturación de oxígeno debe ser un entero entre 50 y 100.', campo: 'saturacion_oxigeno' };
    }
    datos.saturacion_oxigeno = Number(saturacion);
  } else {
    datos.saturacion_oxigeno = null;
  }

  for (const campo of ['aspecto_general', 'sintomas', 'plan_cuidados']) {
    const valor = texto(body[campo]);
    if (valor.length > MAX_TEXTO) return { error: `El campo ${campo.replace(/_/g, ' ')} es demasiado largo (máximo ${MAX_TEXTO} caracteres).`, campo };
    datos[campo] = valor || null;
  }
  return datos;
}

// Agrega una evaluación de enfermería a una internación activa
async function registrarEvaluacionEnfermeria(client, internacionId, enfermeroId, datos) {
  const { error } = await internacionActiva(client, internacionId);
  if (error) return { error };

  await client.query(`
    INSERT INTO evaluaciones_enfermeria
      (internacion_id, registrado_por, presion_sistolica, presion_diastolica, frecuencia_cardiaca,
       frecuencia_respiratoria, temperatura, saturacion_oxigeno, aspecto_general, sintomas, plan_cuidados)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
  `, [
    internacionId, enfermeroId, datos.presion_sistolica, datos.presion_diastolica, datos.frecuencia_cardiaca,
    datos.frecuencia_respiratoria, datos.temperatura, datos.saturacion_oxigeno, datos.aspecto_general,
    datos.sintomas, datos.plan_cuidados
  ]);
  return { ok: true };
}

// Evaluaciones de enfermería de la internación, la más reciente primero
async function listarEvaluacionesEnfermeria(client, internacionId) {
  const { rows } = await client.query(`
    SELECT e.*, m.nombre AS registrado_por_nombre
    FROM evaluaciones_enfermeria e
    JOIN medicos m ON m.id = e.registrado_por
    WHERE e.internacion_id = $1
    ORDER BY e.fecha DESC, e.id DESC
  `, [internacionId]);
  return rows;
}

// Valida una evaluación médica: el diagnóstico es obligatorio, el resto es opcional
function validarEvaluacionMedica(body) {
  const diagnostico = texto(body.diagnostico);
  if (!diagnostico) return { error: 'El diagnóstico es obligatorio.', campo: 'diagnostico' };
  const datos = { diagnostico };
  for (const campo of ['diagnostico', 'plan_tratamiento', 'observaciones']) {
    const valor = texto(body[campo]);
    if (valor.length > MAX_TEXTO) return { error: 'El campo ' + campo.replace(/_/g, ' ') + ' es demasiado largo (máximo ' + MAX_TEXTO + ' caracteres).', campo };
    datos[campo] = valor || null;
  }
  return datos;
}

// Agrega una evaluación médica a una internación activa (el médico es quien tiene la sesión)
async function registrarEvaluacionMedica(client, internacionId, medicoId, datos) {
  const { error } = await internacionActiva(client, internacionId);
  if (error) return { error };

  await client.query(`
    INSERT INTO evaluaciones_medicas (internacion_id, medico_id, diagnostico, plan_tratamiento, observaciones)
    VALUES ($1, $2, $3, $4, $5)
  `, [internacionId, medicoId, datos.diagnostico, datos.plan_tratamiento, datos.observaciones]);
  return { ok: true };
}

// Evaluaciones médicas de la internación, la más reciente primero
async function listarEvaluacionesMedicas(client, internacionId) {
  const { rows } = await client.query(`
    SELECT e.*, m.nombre AS medico_nombre, m.especialidad AS medico_especialidad
    FROM evaluaciones_medicas e
    JOIN medicos m ON m.id = e.medico_id
    WHERE e.internacion_id = $1
    ORDER BY e.fecha DESC, e.id DESC
  `, [internacionId]);
  return rows;
}

// Cancela una internación activa (error de carga o paciente arrepentido). Si ya tiene evaluaciones,
// estudios o medicación corresponde el alta. Libera la cama: libre_higienizada si no llegó a usarse,
// higienizando en otro caso. Devuelve { error } o { ok, camaId }
async function cancelarInternacion(client, { internacionId, medicoId, motivo, camaSinUso }) {
  const motivoFinal = texto(motivo);
  if (!motivoFinal) return { error: 'El motivo de la cancelación es obligatorio.', campo: 'motivo_cancelacion' };
  if (motivoFinal.length > MAX_TEXTO) return { error: `El motivo es demasiado largo (máximo ${MAX_TEXTO} caracteres).`, campo: 'motivo_cancelacion' };

  const previa = await client.query('SELECT paciente_id FROM internaciones WHERE id = $1', [internacionId]);
  if (!previa.rowCount) return { error: 'La internación no existe.' };

  // Primero la cama y después la internación, el mismo orden que el alta, para no cruzar bloqueos
  const cama = await client.query(
    'SELECT id, habitacion_id FROM camas WHERE paciente_id = $1 FOR UPDATE',
    [previa.rows[0].paciente_id]
  );
  const { rows } = await client.query('SELECT estado FROM internaciones WHERE id = $1 FOR UPDATE', [internacionId]);
  if (rows[0].estado !== 'activa') return { error: 'Solo se puede cancelar una internación activa.' };

  const registros = await client.query(`
    SELECT (EXISTS (SELECT 1 FROM evaluaciones_medicas WHERE internacion_id = $1)
         OR EXISTS (SELECT 1 FROM evaluaciones_enfermeria WHERE internacion_id = $1)
         OR EXISTS (SELECT 1 FROM estudios WHERE internacion_id = $1)
         OR EXISTS (SELECT 1 FROM medicaciones WHERE internacion_id = $1)) AS tiene
  `, [internacionId]);
  if (registros.rows[0].tiene) {
    return { error: 'La internación ya tiene evaluaciones, estudios o medicación registrados: corresponde "Dar de alta".' };
  }

  await client.query(`
    UPDATE internaciones SET estado = 'cancelada', fecha_egreso = now(), motivo_cancelacion = $2, cancelada_por = $3
    WHERE id = $1
  `, [internacionId, motivoFinal, medicoId]);
  await client.query(
    "UPDATE emergencias SET estado = 'cerrada', cerrada_en = now() WHERE internacion_id = $1 AND estado = 'activa'",
    [internacionId]
  );

  if (!cama.rowCount) return { ok: true, camaId: null };
  const { id: camaId, habitacion_id: habitacionId } = cama.rows[0];
  await liberarCama(client, camaId, habitacionId, camaSinUso ? 'libre_higienizada' : 'higienizando');
  return { ok: true, camaId };
}

// Pacientes con internación activa en un ala (por el nombre del ala)
async function pacientesPorAla(client, ala) {
  const { rows } = await client.query(`
    SELECT p.id, p.nombre, p.dni
    FROM internaciones i
    JOIN pacientes p ON p.id = i.paciente_id
    JOIN habitaciones h ON h.id = i.habitacion_id
    JOIN alas a ON a.id = h.ala_id
    WHERE a.nombre = $1
      AND i.fecha_egreso IS NULL
    ORDER BY p.nombre
  `, [ala]);
  return rows;
}

// Las demás internaciones del mismo paciente (cada ingreso tiene su propia ficha), la más reciente primero
async function otrasInternaciones(client, pacienteId, internacionId) {
  const { rows } = await client.query(`
    SELECT i.id, i.estado, i.motivo, i.fecha_ingreso, i.fecha_egreso, h.id AS historial_id
    FROM internaciones i
    LEFT JOIN historial_clinico h ON h.internacion_id = i.id
    WHERE i.paciente_id = $1 AND i.id <> $2
    ORDER BY i.fecha_ingreso DESC, i.id DESC
  `, [pacienteId, internacionId]);
  return rows;
}

module.exports = {
  otrasInternaciones,
  pacientesPorAla, cancelarInternacion, MAX_TEXTO, texto, obtenerFicha, internacionActiva, validarAntecedentes, guardarAntecedentes,
  validarEvaluacionEnfermeria, registrarEvaluacionEnfermeria, listarEvaluacionesEnfermeria,
  validarEvaluacionMedica, registrarEvaluacionMedica, listarEvaluacionesMedicas
};
