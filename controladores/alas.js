const pool = require('../configuracion/conexionBD');
const alas = require('../modelos/alas');

// Mostrar lista de alas
async function listar(req, res) {
  try {
    res.render("habitaciones/alas", {
      alas: await alas.listar(pool),
      success: req.query.success,
      error: req.query.error,
      showSidebar: true
    });
  } catch (err) {
    console.error("ERROR en GET /alas:", err);
    res.redirect("/alas?error=Ocurrió un error al cargar las alas");
  }
}

// Crear nueva ala
async function crear(req, res) {
  const { nombre } = req.body;
  try {
    await alas.crear(pool, nombre);
    res.redirect("/alas?success=ala_creada");
  } catch (err) {
    console.error("ERROR en POST /alas:", err);
    res.redirect("/alas?error=No se pudo crear el ala");
  }
}

// Editar ala
async function editar(req, res) {
  const { id } = req.params;
  const { nombre } = req.body;

  try {
    await alas.editar(pool, id, nombre);
    res.redirect("/alas?success=ala_modificada");
  } catch (err) {
    console.error("ERROR en POST /alas/:id/edit:", err);
    res.redirect("/alas?error=No se pudo modificar el ala");
  }
}

// Eliminar ala
async function eliminar(req, res) {
  const { id } = req.params;
  try {
    await alas.eliminar(pool, id);
    res.redirect("/alas?success=ala_eliminada");
  } catch (err) {
    // Alguna de sus habitaciones figura en una internación
    if (err.code === '23503') {
      return res.redirect("/alas?error=" + encodeURIComponent("No se puede eliminar: el ala tiene internaciones registradas."));
    }
    console.error("ERROR en POST /alas/:id/delete:", err);
    res.redirect("/alas?error=No se pudo eliminar el ala");
  }
}

module.exports = {
  listar,
  crear,
  editar,
  eliminar
};
