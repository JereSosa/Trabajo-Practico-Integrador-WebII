const express = require('express');
const pool = require('../configuracion/conexionBD');
const { personal, soloAdmision, soloMedico } = require('../middlewares/auth');
const habitaciones = require('../controladores/habitaciones');
const camas = require('../controladores/camas');
const servicioCamas = require('../modelos/camas');

const router = express.Router();

// Habitaciones
router.get('/habitaciones', personal, habitaciones.listar);
router.post('/habitaciones', soloAdmision, habitaciones.crear);
router.post('/habitaciones/:id/delete', soloAdmision, habitaciones.eliminar);

// Camas
router.post('/camas', soloAdmision, camas.crear);
router.post('/camas/:id/alta', soloMedico, camas.darDeAlta);
router.post('/camas/:id/delete', soloAdmision, camas.eliminar);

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

module.exports = router;
