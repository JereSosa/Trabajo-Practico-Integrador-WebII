// Lógica del paciente: edición por admisión, perfil del portal (solo datos de contacto) e historial propio.
// Las funciones reciben un `client` (o el pool) para poder probarlas dentro de una transacción.

const { leerObraSocial } = require('../utilidades/obraSocial');

const TELEFONO = /^[0-9\-+ ]{8,20}$/;
const DNI = /^\d{7,8}$/;

const texto = (v) => (typeof v === 'string' ? v.trim() : '');

// Valida los datos de contacto editables. Devuelve { error } o { telefono, direccion, contactoEmergencia, obraSocial }
function validarContacto(body) {
  const { telefono, direccion, contacto_emergencia } = body;
  const tel = texto(telefono);
  const emergencia = texto(contacto_emergencia);
  const dir = texto(direccion);
  const obra = leerObraSocial(body);

  if (!TELEFONO.test(tel)) return { error: 'Teléfono inválido', campo: 'telefono' };
  if (emergencia && !TELEFONO.test(emergencia)) return { error: 'Contacto de emergencia inválido', campo: 'contacto_emergencia' };
  if (dir.length > 200) return { error: 'La dirección es demasiado larga', campo: 'direccion' };
  if (obra.error) return obra;

  return { telefono: tel, direccion: dir || null, contactoEmergencia: emergencia || null, obraSocial: obra.valor };
}

// Lista general: motivo de atención, médico derivante y ubicación de cada paciente
// Pacientes de un médico ($1 = id del médico): los que está atendiendo ahora o tiene asignados.
//  - internados con alguna evaluación, medicación o estudio indicado por él
//  - con un turno suyo reservado o confirmado, o que atendió hoy
const ZONA = 'America/Argentina/Buenos_Aires';
const SQL_ASIGNADOS = `(
  EXISTS (SELECT 1 FROM internaciones i WHERE i.paciente_id = p.id AND i.estado = 'activa' AND (
    EXISTS (SELECT 1 FROM evaluaciones_medicas e WHERE e.internacion_id = i.id AND e.medico_id = $1)
    OR EXISTS (SELECT 1 FROM medicaciones m WHERE m.internacion_id = i.id AND m.indicada_por = $1)
    OR EXISTS (SELECT 1 FROM estudios s WHERE s.internacion_id = i.id AND s.solicitado_por = $1)))
  OR EXISTS (SELECT 1 FROM turnos t WHERE t.paciente_id = p.id AND t.medico_id = $1 AND (
    t.estado IN ('reservado', 'pendiente')
    OR (t.estado = 'atendido' AND (t.atendido_en AT TIME ZONE '${ZONA}')::date = (now() AT TIME ZONE '${ZONA}')::date)))
)`;
// Pacientes de una especialidad ($2): pidieron o tuvieron turno de ella, fueron derivados a ella
// o los evaluó en una internación un médico de esa especialidad
const SQL_ESPECIALIDAD = `(
  EXISTS (SELECT 1 FROM turnos t WHERE t.paciente_id = p.id AND lower(t.especialidad) = lower($2) AND t.estado NOT IN ('rechazado', 'cancelado'))
  OR EXISTS (SELECT 1 FROM derivaciones dv WHERE dv.paciente_id = p.id AND lower(dv.especialidad_derivacion) = lower($2))
  OR EXISTS (SELECT 1 FROM internaciones i JOIN evaluaciones_medicas e ON e.internacion_id = i.id JOIN medicos me ON me.id = e.medico_id
             WHERE i.paciente_id = p.id AND me.especialidad = $2)
)`;

// Lista de pacientes. Si se pasa el médico, cada fila dice si es suyo (es_mio) y si es de su especialidad (de_especialidad)
async function listar(client, medico = null) {
  const { rows } = await client.query(`
    SELECT p.id, p.nombre, p.telefono, p.es_nn, p.dni,
           ${medico ? SQL_ASIGNADOS : 'false'} AS es_mio,
           ${medico ? SQL_ESPECIALIDAD : 'false'} AS de_especialidad,
           (p.dni IS NULL AND NOT p.es_nn) AS incompleto,
           m.nombre AS medico_derivante,
           COALESCE(
             (SELECT motivo FROM internaciones WHERE paciente_id = p.id AND estado = 'activa' ORDER BY fecha_ingreso DESC LIMIT 1),
             (SELECT motivo_derivacion FROM derivaciones WHERE paciente_id = p.id ORDER BY creado_en DESC LIMIT 1),
             (SELECT motivo_turno FROM turnos WHERE paciente_id = p.id ORDER BY fecha DESC LIMIT 1)
           ) AS motivo,
           c.id AS cama_id,
           h.nombre AS habitacion,
           a.nombre AS ala
    FROM pacientes p
    LEFT JOIN derivaciones d ON d.paciente_id = p.id
    LEFT JOIN medicos m ON m.id = d.medico_id
    LEFT JOIN camas c ON c.paciente_id = p.id
    LEFT JOIN habitaciones h ON h.id = c.habitacion_id
    LEFT JOIN alas a ON a.id = h.ala_id
    GROUP BY p.id, m.nombre, c.id, h.nombre, a.nombre
    ORDER BY (p.dni IS NULL AND NOT p.es_nn) DESC, p.id;
  `, medico ? [medico.id, medico.especialidad || ''] : []);
  return rows;
}

