const express = require('express');
const pool = require('../configuracion/conexionBD');
const { asignarEmergencia } = require('../servicios/emergencias');

const router = express.Router();

//Emergencias
router.get('/emergencia', (req, res) => {
  res.render('admisiones/emergencia', { error: req.query.error });
});

// Procesar formulario de emergencia
router.post('/emergencia/asignar', async (req, res, next) => {
  const sexo = req.body.sexo;
  const motivo = (req.body.motivo || '').trim();
  const SIN_CAMAS = '/emergencia?error=No hay camas de emergencia disponibles';

  if (sexo !== 'M' && sexo !== 'F') return res.redirect('/emergencia?error=Sexo inválido');
  if (!motivo) return res.redirect('/emergencia?error=Indique el motivo de la emergencia');

  // Si quien registra es personal con sesión, queda como quien ingresó al paciente
  const usuario = req.session.usuario;
  const medicoId = usuario && usuario.rol !== 'paciente' ? usuario.id : null;

  try {
    // Paciente NN, internación, emergencia y cama se guardan juntos o no se guarda nada
    const resultado = await pool.enTransaccion(client =>
      asignarEmergencia(client, { motivo, sexo, medicoId })
    );

    if (!resultado) return res.redirect(SIN_CAMAS);

    // /habitaciones es solo para médicos; el resto vuelve al inicio con el mismo aviso
    const destino = medicoId ? '/habitaciones' : '/inicio';
    res.redirect(destino + '?success=emergencia&nn=' + encodeURIComponent(resultado.nombre));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
