const express = require('express');
const pool = require('../configuracion/conexionBD');
const { medicoOAdmision, soloMedico, soloPaciente } = require('../middlewares/auth');
const turnos = require('../servicios/turnos');
const { formatearFecha } = require('../servicios/formato');

const router = express.Router();

const ESTADOS = { pendiente: 'Pendiente', atendido: 'Atendido', cancelado: 'Cancelado' };

// Formulario para sacar un turno
router.get("/turno", soloPaciente, async (req, res, next) => {
  try {
    const result = await pool.query('SELECT * FROM pacientes WHERE id = $1', [req.session.usuario.id]);
    res.render("admisiones/turno", {
      pacienteSeleccionado: result.rows[0],
      error: req.query.error,
      especialidades: turnos.ESPECIALIDADES,
      minimoTurno: turnos.ahoraLocal()
    });
  } catch (err) {
    next(err);
  }
});

// Convierte cadenas vacías en null para usarlas con COALESCE
const vacioANull = (v) => (typeof v === 'string' && v.trim() === '' ? null : v);

// Siempre se crea un turno pendiente nuevo: el paciente puede tener varios
router.post("/turno-nuevo", soloPaciente, async (req, res, next) => {
  const {
    direccion, telefono, contacto_emergencia, fecha_nacimiento,
    obra_social, sexo, dni, tipo_sangre
  } = req.body;
  const pacienteId = req.session.usuario.id;

  const datos = turnos.validarTurno(req.body);
  if (datos.error) return res.redirect(`/turno?error=${encodeURIComponent(datos.error)}`);

  try {
    await pool.enTransaccion(async (client) => {
      // Completa solo los datos que le faltan al paciente de la sesión
      await client.query(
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
      await turnos.crearTurno(client, { pacienteId, ...datos });
    });

    res.redirect("/mis-turnos?success=turno");
  } catch (error) {
    if (error.code === '23505') return res.redirect('/turno?error=El DNI ya está registrado');
    next(error);
  }
});

// Turnos del paciente: pendientes primero y luego el historial
router.get("/mis-turnos", soloPaciente, async (req, res, next) => {
  try {
    const lista = await turnos.listarTurnosPaciente(pool, req.session.usuario.id);
    res.render("admisiones/mis-turnos", {
      turnos: lista,
      estados: ESTADOS,
      formatearFecha,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    next(err);
  }
});

// El paciente cancela un turno propio que siga pendiente
router.post("/mis-turnos/:id/cancelar", soloPaciente, async (req, res, next) => {
  const turnoId = Number(req.params.id);
  if (!Number.isInteger(turnoId)) return res.redirect('/mis-turnos?error=Turno inexistente');

  try {
    const cancelado = await turnos.cancelarTurnoPaciente(pool, { turnoId, pacienteId: req.session.usuario.id });
    if (!cancelado) return res.redirect('/mis-turnos?error=No se puede cancelar ese turno');
    res.redirect('/mis-turnos?success=turno_cancelado');
  } catch (err) {
    next(err);
  }
});

// Agenda de turnos para los médicos (?estado=pendiente|atendido|cancelado|todos)
router.get("/turnos", medicoOAdmision, async (req, res, next) => {
  try {
    const { filtro, turnos: lista } = await turnos.listarAgenda(pool, req.query.estado);
    res.render("admisiones/agenda", {
      turnos: lista,
      filtro,
      estados: ESTADOS,
      formatearFecha,
      success: req.query.success,
      error: req.query.error
    });
  } catch (err) {
    next(err);
  }
});

// Vuelve a la agenda conservando el filtro que se estaba usando
function volverAgenda(req, res, mensaje) {
  const filtro = turnos.ESTADOS_AGENDA.includes(req.query.estado) ? req.query.estado : 'pendiente';
  res.redirect(`/turnos?estado=${filtro}&${mensaje}`);
}

// El médico de la sesión marca el turno como atendido
router.post("/turnos/:id/atender", soloMedico, async (req, res, next) => {
  const turnoId = Number(req.params.id);
  if (!Number.isInteger(turnoId)) return volverAgenda(req, res, 'error=Turno inexistente');

  try {
    const atendido = await turnos.atenderTurno(pool, { turnoId, medicoId: req.session.usuario.id });
    if (!atendido) return volverAgenda(req, res, 'error=El turno ya no está pendiente');
    volverAgenda(req, res, 'success=turno_atendido');
  } catch (err) {
    next(err);
  }
});

router.post("/turnos/:id/cancelar", medicoOAdmision, async (req, res, next) => {
  const turnoId = Number(req.params.id);
  if (!Number.isInteger(turnoId)) return volverAgenda(req, res, 'error=Turno inexistente');

  try {
    const cancelado = await turnos.cancelarTurnoMedico(pool, turnoId);
    if (!cancelado) return volverAgenda(req, res, 'error=El turno ya no está pendiente');
    volverAgenda(req, res, 'success=turno_cancelado');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
