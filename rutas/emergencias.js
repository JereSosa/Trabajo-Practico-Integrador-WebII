const express = require('express');
const pool = require('../configuracion/conexionBD');
const { soloAdmision } = require('../middlewares/auth');
const { asignarEmergencia } = require('../servicios/emergencias');

const router = express.Router();

//Emergencias (solo admisión)
router.get('/emergencia', soloAdmision, (req, res) => {
  res.render('admisiones/emergencia', { error: req.query.error });
});

// Procesar formulario de emergencia
router.post('/emergencia/asignar', soloAdmision, async (req, res, next) => {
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
});

module.exports = router;
