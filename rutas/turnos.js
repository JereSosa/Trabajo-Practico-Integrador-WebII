const express = require('express');
const pool = require('../configuracion/conexionBD');
const { soloPaciente } = require('../middlewares/auth');

const router = express.Router();

// Turno de Paciente
router.get("/turno", soloPaciente, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM pacientes WHERE id = $1', [req.session.usuario.id]);
    res.render("admisiones/turno", { pacienteSeleccionado: result.rows[0], error: req.query.error });
  } catch (err) {
    console.error("Error en GET /turno:", err);
    res.status(500).send("Error al cargar el turno");
  }
});

// Convierte cadenas vacías en null para usarlas con COALESCE
const vacioANull = (v) => (typeof v === 'string' && v.trim() === '' ? null : v);

router.post("/turno-nuevo", soloPaciente, async (req, res) => {
  const {
    direccion, telefono, contacto_emergencia, fecha_nacimiento,
    obra_social, sexo, motivo_turno, dni, tipo_sangre
  } = req.body;
  const pacienteId = req.session.usuario.id;

  try {
    // Completa solo los datos que le faltan al paciente de la sesión
    await pool.query(
      `UPDATE pacientes SET
         dni = COALESCE(dni, $1),
         tipo_sangre = COALESCE(tipo_sangre, $2),
         direccion = COALESCE(direccion, $3),
         contacto_emergencia = COALESCE(contacto_emergencia, $4),
         fecha_nacimiento = COALESCE(fecha_nacimiento, $5),
         obra_social = COALESCE(obra_social, $6),
         telefono = COALESCE(telefono, $7),
         sexo = COALESCE(sexo, $8)
       WHERE id = $9`,
      [
        vacioANull(dni), vacioANull(tipo_sangre), vacioANull(direccion),
        vacioANull(contacto_emergencia), vacioANull(fecha_nacimiento),
        vacioANull(obra_social), vacioANull(telefono), vacioANull(sexo),
        pacienteId
      ]
    );

    // Buscar si ya tiene un turno activo
    const turnoExistente = await pool.query(`
      SELECT id, motivo_turno
      FROM turnos
      WHERE paciente_id = $1
      ORDER BY fecha DESC
      LIMIT 1
    `, [pacienteId]);

    if (turnoExistente.rowCount > 0) {
      const result = await pool.query('SELECT * FROM pacientes WHERE id = $1', [pacienteId]);
      return res.render("admisiones/turno-confirmar", {
        pacienteSeleccionado: result.rows[0],
        turnoAnterior: turnoExistente.rows[0],
        nuevoMotivo: motivo_turno
      });
    }

    // Si no hay turno activo, insertar uno nuevo
    await pool.query(
      `INSERT INTO turnos (paciente_id, motivo_turno, fecha) VALUES ($1, $2, NOW())`,
      [pacienteId, motivo_turno]
    );

    res.redirect("/inicio?success=turno");
  } catch (error) {
    if (error.code === '23505') return res.redirect('/turno?error=El DNI ya está registrado');
    console.error("Error al registrar turno:", error);
    res.status(500).send("Error al registrar el turno");
  }
});

//post de turno confirmado
router.post("/turno-confirmado", soloPaciente, async (req, res) => {
  const { motivo_turno } = req.body;
  const pacienteId = req.session.usuario.id;

  try {
    const existente = await pool.query(`
      SELECT id FROM turnos WHERE paciente_id = $1 ORDER BY fecha DESC LIMIT 1
    `, [pacienteId]);

    if (existente.rowCount > 0) {
      // Actualiza el turno más reciente en vez de crear uno nuevo
      await pool.query(`
        UPDATE turnos SET motivo_turno = $1, fecha = NOW() WHERE id = $2
      `, [motivo_turno, existente.rows[0].id]);
    } else {
      // Si no hay turno previo, lo crea
      await pool.query(
        `INSERT INTO turnos (paciente_id, motivo_turno, fecha) VALUES ($1, $2, NOW())`,
        [pacienteId, motivo_turno]
      );
    }

    res.redirect("/inicio?success=turno_reemplazado");
  } catch (error) {
    console.error("Error al confirmar turno:", error);
    res.status(500).send("Error al confirmar el turno");
  }
});

module.exports = router;
