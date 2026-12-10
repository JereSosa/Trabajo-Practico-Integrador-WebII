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
app.use(require('./rutas/emergencias'));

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
