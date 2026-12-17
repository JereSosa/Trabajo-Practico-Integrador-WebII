const express = require("express");
const path = require("path");
const session = require("express-session");
const pool = require("./configuracion/conexionBD");
const PgSessionStore = require("./configuracion/sesionStore");
const { normalizarSesion } = require("./middlewares/auth");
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

// Lista de especialidades para los formularios (registro del personal, turnos)
app.locals.ESPECIALIDADES = require('./utilidades/etiquetas').ESPECIALIDADES;

// Valores frecuentes para la carga rápida de la ficha clínica
app.locals.OPCIONES = require('./utilidades/opciones');
app.locals.OBRAS_SOCIALES = require('./utilidades/obraSocial').OBRAS_SOCIALES;
app.locals.FRANJAS = require('./modelos/horarios').FRANJAS;
// Cuentas de prueba para el panel "Developer" (solo local o con MODO_DEMO=1, porque muestra contraseñas)
const demo = require('./utilidades/demo');
app.locals.DEMO = demo.panelDemoVisible() ? demo : null;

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

// Usuario de la sesión disponible en todas las vistas (las sesiones viejas 'doctor' pasan a 'medico')
app.use(normalizarSesion);
app.use((req, res, next) => {
  res.locals.usuario = req.session.usuario || null;
  next();
});

// Rutas
app.use(require('./rutas/auth'));
app.use(require('./rutas/turnos'));
app.use(require('./rutas/portal'));
app.use(require('./rutas/derivaciones'));
app.use(require('./rutas/pacientes'));
app.use(require('./rutas/admisiones'));
app.use(require('./rutas/habitaciones'));
app.use(require('./rutas/alas'));
app.use(require('./rutas/emergencias'));
app.use(require('./rutas/historial'));
app.use(require('./rutas/internaciones'));
app.use(require('./rutas/tratamientos'));
app.use(require('./rutas/api'));

// Responde con la página de error, o con JSON si lo pidió un fetch/XHR
function responderError(req, res, estado, titulo, mensaje) {
  if (req.xhr || !(req.get('Accept') || '').includes('text/html')) {
    return res.status(estado).json({ error: mensaje });
  }
  res.status(estado).render('error', { codigo: estado, titulo, mensaje });
}

// 404: ninguna ruta coincidió
app.use((req, res) => {
  responderError(req, res, 404, 'Página no encontrada', 'La dirección solicitada no existe.');
});

// 500: errores no controlados (nunca se expone el detalle al cliente)
app.use((err, req, res, next) => {
  console.error(`Error en ${req.method} ${req.originalUrl}:`, err);
  if (res.headersSent) return next(err);
  responderError(req, res, 500, 'Algo salió mal', 'Ocurrió un error inesperado. Intente nuevamente en unos minutos.');
});

//INIcio del servidor (solo en ejecución local; en Vercel se exporta la app)
const PUERTO = process.env.PUERTO || 3000;

if (require.main === module) {
  app.listen(PUERTO, () => {
    console.log(`Servidor corriendo en http://localhost:${PUERTO}`);
  });
}

module.exports = app;
