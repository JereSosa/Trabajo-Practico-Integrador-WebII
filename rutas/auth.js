const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../configuracion/conexionBD');
const { ROLES_PERSONAL } = require('../middlewares/auth');

const router = express.Router();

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
router.get("/", (req, res) => res.redirect("/inicio"));

// Ruta Inicio
router.get('/inicio', (req, res) => {
  res.render('inicio/index', {
    success: req.query.success,
    nn: /^NN-\d+$/.test(req.query.nn) ? req.query.nn : null,
    error: req.query.error,
    showSidebar: false
  });
});

// Registro de Pacientes
router.post('/registro-paciente', async (req, res) => {
  const { nombre, email, password, telefono, sexo } = req.body;

  const nombreOk = /^[A-Za-zÁÉÍÓÚáéíóúÑñ ]{2,60}$/.test(nombre);
  const emailOk = /^[^@]+@[^@]+\.[^@]+$/.test(email);
  const telOk = /^[0-9\-+ ]{8,20}$/.test(telefono);

  if (!nombreOk) return res.redirect('/inicio?error=Nombre inválido');
  if (!emailOk) return res.redirect('/inicio?error=Email inválido');
  if (!telOk) return res.redirect('/inicio?error=Teléfono inválido');

  try {
    const existe = await pool.query('SELECT 1 FROM pacientes WHERE email = $1', [email]);
    if (existe.rowCount) return res.redirect('/inicio?error=usuario_existente');

    const hash = await bcrypt.hash(password, 10);
    await pool.query(
      'INSERT INTO pacientes (nombre, email, password, telefono, sexo) VALUES ($1, $2, $3, $4, $5)',
      [nombre, email, hash, telefono, sexo]
    );
    res.redirect('/inicio?success=paciente');
  } catch (err) {
    console.error("Error en registro paciente:", err);
    return res.redirect('/inicio?error=Ocurrió un error inesperado');
  }
});

// Registro del personal (médico, enfermero o admisión)
router.post('/registro-staff', async (req, res) => {
  const { nombre, usuario, email, password, codigo_registro } = req.body;
  const rol = ROLES_PERSONAL.includes(req.body.rol) ? req.body.rol : null;
  // La especialidad solo corresponde a los médicos
  const especialidad = rol === 'medico' ? (req.body.especialidad || '').trim() : null;
  const CODIGO_CORRECTO = process.env.CODIGO_REGISTRO_STAFF || 'SOYMEDICO2024';

  if (!/^[A-Za-zÁÉÍÓÚáéíóúÑñ ]{2,60}$/.test(nombre))
    return res.redirect('/inicio?error=Nombre inválido');
  if (!/^[^@]+@[^@]+\.[^@]+$/.test(email))
    return res.redirect('/inicio?error=Email inválido');
  if (!/^[a-zA-Z0-9_]{4,}$/.test(usuario))
    return res.redirect('/inicio?error=Usuario inválido');
  if (!rol)
    return res.redirect('/inicio?error=Rol inválido');
  if (rol === 'medico' && !/^[A-Za-zÁÉÍÓÚáéíóúÑñ ]{2,60}$/.test(especialidad))
    return res.redirect('/inicio?error=Especialidad inválida');

  if (codigo_registro !== CODIGO_CORRECTO) {
    return res.redirect('/inicio?error=codigo');
  }

  try {
    const existe = await pool.query(
      'SELECT 1 FROM medicos WHERE usuario = $1 OR email = $2',
      [usuario, email]
    );
    if (existe.rowCount) return res.redirect('/inicio?error=usuario_existente');

    const hash = await bcrypt.hash(password, 10);
    const nuevoMedico = await pool.query(
      'INSERT INTO medicos (nombre, usuario, email, password, especialidad, rol) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
      [nombre, usuario, email, hash, especialidad, rol]
    );

    iniciarSesion(req, res, {
      id: nuevoMedico.rows[0].id,
      nombre,
      rol
    }, '/inicio?success=staff');
  } catch (err) {
    if (err.code === '23505') return res.redirect('/inicio?error=usuario_existente');
    console.error("Error en registro staff:", err);
    return res.redirect('/inicio?error=error');
  }
});

// Login del personal
router.post('/login/staff', async (req, res) => {
  const { usuario, password } = req.body;

  try {
    const result = await pool.query(
      'SELECT * FROM medicos WHERE usuario = $1 OR email = $1',
      [usuario]
    );

    const medico = result.rows[0];
    if (!await claveCorrecta(password, medico)) return res.redirect('/inicio?error=credenciales');

    iniciarSesion(req, res, {
      id: medico.id,
      nombre: medico.nombre,
      rol: medico.rol
    }, '/inicio');
  } catch (err) {
    console.error("Error en login staff:", err);
    res.redirect('/inicio?error=error');
  }
});

// Login del Paciente
router.post('/login/paciente', async (req, res) => {
  const { email, password } = req.body;

  try {
    const result = await pool.query('SELECT * FROM pacientes WHERE email = $1', [email]);
    const paciente = result.rows[0];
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
});

// Logout
router.get('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/inicio'));
});

//  Procesar motivo de ingreso
router.post("/proceso-ingreso", (req, res) => {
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
});

module.exports = router;
