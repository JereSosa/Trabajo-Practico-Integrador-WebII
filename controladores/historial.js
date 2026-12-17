const pool = require('../configuracion/conexionBD');
const historial = require('../modelos/historial');
const internaciones = require('../modelos/internaciones');
const tratamientos = require('../modelos/tratamientos');
const { formatearFecha, formatearDuracion } = require('../utilidades/formato');
const { TIPOS_ALTA, ORIGENES } = require('../utilidades/etiquetas');
const { armarHojas } = require('../utilidades/hojas');

const ayudas = { tiposAlta: TIPOS_ALTA, origenes: ORIGENES, formatearFecha, formatearDuracion };

// Listado de altas, con filtro opcional por nombre o DNI
async function listar(req, res, next) {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  try {
    const altas = await historial.listarAltas(pool, q);

    res.render('historial/index', { altas, q, ...ayudas, showSidebar: false });
  } catch (err) {
    next(err);
  }
}

// Detalle de un alta: quién, cuándo y dónde
async function detalle(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  try {
    const registro = await historial.obtenerAlta(pool, id);

    // Sin registro: sigue al 404 general
    if (!registro) return next();

    const internacionId = registro.internacion_id;
    // Lo registrado en la internación, en hojas por día (igual que la ficha en modo "ver")
    const hojas = armarHojas({
      fechaIngreso: registro.fecha_ingreso,
      enfermeria: await internaciones.listarEvaluacionesEnfermeria(pool, internacionId),
      medicas: await internaciones.listarEvaluacionesMedicas(pool, internacionId),
      estudios: await tratamientos.listarEstudios(pool, internacionId),
      medicaciones: await tratamientos.listarMedicaciones(pool, internacionId)
    });
    res.render('historial/detalle', {
      registro,
      hojas,
      tiposEstudio: tratamientos.TIPOS_ESTUDIO,
      estadosEstudio: tratamientos.ESTADOS_ESTUDIO,
      vias: tratamientos.VIAS,
      ...ayudas,
      showSidebar: false
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listar,
  detalle
};
