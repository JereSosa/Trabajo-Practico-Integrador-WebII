// Roles del personal (tabla medicos) y del paciente
const ROLES_PERSONAL = ['medico', 'enfermero', 'admision'];

// Control de acceso por rol: admite varios roles (redirige en GET, 403 en el resto de métodos)
function requiereRol(...roles) {
  return (req, res, next) => {
    const usuario = req.session && req.session.usuario;
    if (usuario && roles.includes(usuario.rol)) return next();
    if (req.method === 'GET') return res.redirect('/inicio?error=acceso_denegado');
    res.status(403).send('Acceso denegado');
  };
}

const soloMedico = requiereRol('medico');
const soloAdmision = requiereRol('admision');
const soloPaciente = requiereRol('paciente');
const personal = requiereRol(...ROLES_PERSONAL);
const medicoOAdmision = requiereRol('medico', 'admision');
const medicoOEnfermero = requiereRol('medico', 'enfermero');

module.exports = {
  ROLES_PERSONAL,
  requiereRol,
  soloMedico,
  soloAdmision,
  soloPaciente,
  personal,
  medicoOAdmision,
  medicoOEnfermero
};
