const pool = require('../configuracion/conexionBD');
const habitaciones = require('../modelos/habitaciones');
const pacientes = require('../modelos/pacientes');

// Listar habitaciones, camas y pacientes disponibles
async function listar(req, res, next) {
  try {
    const { alas, camas } = await habitaciones.listarPorAla(pool);

    res.render('habitaciones/index', {
      alas,
      camas,
      pacientes_disponibles: await pacientes.listarSinCama(pool),
      showSidebar: true,
      success: req.query.success,
      nn: typeof req.query.nn === 'string' && /^NN-\d+$/.test(req.query.nn) ? req.query.nn : null,
      error: req.query.error
    });
  } catch (err) {
    next(err);
  }
}

// Crear habitación (la pide un fetch: responde el estado o { error })
async function crear(req, res, next) {
  const { ala_id, nombre } = req.body;
  try {
    const resultado = await habitaciones.crearHabitacion(pool, ala_id, nombre);
    if (resultado.error) return res.status(400).json({ error: resultado.error });
    res.sendStatus(201);
  } catch (err) {
    next(err);
  }
}

// Eliminar habitación
async function eliminar(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  try {
    const resultado = await pool.enTransaccion(client => habitaciones.eliminarHabitacion(client, id));
    if (resultado.error) return res.redirect('/habitaciones?error=' + encodeURIComponent(resultado.error));
    res.redirect('/habitaciones?success=habitacion_eliminada');
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listar,
  crear,
  eliminar
};
