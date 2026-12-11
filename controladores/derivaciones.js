const pool = require('../configuracion/conexionBD');
const derivaciones = require('../modelos/derivaciones');
const pacientes = require('../modelos/pacientes');
const personal = require('../modelos/personal');

// Formulario para derivar a un paciente
async function formulario(req, res, next) {
  try {
    res.render("admisiones/derivacion", {
      pacientes: await pacientes.listarNombres(pool),
      medicos: await personal.listarMedicos(pool)
    });
  } catch (err) {
    next(err);
  }
}

// Guarda la derivación (la pide un fetch: responde solo el estado)
async function guardar(req, res, next) {
  const { paciente_id, medico_id, motivo_derivacion, especialidad_derivacion } = req.body;

  try {
    await pool.enTransaccion(client => derivaciones.guardar(client, {
      pacienteId: paciente_id,
      medicoId: medico_id,
      motivo: motivo_derivacion,
      especialidad: especialidad_derivacion
    }));
    res.sendStatus(200);
  } catch (err) {
    next(err);
  }
}

module.exports = { formulario, guardar };
