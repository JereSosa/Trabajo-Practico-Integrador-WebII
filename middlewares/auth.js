// Roles del personal (tabla medicos) y del paciente
const ROLES_PERSONAL = ['medico', 'enfermero', 'admision'];

// Las sesiones viejas guardaban 'doctor': se tratan como 'medico'
function normalizarRol(rol) {
  return rol === 'doctor' ? 'medico' : rol;
}

// Normaliza el rol de la sesión (para que las vistas y las rutas vean siempre el mismo valor)
function normalizarSesion(req, res, next) {
  const usuario = req.session && req.session.usuario;
  if (usuario) usuario.rol = normalizarRol(usuario.rol);
  next();
}

// Control de acceso por rol: admite varios roles (redirige en GET, 403 en el resto de métodos)
function requiereRol(...roles) {
  return (req, res, next) => {
    const usuario = req.session && req.session.usuario;
    if (usuario && roles.includes(normalizarRol(usuario.rol))) return next();
    if (req.method === 'GET') return res.redirect('/inicio?error=acceso_denegado');
    res.status(403).send('Acceso denegado');
  };
}

const soloMedico = requiereRol('medico');
const soloDoctor = soloMedico; // alias transitorio hasta ajustar cada ruta
const soloPaciente = requiereRol('paciente');
const personal = requiereRol(...ROLES_PERSONAL);
const medicoOAdmision = requiereRol('medico', 'admision');
const medicoOEnfermero = requiereRol('medico', 'enfermero');

module.exports = {
  ROLES_PERSONAL,
  normalizarRol,
  normalizarSesion,
  requiereRol,
  soloMedico,
  soloDoctor,
  soloPaciente,
  personal,
  medicoOAdmision,
  medicoOEnfermero
};
