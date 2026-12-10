// Ayudas de formato compartidas por las vistas

const ZONA = 'America/Argentina/Buenos_Aires';

function formatearFecha(fecha) {
  return fecha ? new Date(fecha).toLocaleString('es-AR', { timeZone: ZONA, dateStyle: 'short', timeStyle: 'short' }) : '–';
}

module.exports = { ZONA, formatearFecha };
