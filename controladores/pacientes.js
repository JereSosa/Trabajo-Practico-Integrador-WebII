const pool = require('../configuracion/conexionBD');
const emergencias = require('../modelos/emergencias');
const pacientes = require('../modelos/pacientes');
const personal = require('../modelos/personal');

// Mostrar pacientes y emergencias
async function listar(req, res, next) {
  try {
    res.render("pacientes/index", {
      pacientes: await pacientes.listar(pool),
      emergencias: await emergencias.listarRecientes(pool),
      showSidebar: false,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    next(err);
  }
}

// Editar paciente
async function formularioEdicion(req, res, next) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return next();

    const paciente = await pacientes.buscarParaEditar(pool, id);
    if (!paciente) return next();

    res.render("pacientes/formulario", {
      paciente,
      medicos: await personal.listarMedicos(pool),
      error: req.query.error
    });
  } catch (err) {
    next(err);
  }
}

// Actualizar paciente y derivación
async function actualizar(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  const volver = (mensaje) => res.redirect(`/pacientes/${id}/editar?error=${encodeURIComponent(mensaje)}`);
  const datos = pacientes.validarEdicion(req.body);
  if (datos.error) return volver(datos.error);

  try {
    const resultado = await pool.enTransaccion(client => pacientes.actualizarPaciente(client, id, datos));
    if (resultado.noExiste) return next();
    if (resultado.error) return volver(resultado.error);

    res.redirect("/pacientes?success=paciente_actualizado");
  } catch (err) {
    // Dos cargas simultáneas del mismo DNI: la restricción UNIQUE de la base frena la segunda
    if (err.code === '23505') return volver('Ese DNI ya está cargado en otro paciente.');
    next(err);
  }
}

// Eliminar paciente
async function eliminar(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.redirect("/pacientes?error=Paciente inexistente");

  try {
    const resultado = await pool.enTransaccion(client => pacientes.eliminar(client, id));
    if (resultado.error) return res.redirect("/pacientes?error=" + encodeURIComponent(resultado.error));
    res.redirect("/pacientes?success=paciente_eliminado");
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listar,
  formularioEdicion,
  actualizar,
  eliminar
};
