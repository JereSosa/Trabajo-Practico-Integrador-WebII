// Datos de demostración: las cuentas de prueba y la situación de cada paciente.
// Es la única fuente: la usa scripts/datos-demo.js para cargar la base y el panel "Developer" para mostrarlas.
// Todos los datos son inventados. Todas las cuentas usan la misma contraseña.

const CLAVE_DEMO = 'Hospital2026';

// El panel muestra contraseñas: solo se ve en la computadora local o si en Vercel se activa MODO_DEMO=1
const panelDemoVisible = (env = process.env) => env.MODO_DEMO === '1' || !env.VERCEL;

const personal = [
  { rol: 'admision', usuario: 'admision', nombre: 'Adriana Ferreyra' },
  { rol: 'enfermero', usuario: 'enfermero1', nombre: 'Elena Quiroga' },
  { rol: 'enfermero', usuario: 'enfermero2', nombre: 'Tomás Ledesma' },
  // Dos médicos por especialidad: el 1 atiende a la mañana y el 2 a la tarde
  ...[
    ['clinica', 'Clínica médica', 'Dr. Juan Pérez', 'Dra. Laura Gómez'],
    ['cardiologia', 'Cardiología', 'Dra. María López', 'Dr. Diego Fernández'],
    ['traumatologia', 'Traumatología', 'Dr. Carlos Ruiz', 'Dra. Sofía Molina'],
    ['pediatria', 'Pediatría', 'Dra. Ana Torres', 'Dr. Pablo Herrera'],
    ['ginecologia', 'Ginecología y obstetricia', 'Dra. Lucía Sánchez', 'Dra. Valeria Castro'],
    ['cirugia', 'Cirugía general', 'Dr. Martín Romero', 'Dra. Gabriela Díaz'],
    ['neumonologia', 'Neumonología', 'Dr. Ricardo Silva', 'Dra. Carolina Acosta'],
    ['urologia', 'Urología', 'Dr. Federico Ríos', 'Dra. Natalia Benítez']
  ].flatMap(([clave, especialidad, manana, tarde]) => [
    { rol: 'medico', usuario: `${clave}1`, nombre: manana, especialidad, franja: 'manana' },
    { rol: 'medico', usuario: `${clave}2`, nombre: tarde, especialidad, franja: 'tarde' }
  ])
].map(p => ({ ...p, email: `${p.usuario}@hospital.com` }));

// situacion: lo que se ve de cada paciente en el sistema (también se muestra en el panel)
const pacientes = [
  { n: 1, nombre: 'Roberto Aguirre', dni: '30111001', sexo: 'M', nacimiento: '1958-03-12', sangre: 'A+', obra: 'PAMI', situacion: 'Internado (Hab. 101) y con una internación anterior en el historial' },
  { n: 2, nombre: 'Marta Villalba', dni: '30111002', sexo: 'F', nacimiento: '1972-07-25', sangre: 'O+', obra: 'DOSEP', situacion: 'Internada (Hab. 102), primera vez, con controles y medicación' },
  { n: 3, nombre: 'Silvia Navarro', dni: '30111003', sexo: 'F', nacimiento: '1985-11-02', sangre: 'B+', obra: 'OSDE', situacion: 'Internada (Hab. 102) por derivación, con un estudio pendiente' },
  { n: 4, nombre: 'Jorge Medina', dni: '30111004', sexo: 'M', nacimiento: '1965-01-30', sangre: 'O-', obra: 'Swiss Medical', situacion: 'Con historial clínico; pidió un turno que admisión todavía no aceptó' },
  { n: 5, nombre: 'Claudia Ponce', dni: '30111005', sexo: 'F', nacimiento: '1990-09-14', sangre: 'A-', obra: 'Galeno', situacion: 'Con historial clínico; turno reservado esperando que el médico lo acepte' },
  { n: 6, nombre: 'Lucas Barrera', dni: '30111006', sexo: 'M', nacimiento: '1998-05-08', sangre: 'AB+', obra: 'Sancor Salud', situacion: 'Sin historial; turno confirmado' },
  { n: 7, nombre: 'Camila Rojas', dni: null, sexo: 'F', nacimiento: '2001-12-19', sangre: 'B-', obra: 'Particular (sin obra social)', situacion: 'Se registró sola y todavía no tiene DNI; pidió un turno' },
  { n: 8, nombre: 'Héctor Domínguez', dni: '30111008', sexo: 'M', nacimiento: '1950-06-03', sangre: 'A+', obra: 'PAMI', situacion: 'Con dos internaciones anteriores en el historial; sin turnos' },
  { n: 9, nombre: 'Paula Giménez', dni: '30111009', sexo: 'F', nacimiento: '1979-04-21', sangre: 'O+', obra: 'IOSFA', situacion: 'Sin historial ni turnos (para probar una admisión nueva)' },
  { n: 10, nombre: 'Andrés Cabrera', dni: '30111010', sexo: 'M', nacimiento: '1969-10-10', sangre: 'B+', obra: 'OSECAC', situacion: 'Ya lo atendieron y lo derivaron a Cardiología; espera cama' }
].map(p => ({ ...p, email: `paciente${p.n}@hospital.com` }));

module.exports = { CLAVE_DEMO, panelDemoVisible, personal, pacientes };