// Pacientes que el médico atiende ahora o tiene asignados (los únicos que puede derivar)
async function listarAsignados(client, medicoId) {
  const { rows } = await client.query(`SELECT p.id, p.nombre, p.dni FROM pacientes p WHERE ${SQL_ASIGNADOS} ORDER BY p.nombre`, [medicoId]);
  return rows;
}

async function esAsignado(client, pacienteId, medicoId) {
  const { rowCount } = await client.query(`SELECT 1 FROM pacientes p WHERE p.id = $2 AND ${SQL_ASIGNADOS}`, [medicoId, pacienteId]);
  return rowCount === 1;
}

// Paciente con su derivación y ubicación actual, o null si no existe
async function buscarParaEditar(client, id) {
  const { rows } = await client.query(`
    SELECT p.*, d.medico_id, d.motivo_derivacion,
           m.nombre AS medico_derivante, 
           a.nombre AS ala, h.nombre AS habitacion, c.id AS cama_id
    FROM pacientes p
    LEFT JOIN derivaciones d ON d.paciente_id = p.id
    LEFT JOIN medicos m ON m.id = d.medico_id
    LEFT JOIN camas c ON c.paciente_id = p.id
    LEFT JOIN habitaciones h ON h.id = c.habitacion_id
    LEFT JOIN alas a ON a.id = h.ala_id
    WHERE p.id = $1 LIMIT 1;
  `, [id]);
  return rows[0] || null;
}

// Elimina al paciente, salvo que tenga historia clínica (internaciones o cama ocupada)
async function eliminar(client, pacienteId) {
  const paciente = await client.query("SELECT id FROM pacientes WHERE id = $1 FOR UPDATE", [pacienteId]);
  if (paciente.rowCount === 0) return { error: 'Paciente inexistente' };

  const { rows } = await client.query(`
    SELECT (EXISTS (SELECT 1 FROM internaciones WHERE paciente_id = $1)
         OR EXISTS (SELECT 1 FROM camas WHERE paciente_id = $1)) AS tiene_historia
  `, [pacienteId]);
  if (rows[0].tiene_historia) {
    return { error: 'No se puede eliminar: el paciente tiene historia clínica (internaciones). Dé de alta o cancele la internación.' };
  }

  // Turnos y derivaciones se eliminan en cascada
  await client.query("DELETE FROM pacientes WHERE id = $1", [pacienteId]);
  return { ok: true };
}

async function buscarPorId(client, pacienteId) {
  const { rows } = await client.query('SELECT * FROM pacientes WHERE id = $1', [pacienteId]);
  return rows[0] || null;
}

// El email no distingue mayúsculas: Ana@Mail.com y ana@mail.com son la misma cuenta
async function buscarPorEmail(client, email) {
  const { rows } = await client.query('SELECT * FROM pacientes WHERE lower(email) = lower(trim($1))', [email]);
  return rows[0] || null;
}

async function existeEmail(client, email) {
  const { rowCount } = await client.query('SELECT 1 FROM pacientes WHERE lower(email) = lower(trim($1))', [email]);
  return rowCount > 0;
}

// Cuenta nueva desde el registro: la contraseña llega ya convertida en hash
async function registrar(client, { nombre, email, hash, telefono, sexo }) {
  await client.query(
    'INSERT INTO pacientes (nombre, email, password, telefono, sexo) VALUES ($1, lower(trim($2)), $3, $4, $5)',
    [nombre, email, hash, telefono, sexo]
  );
}

// Pacientes incompletos: se registraron solos y admisión todavía no cargó su DNI (los NN tienen su propio flujo)
async function contarIncompletos(client) {
  const { rows } = await client.query('SELECT count(*)::int AS n FROM pacientes WHERE dni IS NULL AND NOT es_nn');
  return rows[0].n;
}

async function listarNombres(client) {
  const { rows } = await client.query('SELECT id, nombre FROM pacientes ORDER BY nombre');
  return rows;
}

