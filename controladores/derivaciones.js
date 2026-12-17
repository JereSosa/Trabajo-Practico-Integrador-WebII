const pool = require('../configuracion/conexionBD');
const derivaciones = require('../modelos/derivaciones');
const pacientes = require('../modelos/pacientes');
const personal = require('../modelos/personal');
const { ESPECIALIDADES } = require('../utilidades/etiquetas');

// Formulario para derivar: solo los pacientes que el médico atiende ahora o tiene asignados
async function formulario(req, res, next) {
  try {
    res.render("admisiones/derivacion", {
      pacientes: await pacientes.listarAsignados(pool, req.session.usuario.id),
      medicos: await personal.listarMedicos(pool),
      especialidades: ESPECIALIDADES,
      yo: req.session.usuario.id
    });
  } catch (err) {
    next(err);
  }
}

// Guarda la derivación (la pide un fetch: responde el estado y, si hay error, { error })
async function guardar(req, res, next) {
  const pacienteId = Number(req.body.paciente_id), medicoId = Number(req.body.medico_id);
  const especialidad = req.body.especialidad_derivacion;
  const motivo = typeof req.body.motivo_derivacion === 'string' ? req.body.motivo_derivacion.trim() : '';
  const error = (texto) => res.status(400).json({ error: texto });

  if (!ESPECIALIDADES.includes(especialidad)) return error('Elegí una especialidad de la lista.');
  if (!motivo || motivo.length > 2000) return error('Escribí el motivo de la derivación (hasta 2000 caracteres).');

  try {
    if (!Number.isInteger(pacienteId) || !await pacientes.esAsignado(pool, pacienteId, req.session.usuario.id)) {
      return error('Solo podés derivar pacientes que estás atendiendo o tenés asignados.');
    }
    if (!Number.isInteger(medicoId) || !await personal.buscarMedico(pool, medicoId)) return error('Elegí el médico derivante de la lista.');
    await pool.enTransaccion(client => derivaciones.guardar(client, { pacienteId, medicoId, motivo, especialidad }));
    res.sendStatus(200);
  } catch (err) {
    next(err);
  }
}

module.exports = { formulario, guardar };
