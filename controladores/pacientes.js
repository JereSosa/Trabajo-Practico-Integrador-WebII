const pool = require('../configuracion/conexionBD');
const emergencias = require('../modelos/emergencias');
const pacientes = require('../modelos/pacientes');
const personal = require('../modelos/personal');
const { conCampo } = require('../utilidades/redirigir');

// Mostrar pacientes y emergencias
// Pestañas del médico: sus pacientes, los de su especialidad y todos
const PESTANAS = ['mios', 'especialidad', 'todos'];

async function listar(req, res, next) {
  try {
    const usuario = req.session.usuario;
    const medico = usuario.rol === 'medico' ? await personal.buscarMedico(pool, usuario.id) : null;
    const todos = await pacientes.listar(pool, medico);
    const pestana = medico ? (PESTANAS.includes(req.query.ver) ? req.query.ver : 'mios') : 'todos';
    const lista = pestana === 'mios' ? todos.filter(p => p.es_mio) : pestana === 'especialidad' ? todos.filter(p => p.de_especialidad) : todos;
    res.render("pacientes/index", {
      pacientes: lista,
      pestana,
      medico,
      cantidades: medico && { mios: todos.filter(p => p.es_mio).length, especialidad: todos.filter(p => p.de_especialidad).length, todos: todos.length },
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

  const volver = (mensaje, campo) => res.redirect(`/pacientes/${id}/editar?error=${encodeURIComponent(mensaje)}${conCampo(campo)}`);
  const datos = pacientes.validarEdicion(req.body);
  if (datos.error) return volver(datos.error, datos.campo);

  try {
    const resultado = await pool.enTransaccion(client => pacientes.actualizarPaciente(client, id, datos));
    if (resultado.noExiste) return next();
    if (resultado.error) return volver(resultado.error, resultado.campo);

    res.redirect("/pacientes?success=paciente_actualizado");
  } catch (err) {
    // Dos cargas simultáneas del mismo DNI: la restricción UNIQUE de la base frena la segunda
    if (err.code === '23505') return volver('Ese DNI ya está cargado en otro paciente.', 'dni');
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
