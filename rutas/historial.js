const express = require('express');
const pool = require('../configuracion/conexionBD');
const { soloMedico } = require('../middlewares/auth');
const internaciones = require('../servicios/internaciones');
const tratamientos = require('../servicios/tratamientos');

const router = express.Router();

const TIPOS_ALTA = {
  medica: 'Alta médica',
  voluntaria: 'Alta voluntaria',
  derivacion_externa: 'Derivación a otro centro',
  fallecimiento: 'Fallecimiento'
};

const ORIGENES = {
  turno: 'Turno',
  derivacion: 'Derivación médica',
  emergencia: 'Emergencia',
  admision: 'Admisión'
};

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

const ayudas = { tiposAlta: TIPOS_ALTA, origenes: ORIGENES, formatearFecha, formatearDuracion };

// Listado de altas, con filtro opcional por nombre o DNI
router.get('/historial', soloMedico, async (req, res, next) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  try {
    const { rows: altas } = await pool.query(`
      SELECT id, paciente_nombre, dni, es_nn, fecha_ingreso, fecha_alta, tipo_alta, medico_alta, ala, habitacion
      FROM vista_historial_clinico
      WHERE $1 = '' OR paciente_nombre ILIKE '%' || $1 || '%' OR dni ILIKE '%' || $1 || '%'
      ORDER BY fecha_alta DESC, id DESC
    `, [q]);

    res.render('historial/index', { altas, q, ...ayudas, showSidebar: false });
  } catch (err) {
    next(err);
  }
});

// Detalle de un alta: quién, cuándo y dónde
router.get('/historial/:id', soloMedico, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  try {
    const { rows } = await pool.query(`
      SELECT *, EXTRACT(EPOCH FROM (fecha_egreso - fecha_ingreso))::bigint AS segundos_estadia
      FROM vista_historial_clinico
      WHERE id = $1
    `, [id]);

    // Sin registro: sigue al 404 general
    if (!rows[0]) return next();

    const internacionId = rows[0].internacion_id;
    res.render('historial/detalle', {
      registro: rows[0],
      evaluacionesEnfermeria: await internaciones.listarEvaluacionesEnfermeria(pool, internacionId),
      evaluacionesMedicas: await internaciones.listarEvaluacionesMedicas(pool, internacionId),
      estudios: await tratamientos.listarEstudios(pool, internacionId),
      medicaciones: await tratamientos.listarMedicaciones(pool, internacionId),
      tiposEstudio: tratamientos.TIPOS_ESTUDIO,
      estadosEstudio: tratamientos.ESTADOS_ESTUDIO,
      vias: tratamientos.VIAS,
      ...ayudas,
      showSidebar: false
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
