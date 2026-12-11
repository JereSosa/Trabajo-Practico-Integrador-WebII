const express = require('express');
const pool = require('../configuracion/conexionBD');
const { personal, soloAdmision, soloMedico } = require('../middlewares/auth');
const { darDeAlta } = require('../servicios/altas');
const servicioCamas = require('../servicios/camas');
const servicioHabitaciones = require('../servicios/habitaciones');

const router = express.Router();

//Habitaciones y camas

//funcion para calcular edad
function calcularEdad(fecha) {
  const f = new Date(fecha);
  const hoy = new Date();
  let edad = hoy.getFullYear() - f.getFullYear();
  if (hoy.getMonth() < f.getMonth() || (hoy.getMonth() === f.getMonth() && hoy.getDate() < f.getDate())) {
    edad--;
  }
  return edad;
}

//Listar habitaciones, camas y pacientes disponibles
router.get("/habitaciones", personal, async (req, res) => {
  const result = await pool.query(`
    SELECT a.id AS ala_id, a.nombre AS ala,
           h.id AS hab_id, h.nombre AS habitacion,
           c.id AS cama_id, c.estado, c.sexo,
           p.id AS paciente_id, p.nombre AS paciente_nombre, p.dni, p.tipo_sangre, p.sexo AS paciente_sexo,
           p.fecha_nacimiento, p.es_nn, d.motivo_derivacion, t.motivo_turno,
           (SELECT motivo FROM internaciones WHERE paciente_id = p.id AND estado = 'activa' LIMIT 1) AS motivo_internacion,
           (SELECT id FROM internaciones WHERE paciente_id = p.id AND estado = 'activa' LIMIT 1) AS internacion_id
    FROM alas a
    LEFT JOIN habitaciones h ON h.ala_id = a.id
    LEFT JOIN camas c ON c.habitacion_id = h.id
    LEFT JOIN pacientes p ON p.id = c.paciente_id
    LEFT JOIN derivaciones d ON d.paciente_id = p.id
    LEFT JOIN LATERAL (
      SELECT motivo_turno FROM turnos WHERE paciente_id = p.id ORDER BY fecha DESC, id DESC LIMIT 1
    ) t ON true
    ORDER BY a.id, h.id, c.id
  `);

  const data = {};
  const camas = [];

  result.rows.forEach(r => {
    if (!data[r.ala_id]) data[r.ala_id] = { nombre: r.ala, habitaciones: {} };

    if (r.hab_id) {
      const ala = data[r.ala_id];
      if (!ala.habitaciones[r.hab_id]) {
        ala.habitaciones[r.hab_id] = { nombre: r.habitacion, camas: [] };
      }

      const paciente = r.paciente_id ? {
        id: r.paciente_id,
        nombre: r.paciente_nombre,
        dni: r.dni,
        tipo_sangre: r.tipo_sangre,
        sexo: r.paciente_sexo,
        es_nn: r.es_nn,
        internacion_id: r.internacion_id,
        edad: r.fecha_nacimiento ? calcularEdad(r.fecha_nacimiento) : '-',
        motivo: r.motivo_internacion || r.motivo_derivacion || r.motivo_turno || 'Emergencia'
      } : null;

      const cama = {
        id: r.cama_id,
        estado: r.estado,
        sexo: r.sexo,
        paciente
      };

      // Agregar al array global camas[] solo si no existe
        const yaExisteEnCamas = camas.some(c => c.id === r.cama_id);
        if (!yaExisteEnCamas) {
        camas.push(cama);
        }

        // Agregar al array de la habitación solo si no existe
        const camasHabitacion = ala.habitaciones[r.hab_id].camas;
        const yaExisteEnHabitacion = camasHabitacion.some(c => c.id === r.cama_id);
        if (!yaExisteEnHabitacion) {
        camasHabitacion.push(cama);
        }
    }
  });

  const pacientes_disponibles = (await pool.query(`
    SELECT id, nombre, dni, tipo_sangre, sexo, fecha_nacimiento,
      (SELECT motivo_derivacion FROM derivaciones WHERE paciente_id = pacientes.id ORDER BY creado_en DESC LIMIT 1) as motivo_derivacion
    FROM pacientes
    WHERE NOT es_nn
      AND id NOT IN (SELECT paciente_id FROM camas WHERE paciente_id IS NOT NULL)
    ORDER BY nombre
  `)).rows;

  res.render("habitaciones/index", {
    alas: Object.entries(data).map(([id, a]) => ({
      id,
      nombre: a.nombre,
      habitaciones: Object.entries(a.habitaciones).map(([hid, h]) => ({
        id: hid,
        nombre: h.nombre,
        camas: h.camas
      })),
    })),
    camas,
    pacientes_disponibles,
    showSidebar: true,
    success: req.query.success,
    nn: typeof req.query.nn === 'string' && /^NN-\d+$/.test(req.query.nn) ? req.query.nn : null,
    error: req.query.error
  });
});

// Crear habitacion