// Pacientes identificados que no ocupan una cama (los que se pueden internar)
async function listarSinCama(client) {
  const { rows } = await client.query(`
    SELECT id, nombre, dni, tipo_sangre, sexo, fecha_nacimiento,
      -- Motivo sugerido para la internación: la derivación sin internar o, si no hay, el turno confirmado
      COALESCE(
        (SELECT d.motivo_derivacion FROM derivaciones d
          WHERE d.paciente_id = pacientes.id
            AND NOT EXISTS (SELECT 1 FROM internaciones i WHERE i.derivacion_id = d.id)
          ORDER BY d.creado_en DESC, d.id DESC LIMIT 1),
        (SELECT t.motivo_turno FROM turnos t
          WHERE t.paciente_id = pacientes.id AND t.estado = 'pendiente'
          ORDER BY t.fecha_turno, t.id LIMIT 1)
      ) AS motivo_sugerido
    FROM pacientes
    WHERE NOT es_nn
      AND id NOT IN (SELECT paciente_id FROM camas WHERE paciente_id IS NOT NULL)
    ORDER BY nombre
  `);
  return rows;
}

// Convierte cadenas vacías en null para usarlas con COALESCE
const vacioANull = (v) => (typeof v === 'string' && v.trim() === '' ? null : v);

// Completa solo los datos que le faltan al paciente: no pisa los que ya tiene.
// El DNI no está acá: lo carga admisión cuando lo verifica
async function completarDatos(client, pacienteId, datos) {
  await client.query(
    `UPDATE pacientes SET
       tipo_sangre = COALESCE(tipo_sangre, $1),
       direccion = COALESCE(direccion, $2),
       contacto_emergencia = COALESCE(contacto_emergencia, $3),
       fecha_nacimiento = COALESCE(fecha_nacimiento, $4),
       obra_social = COALESCE(obra_social, $5),
       telefono = COALESCE(telefono, $6),
       sexo = COALESCE(sexo, $7)
     WHERE id = $8`,
    [
      datos.tipo_sangre, datos.direccion, datos.contacto_emergencia,
      datos.fecha_nacimiento, datos.obra_social, datos.telefono, datos.sexo
    ].map(vacioANull).concat(pacienteId)
  );
}

// Valida la edición que hace admisión. Devuelve { error } o { nombre, telefono, dni, medicoId, motivo }.
// El DNI vacío no borra el que ya tiene el paciente; su formato se revisa al guardarlo, solo si cambia
function validarEdicion(body) {
  const { nombre, telefono, dni } = body;
  const datos = { nombre: texto(nombre), telefono: texto(telefono) || null, dni: texto(dni).replace(/\./g, '') || null };

  if (datos.nombre.length < 2) return { error: 'El nombre es obligatorio.', campo: 'nombre' };
  if (datos.nombre.length > 100) return { error: 'El nombre admite hasta 100 caracteres.', campo: 'nombre' };
  if (datos.telefono && !TELEFONO.test(datos.telefono)) return { error: 'El teléfono debe tener entre 8 y 20 números.', campo: 'telefono' };
  const obra = leerObraSocial(body);
  if (obra.error) return obra;
  datos.obraSocial = obra.valor;
  return datos;
}

// Actualiza los datos del paciente (admisión no asigna camas ni derivaciones desde acá).
// Devuelve { noExiste }, { error } o { ok }
async function actualizarPaciente(client, pacienteId, datos) {
  const actual = await client.query('SELECT dni FROM pacientes WHERE id = $1 FOR UPDATE', [pacienteId]);
  if (!actual.rowCount) return { noExiste: true };
  if (datos.dni === actual.rows[0].dni) datos = { ...datos, dni: null };
  if (datos.dni && !DNI.test(datos.dni)) return { error: 'El DNI debe tener 7 u 8 números.', campo: 'dni' };
  if (datos.dni) {
    const otro = await client.query('SELECT 1 FROM pacientes WHERE dni = $1 AND id <> $2', [datos.dni, pacienteId]);
    if (otro.rowCount) return { error: 'Ese DNI ya está cargado en otro paciente.', campo: 'dni' };
  }

  await client.query(
    'UPDATE pacientes SET nombre = $1, telefono = $2, dni = COALESCE($3, dni), obra_social = $4 WHERE id = $5',
    [datos.nombre, datos.telefono, datos.dni, datos.obraSocial, pacienteId]
  );
  return { ok: true };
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

module.exports = {
  listar, listarAsignados, esAsignado, buscarParaEditar, eliminar, buscarPorId, buscarPorEmail, existeEmail, registrar, listarNombres, contarIncompletos, listarSinCama, completarDatos, validarEdicion, actualizarPaciente,
  validarContacto, actualizarContacto, obtenerPerfil, obtenerHistorial
};
