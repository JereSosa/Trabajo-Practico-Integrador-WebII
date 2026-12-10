const express = require("express");
const path = require("path");
const session = require("express-session");
const pool = require("./configuracion/conexionBD");
const PgSessionStore = require("./configuracion/sesionStore");
const { soloDoctor } = require("./middlewares/auth");
require("dotenv").config();

const app = express();

// Middleware configuración general
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, "publico")));
app.set("view engine", "pug");
app.set("views", path.join(__dirname, "vistas"));

// Serializa datos para incrustarlos de forma segura dentro de un <script>
app.locals.jsonSeguro = (v) => JSON.stringify(v)
  .replace(/</g, '\\u003c')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');

// Configuración de sesión (guardada en PostgreSQL para que funcione en Vercel)
const enVercel = Boolean(process.env.VERCEL);
app.set('trust proxy', 1);
app.use(session({
  store: new PgSessionStore(pool),
  secret: 'clave_super_segura',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: enVercel,
    maxAge: 1000 * 60 * 60 * 8
  }
}));

// Usuario de la sesión disponible en todas las vistas
app.use((req, res, next) => {
  res.locals.usuario = req.session.usuario || null;
  next();
});

// Rutas
app.use(require('./rutas/auth'));
app.use(require('./rutas/turnos'));
app.use(require('./rutas/derivaciones'));
app.use(require('./rutas/pacientes'));
app.use(require('./rutas/habitaciones'));

// Mostrar lista de alas
app.get("/alas", soloDoctor, async (req, res) => {
  try {
    const { rows: alas } = await pool.query("SELECT id, nombre FROM alas ORDER BY id");
    res.render("habitaciones/alas", {
      alas,
      success: req.query.success,
      error: req.query.error,
      showSidebar: true
    });
  } catch (err) {
    console.error("ERROR en GET /alas:", err);
    res.redirect("/alas?error=Ocurrió un error al cargar las alas");
  }
});

// Crear nueva ala
app.post("/alas", soloDoctor, async (req, res) => {
  const { nombre } = req.body;
  try {
    await pool.query("INSERT INTO alas (nombre) VALUES ($1)", [nombre]);
    res.redirect("/alas?success=ala_creada");
  } catch (err) {
    console.error("ERROR en POST /alas:", err);
    res.redirect("/alas?error=No se pudo crear el ala");
  }
});

//editar ala
app.post("/alas/:id/edit", soloDoctor, async (req, res) => {
  const { id } = req.params;
  const { nombre } = req.body;

  try {
    await pool.query("UPDATE alas SET nombre = $1 WHERE id = $2", [nombre, id]);
    res.redirect("/alas?success=ala_modificada");
  } catch (err) {
    console.error("ERROR en POST /alas/:id/edit:", err);
    res.redirect("/alas?error=No se pudo modificar el ala");
  }
});
// Eliminar ala
app.post("/alas/:id/delete", soloDoctor, async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query("DELETE FROM alas WHERE id = $1", [id]);
    res.redirect("/alas?success=ala_eliminada");
  } catch (err) {
    console.error("ERROR en POST /alas/:id/delete:", err);
    res.redirect("/alas?error=No se pudo eliminar el ala");
  }
});

//Emergencias
app.get('/emergencia', (req, res) => {
  res.render('admisiones/emergencia', { error: req.query.error });
});

// Procesar formulario de emergencia
app.post('/emergencia/asignar', async (req, res) => {
  const { motivo, sexo } = req.body;
  const SIN_CAMAS = '/emergencia?error=No hay camas de emergencia disponibles';

  if (sexo !== 'M' && sexo !== 'F') return res.redirect('/emergencia?error=Sexo inválido');

  try {
    // Selección, registro y ocupación de la cama en una sola transacción
    const camaId = await pool.enTransaccion(async (client) => {
      // Cama libre e higienizada en Emergencias del mismo sexo (o sin sexo asignado).
      // FOR UPDATE SKIP LOCKED evita que dos pedidos simultáneos tomen la misma cama.
      const result = await client.query(`
        SELECT camas.id
        FROM camas
        JOIN habitaciones ON habitaciones.id = camas.habitacion_id
        JOIN alas ON alas.id = habitaciones.ala_id
        WHERE alas.nombre ILIKE 'Emergencias'
          AND camas.estado = 'libre_higienizada'
          AND (camas.sexo IS NULL OR camas.sexo = $1)
        ORDER BY camas.id
        LIMIT 1
        FOR UPDATE OF camas SKIP LOCKED
      `, [sexo]);

      if (result.rows.length === 0) return null;
      const id = result.rows[0].id;

      await client.query(
        'INSERT INTO emergencias (motivo, sexo, cama_id) VALUES ($1, $2, $3)',
        [motivo, sexo, id]
      );
      await client.query(
        "UPDATE camas SET estado = 'ocupada', sexo = $1 WHERE id = $2",
        [sexo, id]
      );
      return id;
    });

    if (!camaId) return res.redirect(SIN_CAMAS);

    res.redirect('/habitaciones?emergencia_ok=1');
  } catch (err) {
    console.error("Error al registrar emergencia:", err);
    res.status(500).send("Error al asignar cama de emergencia.");
  }
});

//API Pacientes con internación activa por ala
app.get("/api/pacientes-con-turno", soloDoctor, async (req, res) => {
  const { ala } = req.query;

  try {
    const { rows } = await pool.query(`
      SELECT p.id, p.nombre, p.dni
      FROM internaciones i
      JOIN pacientes p ON p.id = i.paciente_id
      JOIN habitaciones h ON h.id = i.habitacion_id
      JOIN alas a ON a.id = h.ala_id
      WHERE a.nombre = $1
        AND i.fecha_egreso IS NULL
      ORDER BY p.nombre
    `, [ala]);

    res.json(rows);
  } catch (err) {
    console.error("Error en /api/pacientes-con-turno:", err);
    res.status(500).json([]);
  }
});

// Test de conexión a la base de datos
app.get("/test-db", soloDoctor, async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT NOW()");
    res.send(`Conexión OK! Fecha actual: ${rows[0].now}`);
  } catch (err) {
    console.error("Error en conexión:", err);
    res.status(500).send("Error en la conexión a la base de datos");
  }
});

//INIcio del servidor (solo en ejecución local; en Vercel se exporta la app)
const PUERTO = process.env.PUERTO || 3000;

if (require.main === module) {
  app.listen(PUERTO, () => {
    console.log(`Servidor corriendo en http://localhost:${PUERTO}`);
  });
}

module.exports = app;
