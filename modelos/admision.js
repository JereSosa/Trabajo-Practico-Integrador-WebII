// Lógica de admisión: alta o actualización del paciente por DNI e internación con cama.
// Las funciones que escriben reciben un client dentro de una transacción abierta por el llamador.

const { ahoraLocal, atenderTurno } = require('./turnos');
const { verificarCamaAsignable, ocuparCama } = require('./camas');
const { leerObraSocial } = require('../utilidades/obraSocial');

const TIPOS_SANGRE = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];
const ORIGENES_ADMISION = { admision: 'Admisión directa', turno: 'Turno', derivacion: 'Derivación médica' };
const MAX_MOTIVO = 2000;

// Límites de las columnas de pacientes
const LIMITES = { nombre: 100, direccion: 200, telefono: 30, contacto_emergencia: 30 };

const texto = (v) => (typeof v === 'string' ? v.trim() : '');

// Valida los datos personales del paciente (también los usa la identificación de pacientes NN,
// donde la obra social puede no saberse todavía)
function validarPaciente(body, ahora = new Date(), { obraSocialObligatoria = true } = {}) {
  const datos = {};

  for (const [campo, max] of Object.entries(LIMITES)) {
    const valor = texto(body[campo]);
    if (valor.length > max) return { error: `El campo ${campo.replace(/_/g, ' ')} admite hasta ${max} caracteres.`, campo };
    datos[campo] = valor || null;
  }
  if (!datos.nombre) return { error: 'El nombre es obligatorio.', campo: 'nombre' };

  datos.dni = texto(body.dni);
  if (!/^\d{7,8}$/.test(datos.dni)) return { error: 'El DNI debe tener 7 u 8 dígitos, sin puntos.', campo: 'dni' };

  datos.sexo = texto(body.sexo);
  if (!['M', 'F'].includes(datos.sexo)) return { error: 'Seleccione el sexo del paciente.', campo: 'sexo' };

  const fecha = texto(body.fecha_nacimiento);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(new Date(fecha + 'T00:00:00Z').getTime())
      || new Date(fecha + 'T00:00:00Z').toISOString().slice(0, 10) !== fecha) {
    return { error: 'La fecha de nacimiento no es válida.', campo: 'fecha_nacimiento' };
  }
  if (fecha > ahoraLocal(ahora).slice(0, 10) || fecha < '1900-01-01') {
    return { error: 'La fecha de nacimiento no puede ser futura ni anterior a 1900.', campo: 'fecha_nacimiento' };
  }
  datos.fecha_nacimiento = fecha;

  const sangre = texto(body.tipo_sangre);
  if (sangre && !TIPOS_SANGRE.includes(sangre)) return { error: 'El tipo de sangre no es válido.', campo: 'tipo_sangre' };
  datos.tipo_sangre = sangre || null;

  const obra = leerObraSocial(body, { obligatoria: obraSocialObligatoria });
  if (obra.error) return obra;
  datos.obra_social = obra.valor;
  return datos;
}

// Valida el formulario de admisión. Devuelve { error } o los datos ya normalizados
function validarAdmision(body, ahora = new Date()) {
  const datos = validarPaciente(body, ahora);
  if (datos.error) return datos;

  datos.motivo = texto(body.motivo);
  if (!datos.motivo) return { error: 'El motivo de internación es obligatorio.', campo: 'motivo' };
  if (datos.motivo.length > MAX_MOTIVO) return { error: `El motivo admite hasta ${MAX_MOTIVO} caracteres.`, campo: 'motivo' };

  datos.origen = texto(body.origen) || 'admision';
  if (!ORIGENES_ADMISION[datos.origen]) return { error: 'El origen de la internación no es válido.', campo: 'origen' };
  datos.turnoId = null;
  if (datos.origen === 'turno') {
    datos.turnoId = Number(body.turno_id);
    if (!Number.isInteger(datos.turnoId) || datos.turnoId <= 0) return { error: 'Seleccione el turno que originó la internación.', campo: 'turno_id' };
  }

  datos.camaId = Number(body.cama_id);
  if (!Number.isInteger(datos.camaId) || datos.camaId <= 0) return { error: 'Seleccione una cama para internar al paciente.', campo: 'cama_id' };
  return datos;
}

// Paciente por DNI (con su cuenta, si la tiene) o null
async function buscarPacientePorDni(client, dni) {
  const { rows } = await client.query(`
    SELECT id, nombre, dni, sexo, to_char(fecha_nacimiento, 'YYYY-MM-DD') AS fecha_nacimiento, tipo_sangre, obra_social, telefono, direccion,
           contacto_emergencia, es_nn, (email IS NOT NULL) AS tiene_cuenta
    FROM pacientes WHERE dni = $1
  `, [dni]);
  return rows[0] || null;
}

