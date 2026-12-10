const express = require('express');
const pool = require('../configuracion/conexionBD');
const { soloDoctor } = require('../middlewares/auth');

const router = express.Router();

// Mostrar pacientes y emergencias
// Mostrar pacientes y emergencias
router.get("/pacientes", soloDoctor, async (req, res, next) => {
  try {
    const { rows: pacientes } = await pool.query(`
      SELECT p.id, p.nombre, p.telefono, p.es_nn, p.dni,
             m.nombre AS medico_derivante,
             COALESCE(
               (SELECT motivo FROM internaciones WHERE paciente_id = p.id AND estado = 'activa' ORDER BY fecha_ingreso DESC LIMIT 1),
               (SELECT motivo_derivacion FROM derivaciones WHERE paciente_id = p.id ORDER BY creado_en DESC LIMIT 1),
               (SELECT motivo_turno FROM turnos WHERE paciente_id = p.id ORDER BY fecha DESC LIMIT 1)
             ) AS motivo,
             c.id AS cama_id,
             h.nombre AS habitacion,
             a.nombre AS ala
      FROM pacientes p
      LEFT JOIN derivaciones d ON d.paciente_id = p.id
      LEFT JOIN medicos m ON m.id = d.medico_id
      LEFT JOIN camas c ON c.paciente_id = p.id
      LEFT JOIN habitaciones h ON h.id = c.habitacion_id
      LEFT JOIN alas a ON a.id = h.ala_id
      GROUP BY p.id, m.nombre, c.id, h.nombre, a.nombre
      ORDER BY p.id;
    `);

    const { rows: emergencias } = await pool.query(`
      SELECT e.sexo, e.motivo, e.cama_id, e.estado, p.nombre AS paciente
      FROM emergencias e
      JOIN pacientes p ON p.id = e.paciente_id
      ORDER BY e.id DESC
      LIMIT 10;
    `);

    res.render("pacientes/index", {
      pacientes,
      emergencias,
      showSidebar: false,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    next(err);
  }
});

// Editar paciente
router.get("/pacientes/:id/editar", soloDoctor, async (req, res, next) => {
  try {
    const { id } = req.params;

    const pacienteQuery = await pool.query(`
      SELECT p.*, d.medico_id, d.motivo_derivacion,
             m.nombre AS medico_derivante, 
             a.nombre AS ala, h.nombre AS habitacion, c.id AS cama_id
      FROM pacientes p
      LEFT JOIN derivaciones d ON d.paciente_id = p.id
      LEFT JOIN medicos m ON m.id = d.medico_id
      LEFT JOIN camas c ON c.paciente_id = p.id
      LEFT JOIN habitaciones h ON h.id = c.habitacion_id
      LEFT JOIN alas a ON a.id = h.ala_id
      WHERE p.id = $1 LIMIT 1;
    `, [id]);

    const medicosQuery = await pool.query("SELECT id, nombre FROM medicos ORDER BY nombre");

    res.render("pacientes/formulario", {
      paciente: pacienteQuery.rows[0],
      medicos: medicosQuery.rows
    });
  } catch (err) {
    next(err);
  }
});

// Actualizar paciente y derivación
router.post("/pacientes/:id", soloDoctor, async (req, res, next) => {
  const { id } = req.params;
  const { nombre, telefono, medico_id, motivo_derivacion } = req.body;

  try {
    await pool.query(
      "UPDATE pacientes SET nombre = $1, telefono = $2 WHERE id = $3",
      [nombre, telefono, id]
    );

    const derivacionExistente = await pool.query(
      "SELECT 1 FROM derivaciones WHERE paciente_id = $1",
      [id]
    );

    if (medico_id) {
      if (derivacionExistente.rowCount) {
        await pool.query(
          "UPDATE derivaciones SET medico_id = $1, motivo_derivacion = COALESCE(NULLIF($2, ''), motivo_derivacion) WHERE paciente_id = $3",
          [medico_id, (motivo_derivacion || '').trim(), id]
        );
      } else {
        await pool.query(
          "INSERT INTO derivaciones (paciente_id, medico_id, motivo_derivacion, creado_en) VALUES ($1, $2, $3, NOW())",
          [id, medico_id, (motivo_derivacion || '').trim() || 'Sin especificar']
        );
      }
    }

    res.redirect("/pacientes?success=1");
  } catch (err) {
    next(err);
  }
});

// Eliminar paciente
router.post("/pacientes/:id/eliminar", soloDoctor, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.redirect("/pacientes?error=Paciente inexistente");

  try {
    // Un paciente con historia clínica (internaciones o cama ocupada) no se puede eliminar
    const mensaje = await pool.enTransaccion(async (client) => {
      const paciente = await client.query("SELECT id FROM pacientes WHERE id = $1 FOR UPDATE", [id]);
      if (paciente.rowCount === 0) return "Paciente inexistente";

      const { rows } = await client.query(`
        SELECT (EXISTS (SELECT 1 FROM internaciones WHERE paciente_id = $1)
             OR EXISTS (SELECT 1 FROM camas WHERE paciente_id = $1)) AS tiene_historia
      `, [id]);
      if (rows[0].tiene_historia) {
        return "No se puede eliminar: el paciente tiene historia clínica (internaciones). Dé de alta o cancele la internación.";
      }

      // Turnos y derivaciones se eliminan en cascada
      await client.query("DELETE FROM pacientes WHERE id = $1", [id]);
      return null;
    });

    if (mensaje) return res.redirect("/pacientes?error=" + encodeURIComponent(mensaje));
    res.redirect("/pacientes?success=paciente_eliminado");
  } catch (err) {
    next(err);
  }
});

// Admisiones (solo médicos)
router.get("/admisiones", soloDoctor, (req, res) => {
  res.render("admisiones/formulario");
});

router.post("/admisiones", soloDoctor, async (req, res, next) => {
  const {
    nombre,
    direccion,
    telefono,
    contacto_emergencia,
    fecha_nacimiento,
    obra_social,
    sexo,
    dni,
    tipo_sangre,
    motivo
  } = req.body;

  try {
    // Paciente y derivación se guardan juntos o no se guarda nada
    await pool.enTransaccion(async (client) => {
      const result = await client.query(`
        INSERT INTO pacientes (nombre, direccion, telefono, contacto_emergencia, fecha_nacimiento, obra_social, sexo, dni, tipo_sangre)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        RETURNING id
      `, [nombre, direccion, telefono, contacto_emergencia, fecha_nacimiento, obra_social, sexo, dni, tipo_sangre]);

      const pacienteId = result.rows[0].id;

      //Guardar el motivo como derivación genérica
      await client.query(`
        INSERT INTO derivaciones (paciente_id, motivo_derivacion, creado_en)
        VALUES ($1, $2, NOW())
      `, [pacienteId, motivo]);
    });

    res.redirect("/inicio?success=admitido");
  } catch (error) {
    next(error);
  }
});

module.exports = router;
