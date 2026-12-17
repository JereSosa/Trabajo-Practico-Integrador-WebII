const bcrypt = require('bcryptjs');
const pool = require('../configuracion/conexionBD');
const { ROLES_PERSONAL } = require('../middlewares/auth');
const pacientes = require('../modelos/pacientes');
const personal = require('../modelos/personal');
const turnos = require('../modelos/turnos');
const { ESPECIALIDADES } = require('../utilidades/etiquetas');
const { FRANJAS } = require('../modelos/horarios');

// Inicia sesión regenerando el id (evita fijación de sesión) y redirige al guardar
function iniciarSesion(req, res, usuario, destino) {
  req.session.regenerate((err) => {
    if (err) {
      console.error("Error al regenerar sesión:", err);
      return res.redirect('/inicio?error=error');
    }
    req.session.usuario = usuario;
    req.session.save((err2) => {
      if (err2) {
        console.error("Error al guardar sesión:", err2);
        return res.redirect('/inicio?error=error');
      }
      res.redirect(destino);
    });
  });
}

// Compara la contraseña con el hash guardado. Un usuario inexistente o sin contraseña (por ejemplo, un
// paciente cargado por admisión) se rechaza igual, sin revelar cuál de los dos datos está mal.
async function claveCorrecta(password, cuenta) {
  if (typeof password !== 'string' || !cuenta || !cuenta.password) return false;
  return bcrypt.compare(password, cuenta.password);
}

// Ruta raíz
function raiz(req, res) {
  res.redirect("/inicio");
}

// Avisos del inicio: admisión ve cuántos pacientes y pedidos esperan; el paciente, el estado de sus turnos
async function avisosInicio(usuario) {
  if (!usuario) return {};
  if (usuario.rol === 'admision') {
    return { incompletos: await pacientes.contarIncompletos(pool), pedidos: await turnos.contarSolicitados(pool) };
  }
  if (usuario.rol === 'medico') return { paraAceptar: await turnos.contarParaAceptar(pool, usuario.id) };
  if (usuario.rol === 'paciente') {
    const paciente = await pacientes.buscarPorId(pool, usuario.id);
    return { ...(await turnos.resumenPaciente(pool, usuario.id)), sinDni: !paciente || !paciente.dni };
  }
  return {};
}

// Ruta Inicio
async function inicio(req, res, next) {
  try {
    res.render('inicio/index', {
      success: req.query.success,
      nn: /^NN-\d+$/.test(req.query.nn) ? req.query.nn : null,
      error: req.query.error,
      avisos: await avisosInicio(req.session.usuario),
      showSidebar: false
    });
  } catch (err) {
    next(err);
  }
}

// Registro de Pacientes
async function registrarPaciente(req, res) {
  const { nombre, email, password, telefono, sexo } = req.body;

  const nombreOk = /^[A-Za-zÁÉÍÓÚáéíóúÑñ ]{2,60}$/.test(nombre);
  const emailOk = /^[^@]+@[^@]+\.[^@]+$/.test(email);
  const telOk = /^[0-9\-+ ]{8,20}$/.test(telefono);

  if (!nombreOk) return res.redirect('/inicio?error=Nombre inválido');
  if (!emailOk) return res.redirect('/inicio?error=Email inválido');
  if (!telOk) return res.redirect('/inicio?error=Teléfono inválido');

  try {
    if (await pacientes.existeEmail(pool, email)) return res.redirect('/inicio?error=usuario_existente');

    const hash = await bcrypt.hash(password, 10);
    await pacientes.registrar(pool, { nombre, email, hash, telefono, sexo });
    res.redirect('/inicio?success=paciente');
  } catch (err) {
    console.error("Error en registro paciente:", err);
    return res.redirect('/inicio?error=Ocurrió un error inesperado');
  }
}