// Lo que ya existe del paciente y puede originar la internación: turnos pendientes y
// la derivación más reciente que todavía no generó una internación
async function origenesPendientes(client, pacienteId) {
  const turnos = await client.query(`
    SELECT id, fecha_turno, especialidad, motivo_turno
    FROM turnos WHERE paciente_id = $1 AND estado = 'pendiente'
    ORDER BY fecha_turno, id
  `, [pacienteId]);
  const derivacion = await derivacionPendiente(client, pacienteId);
  return { turnos: turnos.rows, derivacion };
}

async function derivacionPendiente(client, pacienteId) {
  const { rows } = await client.query(`
    SELECT d.id, d.motivo_derivacion, m.nombre AS medico
    FROM derivaciones d
    LEFT JOIN medicos m ON m.id = d.medico_id
    WHERE d.paciente_id = $1
      AND NOT EXISTS (SELECT 1 FROM internaciones i WHERE i.derivacion_id = d.id)
    ORDER BY d.creado_en DESC, d.id DESC
    LIMIT 1
  `, [pacienteId]);
  return rows[0] || null;
}

// Admite al paciente: crea o actualiza su cuenta por DNI, valida y ocupa la cama e inicia la internación.
// Todas las validaciones ocurren antes de escribir. Devuelve { error [, internacionId] } o { internacionId, nuevo }
async function admitir(client, datos, medicoId) {
  const existente = await client.query('SELECT id FROM pacientes WHERE dni = $1 FOR UPDATE', [datos.dni]);
  const pacienteId = existente.rows[0] ? existente.rows[0].id : null;

  if (pacienteId) {
    const activa = await client.query(
      "SELECT id FROM internaciones WHERE paciente_id = $1 AND estado = 'activa'",
      [pacienteId]
    );
    if (activa.rowCount) return { error: 'activa', internacionId: activa.rows[0].id };
  }

  // La cama se valida con el sexo que se está registrando
  const verificacion = await verificarCamaAsignable(client, datos.camaId, pacienteId, { sexo: datos.sexo });
  if (verificacion.error) return { error: verificacion.error };

  let derivacionId = null;
  if (datos.origen === 'turno') {
    const turno = pacienteId && await client.query(
      "SELECT 1 FROM turnos WHERE id = $1 AND paciente_id = $2 AND estado = 'pendiente' FOR UPDATE",
      [datos.turnoId, pacienteId]
    );
    if (!turno || !turno.rowCount) return { error: 'El turno elegido no está pendiente para este paciente.' };
  } else if (datos.origen === 'derivacion') {
    const derivacion = pacienteId && await derivacionPendiente(client, pacienteId);
    if (!derivacion) return { error: 'El paciente no tiene una derivación pendiente de internar.' };
    derivacionId = derivacion.id;
  }

  // Alta o actualización por DNI (el ON CONFLICT cubre un alta simultánea del mismo DNI)
  const guardado = await client.query(`
    INSERT INTO pacientes (nombre, direccion, telefono, contacto_emergencia, fecha_nacimiento, obra_social, sexo, dni, tipo_sangre)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    ON CONFLICT (dni) DO UPDATE SET
      nombre = EXCLUDED.nombre, direccion = EXCLUDED.direccion, telefono = EXCLUDED.telefono,
      contacto_emergencia = EXCLUDED.contacto_emergencia, fecha_nacimiento = EXCLUDED.fecha_nacimiento,
      obra_social = EXCLUDED.obra_social, sexo = EXCLUDED.sexo, tipo_sangre = EXCLUDED.tipo_sangre
    RETURNING id, (xmax = 0) AS nuevo
  `, [datos.nombre, datos.direccion, datos.telefono, datos.contacto_emergencia, datos.fecha_nacimiento,
      datos.obra_social, datos.sexo, datos.dni, datos.tipo_sangre]);
  const { id, nuevo } = guardado.rows[0];

  const internacion = await client.query(`
    INSERT INTO internaciones (paciente_id, habitacion_id, cama_id, motivo, origen, derivacion_id, medico_ingreso_id)
    VALUES ($1, $2, $3, $4, $5, $6, $7)
    RETURNING id
  `, [id, verificacion.habitacionId, datos.camaId, datos.motivo, datos.origen, derivacionId, medicoId]);

  await ocuparCama(client, datos.camaId, id, datos.sexo);
  if (datos.origen === 'turno') await atenderTurno(client, { turnoId: datos.turnoId, medicoId });

  return { internacionId: internacion.rows[0].id, pacienteId: id, nuevo };
}

module.exports = {
  TIPOS_SANGRE, ORIGENES_ADMISION, validarPaciente, validarAdmision, buscarPacientePorDni, origenesPendientes, admitir
};
