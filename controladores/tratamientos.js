const pool = require('../configuracion/conexionBD');
const tratamientos = require('../modelos/tratamientos');
const { volverAFicha: volver } = require('../utilidades/redirigir');

// Pedido de un estudio diagnóstico
async function solicitarEstudio(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  const datos = tratamientos.validarEstudio(req.body);
  if (datos.error) return volver(res, id, 'error', datos.error, datos.campo);

  try {
    const resultado = await pool.enTransaccion(client =>
      tratamientos.solicitarEstudio(client, id, req.session.usuario.id, datos));
    if (resultado.error) return volver(res, id, 'error', resultado.error, resultado.campo);
    volver(res, id, 'success', 'estudio_solicitado');
  } catch (err) {
    next(err);
  }
}

// Indicación de medicación
async function indicarMedicacion(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  const datos = tratamientos.validarMedicacion(req.body);
  if (datos.error) return volver(res, id, 'error', datos.error, datos.campo);

  try {
    const resultado = await pool.enTransaccion(client =>
      tratamientos.indicarMedicacion(client, id, req.session.usuario.id, datos));
    if (resultado.error) return volver(res, id, 'error', resultado.error, resultado.campo);
    volver(res, id, 'success', 'medicacion_indicada');
  } catch (err) {
    next(err);
  }
}

// Acciones sobre un estudio o una medicación existente: vuelven a la ficha de su internación
function accionSobre(exito, ejecutar) {
  return async (req, res, next) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return next();
    try {
      const resultado = await pool.enTransaccion(client => ejecutar(client, id, req.body));
      if (!resultado) return next();
      if (resultado.error) return volver(res, resultado.internacionId, 'error', resultado.error);
      volver(res, resultado.internacionId, 'success', exito);
    } catch (err) {
      next(err);
    }
  };
}

const cargarResultado = accionSobre('resultado_cargado', (client, id, body) => tratamientos.cargarResultado(client, id, body.resultado));
const cancelarEstudio = accionSobre('estudio_cancelado', (client, id) => tratamientos.cancelarEstudio(client, id));
const suspenderMedicacion = accionSobre('medicacion_suspendida', (client, id) => tratamientos.suspenderMedicacion(client, id));

module.exports = {
  solicitarEstudio,
  indicarMedicacion,
  cargarResultado,
  cancelarEstudio,
  suspenderMedicacion
};