// Registro del personal (médico, enfermero o admisión)
async function registrarPersonal(req, res) {
  const { nombre, usuario, email, password, codigo_registro } = req.body;
  const rol = ROLES_PERSONAL.includes(req.body.rol) ? req.body.rol : null;
  // La especialidad solo corresponde a los médicos
  const especialidad = rol === 'medico' ? req.body.especialidad : null;
  // Y el horario de turnos (mañana o tarde)
  const franja = rol === 'medico' ? req.body.franja : null;
  const CODIGO_CORRECTO = process.env.CODIGO_REGISTRO_STAFF || 'SOYMEDICO2024';

  if (!/^[A-Za-zÁÉÍÓÚáéíóúÑñ ]{2,60}$/.test(nombre))
    return res.redirect('/inicio?error=Nombre inválido');
  if (!/^[^@]+@[^@]+\.[^@]+$/.test(email))
    return res.redirect('/inicio?error=Email inválido');
  if (!/^[a-zA-Z0-9_]{4,}$/.test(usuario))
    return res.redirect('/inicio?error=Usuario inválido');
  if (!rol)
    return res.redirect('/inicio?error=Rol inválido');
  if (rol === 'medico' && !ESPECIALIDADES.includes(especialidad))
    return res.redirect('/inicio?error=Especialidad inválida');
  if (rol === 'medico' && !Object.hasOwn(FRANJAS, franja))
    return res.redirect('/inicio?error=Elegí el horario de turnos (mañana o tarde)');

  if (codigo_registro !== CODIGO_CORRECTO) {
    return res.redirect('/inicio?error=codigo');
  }

  try {
    if (await personal.existe(pool, usuario, email)) return res.redirect('/inicio?error=usuario_existente');

    const hash = await bcrypt.hash(password, 10);
    const id = await personal.registrar(pool, { nombre, usuario, email, hash, especialidad, franja, rol });

    iniciarSesion(req, res, {
      id,
      nombre,
      rol
    }, '/inicio?success=staff');
  } catch (err) {
    if (err.code === '23505') return res.redirect('/inicio?error=usuario_existente');
    console.error("Error en registro staff:", err);
    return res.redirect('/inicio?error=error');
  }
}

// Login del personal
async function loginPersonal(req, res) {
  const { usuario, password } = req.body;

  try {
    const empleado = await personal.buscarPorUsuario(pool, usuario);
    if (!await claveCorrecta(password, empleado)) return res.redirect('/inicio?error=credenciales');

    iniciarSesion(req, res, {
      id: empleado.id,
      nombre: empleado.nombre,
      rol: empleado.rol
    }, '/inicio');
  } catch (err) {
    console.error("Error en login staff:", err);
    res.redirect('/inicio?error=error');
  }
}

// Login del Paciente
async function loginPaciente(req, res) {
  const { email, password } = req.body;

  try {
    const paciente = await pacientes.buscarPorEmail(pool, email);
    if (!await claveCorrecta(password, paciente)) return res.redirect('/inicio?error=credenciales');

    iniciarSesion(req, res, {
      id: paciente.id,
      nombre: paciente.nombre,
      rol: 'paciente'
    }, '/mis-turnos');
  } catch (err) {
    console.error('Error en login paciente:', err);
    res.redirect('/inicio?error=error');
  }
}

// Logout
function logout(req, res) {
  req.session.destroy(() => res.redirect('/inicio'));
}

//  Procesar motivo de ingreso
function procesarIngreso(req, res) {
  const { motivo } = req.body;
  switch (motivo) {
    case "emergencia":
      return res.redirect("/admisiones?emergencia=true");
    case "cita":
      return res.redirect("/turno");
    case "derivacion":
      return res.redirect("/derivacion");
    default:
      return res.redirect("/inicio");
  }
}

module.exports = {
  raiz,
  inicio,
  registrarPaciente,
  registrarPersonal,
  loginPersonal,
  loginPaciente,
  logout,
  procesarIngreso
};
