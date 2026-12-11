const pool = require('../configuracion/conexionBD');
const { asignarEmergencia } = require('../modelos/emergencias');

//Emergencias (solo admisión)
function formulario(req, res) {
  res.render('admisiones/emergencia', { error: req.query.error });
}

// Procesar formulario de emergencia
async function asignar(req, res, next) {
  const sexo = req.body.sexo;
  const motivo = (req.body.motivo || '').trim();
  const SIN_CAMAS = '/emergencia?error=No hay camas de emergencia disponibles';

  if (sexo !== 'M' && sexo !== 'F') return res.redirect('/emergencia?error=Sexo inválido');
  if (!motivo) return res.redirect('/emergencia?error=Indique el motivo de la emergencia');

  // Quien registra la emergencia queda como quien ingresó al paciente
  const medicoId = req.session.usuario.id;

  try {
    // Paciente NN, internación, emergencia y cama se guardan juntos o no se guarda nada
    const resultado = await pool.enTransaccion(client =>
      asignarEmergencia(client, { motivo, sexo, medicoId })
    );

    if (!resultado) return res.redirect(SIN_CAMAS);

    res.redirect('/habitaciones?success=emergencia&nn=' + encodeURIComponent(resultado.nombre));
  } catch (err) {
    next(err);
  }
}

module.exports = {
  formulario,
  asignar
};
