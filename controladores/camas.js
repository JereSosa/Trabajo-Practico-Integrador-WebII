const pool = require('../configuracion/conexionBD');
const altas = require('../modelos/altas');
const camas = require('../modelos/camas');

// Vuelve a la pantalla de camas con un aviso de error
const volverConError = (res, mensaje) => res.redirect('/habitaciones?error=' + encodeURIComponent(mensaje));

// Crear cama (la pide un fetch: responde solo el estado)
async function crear(req, res, next) {
  try {
    const resultado = await camas.crear(pool, req.body.habitacion_id);
    if (resultado.error) return res.status(409).send(resultado.error);
    res.sendStatus(201);
  } catch (err) {
    next(err);
  }
}

// Editar cama: cambia su estado o le asigna un paciente
async function editar(req, res) {
  const { id } = req.params;
  const { estado, sexo, paciente_id } = req.body;
  const pacienteNuevo = paciente_id ? Number(paciente_id) : null;
  // Motivo de internación escrito (o corregido) en el modal; si viene vacío se usa el de la derivación
  const motivo = typeof req.body.motivo === 'string' ? req.body.motivo.trim().slice(0, 2000) : '';

  try {
    // Enfermería solo puede liberar una cama que estaba higienizándose, nunca asignar pacientes
    if (req.session.usuario.rol === 'enfermero') {
      const estadoActual = await camas.obtenerEstado(pool, id);
      if (pacienteNuevo || estado !== 'libre_higienizada' || estadoActual !== 'higienizando') {
        return res.status(403).send('Enfermería solo puede marcar como libre una cama en higienización');
      }
    }

    // Todo el cambio (cama + internación) ocurre en una transacción con la cama bloqueada
    const resultado = await pool.enTransaccion(client => camas.editar(client, {
      camaId: id,
      estado,
      sexo,
      pacienteNuevo,
      motivo,
      usuarioId: req.session.usuario.id
    }));

    if (resultado.error) return volverConError(res, resultado.error);
    res.redirect('/habitaciones?success=' + (pacienteNuevo ? 'cama_asignada' : 'cama_actualizada'));
  } catch (err) {
    console.error("Error al editar cama:", err);
    volverConError(res, 'No se pudo guardar la cama. Intente nuevamente.');
  }
}

// Dar de alta al paciente de una cama (cierra la internación y registra el historial clínico)
async function darDeAlta(req, res, next) {
  const camaId = Number(req.params.id);
  if (!Number.isInteger(camaId)) return volverConError(res, 'La cama no existe.');

  const { tipo_alta, diagnostico_final, indicaciones, receta, seguimiento } = req.body;
  try {
    const resultado = await pool.enTransaccion(client => altas.darDeAlta(client, {
      camaId,
      medicoId: req.session.usuario.id,
      tipoAlta: tipo_alta,
      diagnostico: diagnostico_final,
      indicaciones,
      receta,
      seguimiento
    }));

    if (resultado.error) return volverConError(res, resultado.error);
    res.redirect('/habitaciones?success=alta');
  } catch (err) {
    next(err);
  }
}

// Eliminar cama
async function eliminar(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return next();

  try {
    const resultado = await pool.enTransaccion(client => camas.eliminar(client, id));
    if (resultado.error) return volverConError(res, resultado.error);
    res.redirect('/habitaciones?success=cama_eliminada');
  } catch (err) {
    next(err);
  }
}

module.exports = {
  crear,
  editar,
  darDeAlta,
  eliminar
};