router.post('/habitaciones', soloAdmision, async (req, res, next) => {
  const { ala_id, nombre } = req.body;
  try {
    const resultado = await servicioHabitaciones.crearHabitacion(pool, ala_id, nombre);
    if (resultado.error) return res.status(400).json({ error: resultado.error });
    res.sendStatus(201);
  } catch (error) {
    next(error);
  }
});

// Eliminar habitación
router.post('/habitaciones/:id/delete', soloAdmision, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  try {
    const resultado = await pool.enTransaccion(client => servicioHabitaciones.eliminarHabitacion(client, id));
    if (resultado.error) return res.redirect('/habitaciones?error=' + encodeURIComponent(resultado.error));
    res.redirect('/habitaciones?success=habitacion_eliminada');
  } catch (error) {
    next(error);
  }
});

// Crear cama
router.post("/camas", soloAdmision, async (req, res, next) => {
  const { habitacion_id } = req.body;

  try {
    const { rows } = await pool.query(`
      SELECT a.nombre AS ala, c.sexo
      FROM habitaciones h
      JOIN alas a ON a.id = h.ala_id
      LEFT JOIN camas c ON c.habitacion_id = h.id
      WHERE h.id = $1
    `, [habitacion_id]);

    const alaNombre = rows[0]?.ala || "";
    const sexos = rows.map(r => r.sexo).filter(s => s);
    const cantidadCamas = rows.length;
    const esEmergencia = alaNombre.toLowerCase().includes("emergencia");
    const sexoUnico = new Set(sexos);

    if (!esEmergencia && sexoUnico.size > 1) {
      return res.status(409).send("No se pueden mezclar sexos en una habitación no emergente.");
    }

    if (!esEmergencia && cantidadCamas >= 2) {
      return res.status(409).send("No se pueden agregar más de 2 camas en esta habitación.");
    }

    if (esEmergencia && cantidadCamas >= 6) {
      return res.status(409).send("Máximo 6 camas en sala de emergencia.");
    }

    await pool.query(
      `INSERT INTO camas (habitacion_id, estado) VALUES ($1, 'libre_higienizada')`,
      [habitacion_id]
    );

    res.sendStatus(201);
  } catch (error) {
    next(error);
  }
});

//Editar cama
router.post('/camas/:id/edit', personal, async (req, res) => {
  const { id } = req.params;
  const { estado, sexo, paciente_id } = req.body;
  const pacienteNuevo = paciente_id ? Number(paciente_id) : null;

  try {
    // Enfermería solo puede liberar una cama que estaba higienizándose, nunca asignar pacientes
    if (req.session.usuario.rol === 'enfermero') {
      const actual = await pool.query('SELECT estado FROM camas WHERE id = $1', [id]);
      if (pacienteNuevo || estado !== 'libre_higienizada' || !actual.rowCount || actual.rows[0].estado !== 'higienizando') {
        return res.status(403).send('Enfermería solo puede marcar como libre una cama en higienización');
      }
    }

    // Todo el cambio (cama + internación) ocurre en una transacción con la cama bloqueada
    const error = await pool.enTransaccion(async (client) => {
      const cama = await servicioCamas.bloquearCama(client, id);
      if (!cama) return 'cama_inexistente';

      const { habitacion_id, paciente_id: ocupanteActual } = cama;
      const liberar = estado === 'libre_higienizada' || estado === 'higienizando';

      // Elegir un paciente y dejar la cama sin ocupar es contradictorio: se avisa en vez de ignorarlo
      if (liberar && pacienteNuevo) {
        return 'Eligió un paciente: para asignarle la cama, el estado debe ser "Ocupada".';
      }

      // Una internación activa no se cierra liberando la cama: se da de alta (o se cancela)
      if (liberar && ocupanteActual) {
        const activa = await client.query(
          "SELECT 1 FROM internaciones WHERE paciente_id = $1 AND estado = 'activa'",
          [ocupanteActual]
        );
        if (activa.rowCount) return 'Esta cama tiene una internación activa: use "Dar de alta" o cancele la internación.';
      }

      if (!liberar && !pacienteNuevo && !ocupanteActual) {
        return 'Seleccione un paciente para ocupar la cama.';
      }

      let sexoFinal = sexo || null;
      let pacienteFinal = null;

      if (!liberar) {
        pacienteFinal = pacienteNuevo || ocupanteActual;
        // Reglas comunes de asignación (ocupante, paciente ya internado, sexo de la habitación).
        // Un paciente nuevo solo puede ir a una cama libre e higienizada
        const exigirLibre = pacienteFinal !== ocupanteActual;
        const verificacion = await servicioCamas.verificarCamaAsignable(client, id, pacienteFinal, { exigirLibre });
        if (verificacion.error) return verificacion.error;
        // Con paciente asignado se usa su sexo real, no el que manda el cliente
        sexoFinal = verificacion.sexo || sexoFinal;
      } else if (!(await servicioCamas.ocupacionHabitacion(client, habitacion_id, id)).hayOcupados) {
        // Sin ocupantes, una cama libre no debe fijar el sexo de la habitación
        sexoFinal = null;
      }

      await client.query(
        'UPDATE camas SET estado = $1, sexo = $2, paciente_id = $3 WHERE id = $4',
        [estado, sexoFinal, pacienteFinal, id]
      );

      // Historial de estadías en internaciones
      if (pacienteFinal && pacienteFinal !== ocupanteActual) {
        // Si ya estaba internado pero sin cama, se le asigna a esa internación y no se abre otra
        const abierta = await client.query(
          "UPDATE internaciones SET habitacion_id = $2, cama_id = $3 WHERE paciente_id = $1 AND estado = 'activa'",
          [pacienteFinal, habitacion_id, id]
        );
        if (abierta.rowCount) return null;

        const derivacion = await client.query(
          'SELECT id, motivo_derivacion FROM derivaciones WHERE paciente_id = $1 ORDER BY creado_en DESC, id DESC LIMIT 1',
          [pacienteFinal]
        );
        const d = derivacion.rows[0];
        const medico = req.session.usuario;
        await client.query(`
          INSERT INTO internaciones (paciente_id, habitacion_id, cama_id, motivo, origen, derivacion_id, medico_ingreso_id)
          VALUES ($1, $2, $3, $4, $5, $6, $7)
        `, [
          pacienteFinal, habitacion_id, id,
          d ? d.motivo_derivacion : 'Sin especificar',
          d ? 'derivacion' : 'admision',
          d ? d.id : null,
          medico && medico.rol !== 'paciente' ? medico.id : null
        ]);
      }

      return null;
    });

    if (error) return res.redirect('/habitaciones?error=' + encodeURIComponent(error));
    res.redirect('/habitaciones?success=' + (pacienteNuevo ? 'cama_asignada' : 'cama_actualizada'));
  } catch (err) {
    console.error("Error al editar cama:", err);
    res.redirect('/habitaciones?error=' + encodeURIComponent('No se pudo guardar la cama. Intente nuevamente.'));
  }
});

