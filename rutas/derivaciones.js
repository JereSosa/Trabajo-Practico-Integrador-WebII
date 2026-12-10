const express = require('express');
const pool = require('../configuracion/conexionBD');
const { soloMedico } = require('../middlewares/auth');

const router = express.Router();

//Derivación médica 
router.get("/derivacion", soloMedico, async (req, res, next) => {
  try {
    await pool.query("SET client_encoding = 'UTF8';");
    const { rows: pacientes } = await pool.query(
      "SELECT id, nombre FROM pacientes ORDER BY nombre"
    );
    const { rows: medicos } = await pool.query(
      "SELECT id, nombre FROM medicos WHERE rol = 'medico' ORDER BY nombre"
    );
    res.render("admisiones/derivacion", { pacientes, medicos });
  } catch (err) {
    next(err);
  }
});

router.post('/derivacion-nuevo', soloMedico, async (req, res, next) => {
  const { paciente_id, medico_id, motivo_derivacion, especialidad_derivacion } = req.body;

  try {
    // Actualizar o insertar la derivación
    const existente = await pool.query(`
      SELECT id FROM derivaciones WHERE paciente_id = $1
    `, [paciente_id]);

    if (existente.rowCount > 0) {
      await pool.query(`
        UPDATE derivaciones 
        SET medico_id = $1, motivo_derivacion = $2, especialidad_derivacion = $3, creado_en = NOW()
        WHERE paciente_id = $4
      `, [medico_id, motivo_derivacion, especialidad_derivacion, paciente_id]);
    } else {
      await pool.query(`
        INSERT INTO derivaciones (paciente_id, medico_id, motivo_derivacion, especialidad_derivacion, creado_en)
        VALUES ($1, $2, $3, $4, NOW())
      `, [paciente_id, medico_id, motivo_derivacion, especialidad_derivacion]);
    }

    // Además, actualizar el último turno con el nuevo motivo derivado
    await pool.query(`
      UPDATE turnos SET motivo_turno = $1, fecha = NOW()
      WHERE id = (
        SELECT id FROM turnos WHERE paciente_id = $2 AND estado = 'pendiente'
        ORDER BY fecha DESC, id DESC LIMIT 1
      )
    `, [motivo_derivacion, paciente_id]);

    res.sendStatus(200);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
