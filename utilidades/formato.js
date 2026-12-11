// Ayudas de formato compartidas por las vistas

const ZONA = 'America/Argentina/Buenos_Aires';

function formatearFecha(fecha) {
  return fecha ? new Date(fecha).toLocaleString('es-AR', { timeZone: ZONA, dateStyle: 'short', timeStyle: 'short' }) : '–';
}

// Duración de la estadía: "2 d 5 h 10 min"
function formatearDuracion(segundos) {
  if (segundos === null || segundos === undefined) return '–';
  const minutos = Math.max(0, Math.floor(Number(segundos) / 60));
  const dias = Math.floor(minutos / 1440);
  const horas = Math.floor((minutos % 1440) / 60);
  const partes = [];
  if (dias) partes.push(`${dias} d`);
  if (dias || horas) partes.push(`${horas} h`);
  partes.push(`${minutos % 60} min`);
  return partes.join(' ');
}

// Edad en años cumplidos, o null si no hay fecha de nacimiento
function calcularEdad(fecha) {
  if (!fecha) return null;
  const f = new Date(fecha);
  const hoy = new Date();
  let edad = hoy.getFullYear() - f.getFullYear();
  if (hoy.getMonth() < f.getMonth() || (hoy.getMonth() === f.getMonth() && hoy.getDate() < f.getDate())) edad--;
  return edad;
}

module.exports = { ZONA, formatearFecha, formatearDuracion, calcularEdad };
