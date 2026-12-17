const pool = require('../configuracion/conexionBD');
const admision = require('../modelos/admision');
const modeloCamas = require('../modelos/camas');
const { ahoraLocal } = require('../modelos/turnos');

// Admisiones (médicos y admisión): se busca al paciente por DNI; si existe se actualizan sus datos, si no se crea.
// La internación con su cama se registra en la misma transacción.
const MENSAJES_ADMISION = {
  cama_inexistente: 'La cama elegida no existe.',
  cama_ocupada: 'La cama ya está ocupada por otro paciente.',
  paciente_ya_internado: 'El paciente ya ocupa otra cama.',
  paciente_inexistente: 'El paciente no existe.',
  sexo_mixto: 'No se puede asignar la cama: la habitación ya aloja a un paciente de sexo diferente.'
};

// Arma el formulario: datos precargados (del paciente o de lo enviado), orígenes posibles y camas asignables
async function mostrarAdmision(res, { dni, valores = null, error = null, campo = null, internacionActiva = null, status = 200 }) {
  const paciente = dni ? await admision.buscarPacientePorDni(pool, dni) : null;
  const origenes = paciente ? await admision.origenesPendientes(pool, paciente.id) : { turnos: [], derivacion: null };

  let datos = valores;
  if (!datos && dni) {
    datos = { ...(paciente || {}), dni, origen: 'admision' };
    if (origenes.derivacion) {
      Object.assign(datos, { origen: 'derivacion', motivo: origenes.derivacion.motivo_derivacion });
    } else if (origenes.turnos.length) {
      Object.assign(datos, { origen: 'turno', turno_id: origenes.turnos[0].id, motivo: origenes.turnos[0].motivo_turno });
    }
  }

  res.status(status).render("admisiones/formulario", {
    dni,
    paciente,
    valores: datos || {},
    origenes,
    nombresOrigen: admision.ORIGENES_ADMISION,
    tiposSangre: admision.TIPOS_SANGRE,
    camas: dni ? await modeloCamas.camasAsignables(pool, datos && datos.sexo ? datos.sexo : null) : [],
    internacionActiva,
    hoy: ahoraLocal().slice(0, 10),
    errorForm: error,
    campoError: campo
  });
}

async function formulario(req, res, next) {
  try {
    const dni = typeof req.query.dni === 'string' ? req.query.dni.trim() : '';
    if (dni && !/^\d{7,8}$/.test(dni)) {
      return mostrarAdmision(res, { dni: '', error: 'El DNI debe tener 7 u 8 dígitos, sin puntos.', status: 400 });
    }
    await mostrarAdmision(res, { dni });
  } catch (err) {
    next(err);
  }
}

async function admitir(req, res, next) {
  try {
    const datos = admision.validarAdmision(req.body);
    const dni = typeof req.body.dni === 'string' ? req.body.dni.trim() : '';
    const volverAlFormulario = (error, internacionActiva = null, campo = null) => /^\d{7,8}$/.test(dni)
      ? mostrarAdmision(res, { dni, valores: req.body, error, campo, internacionActiva, status: 422 })
      : mostrarAdmision(res, { dni: '', error, status: 422 });

    if (datos.error) return await volverAlFormulario(datos.error, null, datos.campo);

    let resultado;
    try {
      // Paciente, internación y cama se guardan juntos o no se guarda nada
      resultado = await pool.enTransaccion(client => admision.admitir(client, datos, req.session.usuario.id));
    } catch (err) {
      // Dos admisiones simultáneas del mismo paciente: gana una sola internación activa
      if (err.code !== '23505') throw err;
      return await volverAlFormulario('El paciente ya tiene una internación activa o la cama fue tomada por otra admisión.');
    }

    if (resultado.error === 'activa') {
      return await volverAlFormulario('El paciente ya tiene una internación activa.', resultado.internacionId);
    }
    if (resultado.error) return await volverAlFormulario(MENSAJES_ADMISION[resultado.error] || resultado.error);
    res.redirect(`/internaciones/${resultado.internacionId}?success=admitido`);
  } catch (error) {
    next(error);
  }
}

module.exports = {
  formulario,
  admitir
};
