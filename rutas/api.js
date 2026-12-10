const express = require('express');
const pool = require('../configuracion/conexionBD');
const { soloDoctor } = require('../middlewares/auth');

const router = express.Router();

//API Pacientes con internación activa por ala
router.get("/api/pacientes-con-turno", soloDoctor, async (req, res) => {
  const { ala } = req.query;

  try {
    const { rows } = await pool.query(`
      SELECT p.id, p.nombre, p.dni
      FROM internaciones i
      JOIN pacientes p ON p.id = i.paciente_id
      JOIN habitaciones h ON h.id = i.habitacion_id
      JOIN alas a ON a.id = h.ala_id
      WHERE a.nombre = $1
        AND i.fecha_egreso IS NULL
      ORDER BY p.nombre
    `, [ala]);

    res.json(rows);
  } catch (err) {
    console.error("Error en /api/pacientes-con-turno:", err);
    res.status(500).json([]);
  }
});

// Test de conexión a la base de datos
router.get("/test-db", soloDoctor, async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT NOW()");
    res.send(`Conexión OK! Fecha actual: ${rows[0].now}`);
  } catch (err) {
    console.error("Error en conexión:", err);
    res.status(500).send("Error en la conexión a la base de datos");
  }
});

module.exports = router;
