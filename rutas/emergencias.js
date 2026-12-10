const express = require('express');
const pool = require('../configuracion/conexionBD');

const router = express.Router();

//Emergencias
router.get('/emergencia', (req, res) => {
  res.render('admisiones/emergencia', { error: req.query.error });
});

// Procesar formulario de emergencia
router.post('/emergencia/asignar', async (req, res) => {
  const { motivo, sexo } = req.body;
  const SIN_CAMAS = '/emergencia?error=No hay camas de emergencia disponibles';

  if (sexo !== 'M' && sexo !== 'F') return res.redirect('/emergencia?error=Sexo inválido');

  try {
    // Selección, registro y ocupación de la cama en una sola transacción
    const camaId = await pool.enTransaccion(async (client) => {
      // Cama libre e higienizada en Emergencias del mismo sexo (o sin sexo asignado).
      // FOR UPDATE SKIP LOCKED evita que dos pedidos simultáneos tomen la misma cama.
      const result = await client.query(`
        SELECT camas.id
        FROM camas
        JOIN habitaciones ON habitaciones.id = camas.habitacion_id
        JOIN alas ON alas.id = habitaciones.ala_id
        WHERE alas.nombre ILIKE 'Emergencias'
          AND camas.estado = 'libre_higienizada'
          AND (camas.sexo IS NULL OR camas.sexo = $1)
        ORDER BY camas.id
        LIMIT 1
        FOR UPDATE OF camas SKIP LOCKED
      `, [sexo]);

      if (result.rows.length === 0) return null;
      const id = result.rows[0].id;

      await client.query(
        'INSERT INTO emergencias (motivo, sexo, cama_id) VALUES ($1, $2, $3)',
        [motivo, sexo, id]
      );
      await client.query(
        "UPDATE camas SET estado = 'ocupada', sexo = $1 WHERE id = $2",
        [sexo, id]
      );
      return id;
    });

    if (!camaId) return res.redirect(SIN_CAMAS);

    res.redirect('/habitaciones?emergencia_ok=1');
  } catch (err) {
    console.error("Error al registrar emergencia:", err);
    res.status(500).send("Error al asignar cama de emergencia.");
  }
});

module.exports = router;
