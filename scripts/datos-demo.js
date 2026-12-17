// Borra TODOS los datos de la base y carga los de demostración (las cuentas están en utilidades/demo.js).
// No toca la estructura ni las migraciones aplicadas. Hace falta tener aplicadas todas las migraciones.
//
// Uso:
//   node scripts/datos-demo.js                          -> desarrollo (DATABASE_URL)
//   node scripts/datos-demo.js --produccion             -> SIMULACRO sobre DATABASE_URL_PRODUCCION (no borra nada)
//   node scripts/datos-demo.js --produccion --confirmar -> borra y carga en producción
const bcrypt = require('bcryptjs');
const { Client } = require('pg');
const opcionSsl = require('../configuracion/ssl');
const demo = require('../utilidades/demo');
const { horasDeFranja, esDiaHabil } = require('../modelos/horarios');
require('dotenv').config();

const args = process.argv.slice(2);
const produccion = args.includes('--produccion');
const simulacro = produccion && !args.includes('--confirmar');
const variable = produccion ? 'DATABASE_URL_PRODUCCION' : 'DATABASE_URL';
const url = process.env[variable];
if (!url) {
  console.error(`Falta la variable ${variable} en el entorno (.env).`);
  process.exit(1);
}

// ---------------------------------------------------------------------
// Fechas en hora de Argentina, relativas a hoy
// ---------------------------------------------------------------------
const ZONA = 'America/Argentina/Buenos_Aires';
const hoy = new Date().toLocaleString('sv-SE', { timeZone: ZONA }).slice(0, 10);
const sumarDias = (fecha, dias) => {
  const d = new Date(fecha + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};
// 'AAAA-MM-DD' + 'HH:MM' -> instante con la zona de Argentina
const momento = (fecha, hora) => `${fecha}T${hora}:00-03:00`;
const haceDias = (dias, hora = '10:00') => momento(sumarDias(hoy, -dias), hora);

// Día hábil a partir de `desde` días (hacia adelante o hacia atrás)
function diaHabil(desde, paso = 1) {
  let fecha = sumarDias(hoy, desde);
  while (!esDiaHabil(fecha)) fecha = sumarDias(fecha, paso);
  return fecha;
}

// ---------------------------------------------------------------------
// Carga
// ---------------------------------------------------------------------
async function insertar(client, tabla, datos) {
  const columnas = Object.keys(datos);
  const { rows } = await client.query(
    `INSERT INTO ${tabla} (${columnas.join(', ')}) VALUES (${columnas.map((_, i) => '$' + (i + 1)).join(', ')}) RETURNING *`,
    Object.values(datos)
  );
  return rows[0];
}

async function cargar(client) {
  const tablas = (await client.query(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> 'migraciones_aplicadas'
  `)).rows.map(r => r.table_name);
  await client.query(`TRUNCATE ${tablas.join(', ')} RESTART IDENTITY CASCADE`);

  const hash = await bcrypt.hash(demo.CLAVE_DEMO, 10);

  // Personal
  const staff = {};
  for (const p of demo.personal) {
    staff[p.usuario] = await insertar(client, 'medicos', {
      nombre: p.nombre, usuario: p.usuario, email: p.email, password: hash,
      rol: p.rol, especialidad: p.especialidad || null, franja: p.franja || null
    });
  }
  const adm = staff.admision.id, enf1 = staff.enfermero1.id, enf2 = staff.enfermero2.id;
  const med = (usuario) => staff[usuario].id;

  // Pacientes
  const pac = {};
  for (const p of demo.pacientes) {
    pac[p.n] = await insertar(client, 'pacientes', {
      nombre: p.nombre, email: p.email, password: hash, dni: p.dni, sexo: p.sexo,
      fecha_nacimiento: p.nacimiento, tipo_sangre: p.sangre, obra_social: p.obra,
      direccion: `Calle Demo ${100 + p.n}, San Luis`, telefono: `26644000${String(p.n).padStart(2, '0')}`,
      contacto_emergencia: `26645000${String(p.n).padStart(2, '0')}`
    });
  }

  // Alas, habitaciones y camas
  const camas = {};
  for (const [ala, habitaciones] of [
    ['Emergencias', ['Sala de emergencias']],
    ['Clínica médica', ['Habitación 101', 'Habitación 102', 'Habitación 103']],
    ['Cirugía', ['Habitación 201', 'Habitación 202']]
  ]) {
    const a = await insertar(client, 'alas', { nombre: ala });
    for (const nombre of habitaciones) {
      const h = await insertar(client, 'habitaciones', { ala_id: a.id, nombre });
      camas[nombre] = [];
      for (let i = 0; i < 2; i++) camas[nombre].push(await insertar(client, 'camas', { habitacion_id: h.id, estado: 'libre_higienizada' }));
    }
  }
  // Una cama recién liberada, esperando limpieza
  await client.query("UPDATE camas SET estado = 'higienizando' WHERE id = $1", [camas['Habitación 201'][1].id]);

  const ocupar = async (paciente, cama) => client.query(
    "UPDATE camas SET estado = 'ocupada', paciente_id = $1, sexo = $2 WHERE id = $3", [paciente.id, paciente.sexo, cama.id]);

  // Internación con sus registros; si viene `alta`, queda cerrada en el historial clínico
  async function internacion(paciente, { cama, desde, hasta, motivo, origen = 'admision', derivacionId = null, enfermeria = [], medicas = [], medicacion = [], estudios = [], alta = null }) {
    const i = await insertar(client, 'internaciones', {
      paciente_id: paciente.id, habitacion_id: cama.habitacion_id, cama_id: cama.id, motivo, origen,
      derivacion_id: derivacionId, medico_ingreso_id: adm, fecha_ingreso: haceDias(desde, '09:30'),
      estado: alta ? 'alta' : 'activa', fecha_egreso: alta ? haceDias(hasta, '12:00') : null
    });
    for (const [dias, hora, sis, dia, fc, fr, temp, sat, sintomas, porEnf2] of enfermeria) {
      await insertar(client, 'evaluaciones_enfermeria', {
        internacion_id: i.id, registrado_por: porEnf2 ? enf2 : enf1, fecha: haceDias(dias, hora),
        presion_sistolica: sis, presion_diastolica: dia, frecuencia_cardiaca: fc, frecuencia_respiratoria: fr,
        temperatura: temp, saturacion_oxigeno: sat, sintomas, aspecto_general: 'Lúcido y orientado', plan_cuidados: 'Control de signos vitales cada 4 horas'
      });
    }
    for (const [dias, hora, medico, diagnostico, plan] of medicas) {
      await insertar(client, 'evaluaciones_medicas', { internacion_id: i.id, medico_id: med(medico), fecha: haceDias(dias, hora), diagnostico, plan_tratamiento: plan });
    }
    for (const [dias, medico, medicamento, dosis, via, frecuencia, suspendida] of medicacion) {
      await insertar(client, 'medicaciones', { internacion_id: i.id, indicada_por: med(medico), desde: haceDias(dias, '11:00'), medicamento, dosis, via, frecuencia, suspendida: !!suspendida });
    }
    for (const [dias, medico, tipo, descripcion, resultado] of estudios) {
      await insertar(client, 'estudios', {
        internacion_id: i.id, solicitado_por: med(medico), solicitado_en: haceDias(dias, '11:30'), tipo, descripcion,
        estado: resultado ? 'realizado' : 'solicitado', resultado: resultado || null, realizado_en: resultado ? haceDias(dias, '17:00') : null
      });
    }
    if (alta) {
      await insertar(client, 'historial_clinico', {
        internacion_id: i.id, medico_alta_id: med(alta.medico), fecha_alta: haceDias(hasta, '12:00'), tipo_alta: 'medica',
        diagnostico_final: alta.diagnostico, indicaciones: alta.indicaciones, receta: alta.receta || null, seguimiento: alta.seguimiento || null
      });
    }
    return i;
  }

  // Historial (internaciones anteriores, ya con alta)
  const h103 = camas['Habitación 103'][0], h201 = camas['Habitación 201'][0], h202 = camas['Habitación 202'][0];
  await internacion(pac[1], { cama: h103, desde: 240, hasta: 236, motivo: 'Dolor torácico en estudio', enfermeria: [[240, '10:00', 150, 95, 92, 20, 36.8, 96, 'Dolor torácico']], medicas: [[240, '12:00', 'cardiologia1', 'Angina de pecho estable', 'Reposo, control con electrocardiograma']], alta: { medico: 'cardiologia1', diagnostico: 'Angina de pecho estable', indicaciones: 'Dieta hiposódica y caminatas cortas', receta: 'Aspirina 100 mg una vez al día', seguimiento: 'Control con Cardiología en 30 días' } });
  await internacion(pac[4], { cama: h201, desde: 120, hasta: 115, motivo: 'Caída con dolor de cadera', enfermeria: [[120, '11:00', 135, 85, 88, 18, 36.5, 97, 'Dolor']], medicas: [[120, '13:00', 'traumatologia1', 'Fractura de cadera derecha', 'Cirugía programada']], estudios: [[120, 'traumatologia1', 'radiografia', 'Radiografía de cadera', 'Fractura de cuello femoral derecho']], alta: { medico: 'traumatologia1', diagnostico: 'Fractura de cadera operada', indicaciones: 'Kinesiología tres veces por semana', receta: 'Ibuprofeno 400 mg cada 8 horas por 7 días', seguimiento: 'Control con Traumatología en 15 días' } });
  await internacion(pac[5], { cama: h202, desde: 60, hasta: 58, motivo: 'Dolor abdominal', medicas: [[60, '10:30', 'ginecologia1', 'Quiste de ovario', 'Ecografía y analgesia']], estudios: [[60, 'ginecologia1', 'ecografia', 'Ecografía ginecológica', 'Quiste simple de 3 cm en ovario izquierdo']], alta: { medico: 'ginecologia1', diagnostico: 'Quiste de ovario simple', indicaciones: 'Control ecográfico en 3 meses', seguimiento: 'Control con Ginecología' } });
  await internacion(pac[8], { cama: h103, desde: 400, hasta: 393, motivo: 'Falta de aire', enfermeria: [[400, '09:00', 140, 80, 105, 28, 37.2, 88, 'Falta de aire, tos']], medicas: [[400, '11:00', 'neumonologia1', 'EPOC reagudizado', 'Broncodilatadores y oxígeno']], medicacion: [[400, 'neumonologia1', 'Salbutamol', '2 puff', 'inhalatoria', 'Cada 6 horas']], alta: { medico: 'neumonologia1', diagnostico: 'EPOC reagudizado', indicaciones: 'No fumar, vacunación antigripal', receta: 'Salbutamol inhalador', seguimiento: 'Control con Neumonología en 1 mes' } });
  await internacion(pac[8], { cama: h201, desde: 90, hasta: 87, motivo: 'Hernia inguinal', medicas: [[90, '10:00', 'cirugia1', 'Hernia inguinal derecha', 'Cirugía programada']], alta: { medico: 'cirugia1', diagnostico: 'Hernioplastia inguinal sin complicaciones', indicaciones: 'No levantar peso por 30 días', receta: 'Paracetamol 1 g cada 8 horas si hay dolor', seguimiento: 'Control con Cirugía en 10 días' } });

  // Internados ahora
  await internacion(pac[1], {
    cama: camas['Habitación 101'][0], desde: 2, motivo: 'Fiebre y tos con catarro',
    enfermeria: [[2, '10:00', 130, 80, 98, 22, 38.4, 93, 'Fiebre, tos'], [1, '08:00', 125, 78, 90, 20, 37.6, 95, 'Tos', true], [0, '08:00', 120, 75, 84, 18, 36.9, 96, 'Tos leve']],
    medicas: [[2, '12:00', 'neumonologia1', 'Neumonía adquirida en la comunidad', 'Antibiótico intravenoso y control de saturación'], [1, '11:00', 'clinica1', 'Neumonía con buena evolución', 'Continuar antibiótico']],
    medicacion: [[2, 'neumonologia1', 'Ceftriaxona', '1 g', 'intravenosa', 'Cada 24 horas'], [2, 'neumonologia1', 'Paracetamol', '1 g', 'oral', 'Cada 8 horas si hay fiebre', true]],
    estudios: [[2, 'neumonologia1', 'radiografia', 'Radiografía de tórax', 'Infiltrado en base pulmonar derecha']]
  });
  await ocupar(pac[1], camas['Habitación 101'][0]);
  await internacion(pac[2], {
    cama: camas['Habitación 102'][0], desde: 1, motivo: 'Presión alta y dolor de cabeza',
    enfermeria: [[1, '09:00', 180, 110, 95, 18, 36.6, 98, 'Cefalea'], [0, '09:00', 145, 92, 82, 16, 36.5, 98, 'Sin síntomas', true]],
    medicas: [[1, '10:30', 'cardiologia2', 'Hipertensión arterial descompensada', 'Ajuste de medicación y control de presión']],
    medicacion: [[1, 'cardiologia2', 'Enalapril', '10 mg', 'oral', 'Cada 12 horas']],
    estudios: [[1, 'cardiologia2', 'electrocardiograma', 'Electrocardiograma', 'Ritmo sinusal, sin alteraciones agudas']]
  });
  await ocupar(pac[2], camas['Habitación 102'][0]);
  const derivacion3 = await insertar(client, 'derivaciones', { paciente_id: pac[3].id, medico_id: med('clinica2'), motivo_derivacion: 'Dolor abdominal en el lado derecho, posible vesícula', especialidad_derivacion: 'Cirugía general', creado_en: haceDias(1, '16:00') });
  await internacion(pac[3], {
    cama: camas['Habitación 102'][1], desde: 1, motivo: derivacion3.motivo_derivacion, origen: 'derivacion', derivacionId: derivacion3.id,
    enfermeria: [[1, '18:00', 120, 70, 88, 18, 37.8, 97, 'Dolor abdominal, náuseas']],
    medicas: [[0, '09:00', 'cirugia2', 'Colecistitis aguda probable', 'Ayuno, hidratación y ecografía']],
    medicacion: [[1, 'cirugia2', 'Solución fisiológica', '1500 ml', 'intravenosa', 'Cada 24 horas']],
    estudios: [[1, 'cirugia2', 'laboratorio', 'Hemograma y hepatograma', 'Leucocitosis leve, bilirrubina normal'], [0, 'cirugia2', 'ecografia', 'Ecografía abdominal', null]]
  });
  await ocupar(pac[3], camas['Habitación 102'][1]);

  // Antecedentes
  for (const [n, datos] of [
    [1, { enfermedades_previas: 'Hipertensión arterial', medicacion_habitual: 'Aspirina 100 mg', alergias: 'Ninguna conocida' }],
    [2, { enfermedades_previas: 'Hipertensión arterial', alergias: 'Penicilina', antecedentes_familiares: 'Padre con infarto' }],
    [4, { cirugias: 'Cadera derecha', alergias: 'Ninguna conocida' }],
    [5, { alergias: 'Ibuprofeno' }],
    [8, { enfermedades_previas: 'EPOC, ex fumador', cirugias: 'Hernia inguinal', medicacion_habitual: 'Salbutamol inhalador' }]
  ]) await insertar(client, 'antecedentes', { paciente_id: pac[n].id, actualizado_por: enf1, ...datos });

  // Turnos: cada uno en un horario libre de la franja de su médico
  const slot = (usuario, dias, indice) => momento(diaHabil(dias, dias < 0 ? -1 : 1), horasDeFranja(staff[usuario].franja)[indice]);
  const turno = (n, usuario, especialidad, motivo, estado, fechaTurno, extra = {}) => insertar(client, 'turnos', {
    paciente_id: pac[n].id, medico_id: med(usuario), especialidad, motivo_turno: motivo, estado, fecha_turno: fechaTurno,
    ...(estado === 'solicitado' ? {} : { aceptado_por: adm, aceptado_en: haceDias(1, '09:00') }), ...extra
  });
  await turno(4, 'traumatologia1', 'Traumatología', 'Dolor en la rodilla izquierda', 'solicitado', slot('traumatologia1', 3, 2));
  await turno(5, 'ginecologia2', 'Ginecología y obstetricia', 'Control ecográfico del quiste', 'reservado', slot('ginecologia2', 4, 3));
  await turno(6, 'clinica1', 'Clínica médica', 'Control anual', 'pendiente', slot('clinica1', 2, 4));
  await turno(7, 'clinica2', 'Clínica médica', 'Certificado de aptitud física', 'solicitado', slot('clinica2', 5, 1));
  await turno(10, 'cardiologia1', 'Cardiología', 'Falta de aire al caminar', 'atendido', slot('cardiologia1', -3, 2), { atendido_en: momento(diaHabil(-3, -1), '09:30') });
  await insertar(client, 'derivaciones', { paciente_id: pac[10].id, medico_id: med('cardiologia1'), motivo_derivacion: 'Insuficiencia cardíaca, requiere internación para compensar', especialidad_derivacion: 'Cardiología', creado_en: momento(diaHabil(-3, -1), '09:40') });

  const cuenta = async (t) => (await client.query(`SELECT count(*)::int n FROM ${t}`)).rows[0].n;
  const resumen = {};
  for (const t of ['medicos', 'pacientes', 'camas', 'internaciones', 'historial_clinico', 'turnos', 'derivaciones']) resumen[t] = await cuenta(t);
  return resumen;
}

async function main() {
  const client = new Client({ connectionString: url, ssl: opcionSsl(url) });
  await client.connect();
  const destino = new URL(url).hostname.split('.')[0];
  console.log(`Destino: ${destino} (${produccion ? 'PRODUCCIÓN' : 'desarrollo'})${simulacro ? ' - SIMULACRO, no se borra nada' : ''}`);
  try {
    const franja = await client.query("SELECT 1 FROM information_schema.columns WHERE table_name = 'medicos' AND column_name = 'franja'");
    if (!franja.rowCount) throw new Error('Falta aplicar las migraciones (medicos.franja no existe): corré primero scripts/migrar.js');
    await client.query('BEGIN');
    const resumen = await cargar(client);
    // En simulacro se carga dentro de la transacción para comprobar que funciona y se deshace
    await client.query(simulacro ? 'ROLLBACK' : 'COMMIT');
    console.log(simulacro ? 'Simulacro OK (se deshizo). Se cargaría:' : 'Datos de demostración cargados:', resumen);
    if (simulacro) console.log('Para aplicarlo: node scripts/datos-demo.js --produccion --confirmar');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('No se cargó nada:', err.message);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}

main();
