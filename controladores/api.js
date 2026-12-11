const pool = require('../configuracion/conexionBD');
const internaciones = require('../modelos/internaciones');

//API Pacientes con internación activa por ala
async function pacientesPorAla(req, res) {
  const { ala } = req.query;

  try {
    res.json(await internaciones.pacientesPorAla(pool, ala));
  } catch (err) {
    console.error("Error en /api/pacientes-con-turno:", err);
    res.status(500).json([]);
  }
}

// Test de conexión a la base de datos
async function probarConexion(req, res, next) {
  try {
    const fecha = await pool.fechaServidor();
    res.send(`Conexión OK! Fecha actual: ${fecha}`);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  pacientesPorAla,
  probarConexion
};
