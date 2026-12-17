// Arma las "hojas por día" de una internación: todo lo registrado, agrupado por el día en que pasó
const { ZONA } = require('./formato');

// Día calendario en la zona del hospital, como "2026-12-15"
const diaDe = (fecha) => new Date(fecha).toLocaleDateString('en-CA', { timeZone: ZONA });
const horaDe = (fecha) => new Date(fecha).toLocaleTimeString('es-AR', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const titulo = (fecha) => new Date(fecha).toLocaleDateString('es-AR', { timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

function armarHojas({ fechaIngreso, enfermeria = [], medicas = [], estudios = [], medicaciones = [] }) {
  const hojas = new Map();
  const hoja = (fecha) => {
    const clave = diaDe(fecha);
    if (!hojas.has(clave)) hojas.set(clave, { clave, titulo: titulo(fecha), enfermeria: [], medicas: [], estudios: [], medicacion: [] });
    return hojas.get(clave);
  };
  const ordenar = (lista) => lista.sort((a, b) => new Date(a.fecha) - new Date(b.fecha));

  for (const e of enfermeria) hoja(e.fecha).enfermeria.push({ ...e, hora: horaDe(e.fecha) });
  for (const e of medicas) hoja(e.fecha).medicas.push({ ...e, hora: horaDe(e.fecha) });
  for (const e of estudios) {
    hoja(e.solicitado_en).estudios.push({ evento: 'solicitado', estudio: e, fecha: e.solicitado_en, hora: horaDe(e.solicitado_en) });
    if (e.realizado_en) hoja(e.realizado_en).estudios.push({ evento: 'resultado', estudio: e, fecha: e.realizado_en, hora: horaDe(e.realizado_en) });
  }
  for (const m of medicaciones) {
    hoja(m.desde).medicacion.push({ evento: 'indicada', medicacion: m, fecha: m.desde, hora: horaDe(m.desde) });
    if (m.suspendida && m.hasta) hoja(m.hasta).medicacion.push({ evento: 'suspendida', medicacion: m, fecha: m.hasta, hora: horaDe(m.hasta) });
  }

  // Día de internación: el del ingreso es el día 1
  const inicio = fechaIngreso ? Date.parse(diaDe(fechaIngreso)) : null;
  return [...hojas.values()]
    .map((h) => {
      ordenar(h.enfermeria); ordenar(h.medicas); ordenar(h.estudios); ordenar(h.medicacion);
      const dia = inicio === null ? null : Math.round((Date.parse(h.clave) - inicio) / 864e5) + 1;
      return { ...h, dia, hoy: h.clave === diaDe(new Date()) };
    })
    .sort((a, b) => b.clave.localeCompare(a.clave));
}

module.exports = { armarHojas, diaDe };