// Dar de alta al paciente de una cama (cierra la internación y registra el historial clínico)
router.post('/camas/:id/alta', soloMedico, async (req, res, next) => {
  const camaId = Number(req.params.id);
  const volver = (mensaje) => res.redirect('/habitaciones?error=' + encodeURIComponent(mensaje));
  if (!Number.isInteger(camaId)) return volver('La cama no existe.');

  const { tipo_alta, diagnostico_final, indicaciones, receta, seguimiento } = req.body;
  try {
    const resultado = await pool.enTransaccion(client => darDeAlta(client, {
      camaId,
      medicoId: req.session.usuario.id,
      tipoAlta: tipo_alta,
      diagnostico: diagnostico_final,
      indicaciones,
      receta,
      seguimiento
    }));

    if (resultado.error) return volver(resultado.error);
    res.redirect('/habitaciones?success=alta');
  } catch (err) {
    next(err);
  }
});

// Eliminar cama
router.post('/camas/:id/delete', soloAdmision, async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  try {
    const resultado = await pool.enTransaccion(client => servicioHabitaciones.eliminarCama(client, id));
    if (resultado.error) return res.redirect('/habitaciones?error=' + encodeURIComponent(resultado.error));
    res.redirect('/habitaciones?success=cama_eliminada');
  } catch (err) {
    next(err);
  }
});

// Mostrar lista de alas
router.get("/alas", soloAdmision, async (req, res) => {
  try {
    const { rows: alas } = await pool.query("SELECT id, nombre FROM alas ORDER BY id");
    res.render("habitaciones/alas", {
      alas,
      success: req.query.success,
      error: req.query.error,
      showSidebar: true
    });
  } catch (err) {
    console.error("ERROR en GET /alas:", err);
    res.redirect("/alas?error=Ocurrió un error al cargar las alas");
  }
});

// Crear nueva ala
router.post("/alas", soloAdmision, async (req, res) => {
  const { nombre } = req.body;
  try {
    await pool.query("INSERT INTO alas (nombre) VALUES ($1)", [nombre]);
    res.redirect("/alas?success=ala_creada");
  } catch (err) {
    console.error("ERROR en POST /alas:", err);
    res.redirect("/alas?error=No se pudo crear el ala");
  }
});

//editar ala
router.post("/alas/:id/edit", soloAdmision, async (req, res) => {
  const { id } = req.params;
  const { nombre } = req.body;

  try {
    await pool.query("UPDATE alas SET nombre = $1 WHERE id = $2", [nombre, id]);
    res.redirect("/alas?success=ala_modificada");
  } catch (err) {
    console.error("ERROR en POST /alas/:id/edit:", err);
    res.redirect("/alas?error=No se pudo modificar el ala");
  }
});
// Eliminar ala
router.post("/alas/:id/delete", soloAdmision, async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query("DELETE FROM alas WHERE id = $1", [id]);
    res.redirect("/alas?success=ala_eliminada");
  } catch (err) {
    // Alguna de sus habitaciones figura en una internación
    if (err.code === '23503') {
      return res.redirect("/alas?error=" + encodeURIComponent("No se puede eliminar: el ala tiene internaciones registradas."));
    }
    console.error("ERROR en POST /alas/:id/delete:", err);
    res.redirect("/alas?error=No se pudo eliminar el ala");
  }
});

module.exports = router;
