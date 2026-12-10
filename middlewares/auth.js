// Control de acceso por rol (redirige en GET, 403 en el resto de métodos)
function requiereRol(rol) {
  return (req, res, next) => {
    if (req.session.usuario && req.session.usuario.rol === rol) return next();
    if (req.method === 'GET') return res.redirect('/inicio?error=acceso_denegado');
    res.status(403).send('Acceso denegado');
  };
}
const soloDoctor = requiereRol('doctor');
const soloPaciente = requiereRol('paciente');

module.exports = { requiereRol, soloDoctor, soloPaciente };
