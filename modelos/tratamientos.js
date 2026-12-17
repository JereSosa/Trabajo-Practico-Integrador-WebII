// Estudios diagnósticos y medicación de una internación.
// Las funciones reciben un `client` (o el pool) para poder usarse dentro de una transacción.

const { MAX_TEXTO, texto, internacionActiva } = require('./internaciones');

const TIPOS_ESTUDIO = {
  laboratorio: 'Laboratorio',
  radiografia: 'Radiografía',
  tomografia: 'Tomografía',
  resonancia: 'Resonancia',
  ecografia: 'Ecografía',
  electrocardiograma: 'Electrocardiograma',
  otro: 'Otro'
};

const ESTADOS_ESTUDIO = { solicitado: 'Solicitado', realizado: 'Realizado', cancelado: 'Cancelado' };

const VIAS = {
  oral: 'Oral',
  intravenosa: 'Intravenosa',
  intramuscular: 'Intramuscular',
  subcutanea: 'Subcutánea',
  topica: 'Tópica',
  inhalatoria: 'Inhalatoria',
  otra: 'Otra'
};

// Valida el pedido de un estudio: tipo de la lista y descripción obligatoria
function validarEstudio(body) {
  const tipo = texto(body.tipo);
  const descripcion = texto(body.descripcion);
  if (!Object.hasOwn(TIPOS_ESTUDIO, tipo)) return { error: 'Seleccione un tipo de estudio válido.', campo: 'tipo' };
  if (!descripcion) return { error: 'La descripción del estudio es obligatoria.', campo: 'descripcion' };
  if (descripcion.length > MAX_TEXTO) return { error: `La descripción es demasiado larga (máximo ${MAX_TEXTO} caracteres).`, campo: 'descripcion' };
  return { tipo, descripcion };
}

// Valida una indicación de medicación: todos los campos son obligatorios
function validarMedicacion(body) {
  const datos = {
    medicamento: texto(body.medicamento),
    dosis: texto(body.dosis),
    via: texto(body.via),
    frecuencia: texto(body.frecuencia)
  };
  if (!datos.medicamento || !datos.dosis || !datos.frecuencia) {
    return { error: 'Medicamento, dosis y frecuencia son obligatorios.', campo: !datos.medicamento ? 'medicamento' : !datos.dosis ? 'dosis' : 'frecuencia' };
  }
  if (!Object.hasOwn(VIAS, datos.via)) return { error: 'Seleccione una vía de administración válida.', campo: 'via' };
  if (datos.medicamento.length > 120) return { error: 'El medicamento es demasiado largo (máximo 120 caracteres).', campo: 'medicamento' };
  if (datos.dosis.length > 60 || datos.frecuencia.length > 60) {
    return { error: 'La dosis y la frecuencia admiten hasta 60 caracteres.', campo: datos.dosis.length > 60 ? 'dosis' : 'frecuencia' };
  }
  return datos;
}

async function solicitarEstudio(client, internacionId, medicoId, datos) {
  const { error } = await internacionActiva(client, internacionId);
  if (error) return { error };
  await client.query(
    'INSERT INTO estudios (internacion_id, solicitado_por, tipo, descripcion) VALUES ($1, $2, $3, $4)',
    [internacionId, medicoId, datos.tipo, datos.descripcion]
  );
  return { ok: true };
}

async function indicarMedicacion(client, internacionId, medicoId, datos) {
  const { error } = await internacionActiva(client, internacionId);
  if (error) return { error };
  await client.query(
    `INSERT INTO medicaciones (internacion_id, indicada_por, medicamento, dosis, via, frecuencia)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [internacionId, medicoId, datos.medicamento, datos.dosis, datos.via, datos.frecuencia]
  );
  return { ok: true };
}

// Bloquea el estudio y comprueba que se pueda modificar: internación activa y estudio pendiente.
// Devuelve { internacionId } siempre que el estudio exista (para volver a la ficha) y { error } si no procede.
async function estudioModificable(client, estudioId) {
  const { rows } = await client.query(`
    SELECT e.id, e.estado, e.internacion_id, i.estado AS estado_internacion
    FROM estudios e JOIN internaciones i ON i.id = e.internacion_id
    WHERE e.id = $1 FOR UPDATE OF e
  `, [estudioId]);
  if (!rows[0]) return null;
  const { internacion_id: internacionId, estado, estado_internacion: estadoInternacion } = rows[0];
  if (estadoInternacion !== 'activa') return { internacionId, error: 'La internación está cerrada: solo se puede consultar.' };
  if (estado !== 'solicitado') return { internacionId, error: 'El estudio ya no está pendiente.' };
  return { internacionId };
}

// Carga el resultado: el estudio pasa a realizado con su fecha
async function cargarResultado(client, estudioId, resultado) {
  const valor = texto(resultado);
  const estudio = await estudioModificable(client, estudioId);
  if (!estudio) return null;
  if (estudio.error) return estudio;
  if (!valor) return { internacionId: estudio.internacionId, error: 'El resultado es obligatorio.' };
  if (valor.length > MAX_TEXTO) return { internacionId: estudio.internacionId, error: `El resultado es demasiado largo (máximo ${MAX_TEXTO} caracteres).` };
  await client.query(
    "UPDATE estudios SET estado = 'realizado', resultado = $2, realizado_en = now() WHERE id = $1",
    [estudioId, valor]
  );
  return { internacionId: estudio.internacionId };
}

async function cancelarEstudio(client, estudioId) {
  const estudio = await estudioModificable(client, estudioId);
  if (!estudio || estudio.error) return estudio;
  await client.query("UPDATE estudios SET estado = 'cancelado' WHERE id = $1", [estudioId]);
  return { internacionId: estudio.internacionId };
}

// Suspende una medicación vigente de una internación activa
async function suspenderMedicacion(client, medicacionId) {
  const { rows } = await client.query(`
    SELECT m.suspendida, m.internacion_id, i.estado AS estado_internacion
    FROM medicaciones m JOIN internaciones i ON i.id = m.internacion_id
    WHERE m.id = $1 FOR UPDATE OF m
  `, [medicacionId]);
  if (!rows[0]) return null;
  const internacionId = rows[0].internacion_id;
  if (rows[0].estado_internacion !== 'activa') return { internacionId, error: 'La internación está cerrada: solo se puede consultar.' };
  if (rows[0].suspendida) return { internacionId, error: 'La medicación ya estaba suspendida.' };
  await client.query('UPDATE medicaciones SET suspendida = true, hasta = now() WHERE id = $1', [medicacionId]);
  return { internacionId };
}

async function listarEstudios(client, internacionId) {
  const { rows } = await client.query(`
    SELECT e.*, m.nombre AS solicitado_por_nombre
    FROM estudios e JOIN medicos m ON m.id = e.solicitado_por
    WHERE e.internacion_id = $1
    ORDER BY e.solicitado_en DESC, e.id DESC
  `, [internacionId]);
  return rows;
}

async function listarMedicaciones(client, internacionId) {
  const { rows } = await client.query(`
    SELECT d.*, m.nombre AS indicada_por_nombre
    FROM medicaciones d JOIN medicos m ON m.id = d.indicada_por
    WHERE d.internacion_id = $1
    ORDER BY d.suspendida, d.desde DESC, d.id DESC
  `, [internacionId]);
  return rows;
}

module.exports = {
  TIPOS_ESTUDIO, ESTADOS_ESTUDIO, VIAS,
  validarEstudio, validarMedicacion, solicitarEstudio, indicarMedicacion,
  cargarResultado, cancelarEstudio, suspenderMedicacion, listarEstudios, listarMedicaciones
};
