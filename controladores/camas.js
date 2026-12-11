const pool = require('../configuracion/conexionBD');
const altas = require('../modelos/altas');
const camas = require('../modelos/camas');

// Vuelve a la pantalla de camas con un aviso de error
const volverConError = (res, mensaje) => res.redirect('/habitaciones?error=' + encodeURIComponent(mensaje));

// Crear cama (la pide un fetch: responde solo el estado)
async function crear(req, res, next) {
  try {
    const resultado = await camas.crear(pool, req.body.habitacion_id);
    if (resultado.error) return res.status(409).send(resultado.error);
    res.sendStatus(201);
  } catch (err) {
    next(err);
  }
}

// Dar de alta al paciente de una cama (cierra la internación y registra el historial clínico)
async function darDeAlta(req, res, next) {
  const camaId = Number(req.params.id);
  if (!Number.isInteger(camaId)) return volverConError(res, 'La cama no existe.');

  const { tipo_alta, diagnostico_final, indicaciones, receta, seguimiento } = req.body;
  try {
    const resultado = await pool.enTransaccion(client => altas.darDeAlta(client, {
      camaId,
      medicoId: req.session.usuario.id,
      tipoAlta: tipo_alta,
      diagnostico: diagnostico_final,
      indicaciones,
      receta,
      seguimiento
    }));

    if (resultado.error) return volverConError(res, resultado.error);
    res.redirect('/habitaciones?success=alta');
  } catch (err) {
    next(err);
  }
}

// Eliminar cama
async function eliminar(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  try {
    const resultado = await pool.enTransaccion(client => camas.eliminar(client, id));
    if (resultado.error) return volverConError(res, resultado.error);
    res.redirect('/habitaciones?success=cama_eliminada');
  } catch (err) {
    next(err);
  }
}

module.exports = {
  crear,
  darDeAlta,
  eliminar
};
