const express = require("express");
const path = require("path");
const bcrypt = require("bcryptjs");
const session = require("express-session");
const pool = require("./configuracion/conexionBD");
const PgSessionStore = require("./configuracion/sesionStore");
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

// Ruta raíz
app.get("/", (req, res) => res.redirect("/inicio"));

// Ruta Inicio
app.get('/inicio', (req, res) => {
  res.render('inicio/index', {
    success: req.query.success,
    error: req.query.error,
    showSidebar: false
  });
});

// Registro de Pacientes
app.post('/registro-paciente', async (req, res) => {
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

// Registro del Staff Médico
app.post('/registro-staff', async (req, res) => {
  const { nombre, usuario, email, password, especialidad, codigo_registro } = req.body;
  const CODIGO_CORRECTO = process.env.CODIGO_REGISTRO_STAFF || 'SOYMEDICO2024';

  if (!/^[A-Za-zÁÉÍÓÚáéíóúÑñ ]{2,60}$/.test(nombre))
    return res.redirect('/inicio?error=Nombre inválido');
  if (!/^[^@]+@[^@]+\.[^@]+$/.test(email))
    return res.redirect('/inicio?error=Email inválido');
  if (!/^[a-zA-Z0-9_]{4,}$/.test(usuario))
    return res.redirect('/inicio?error=Usuario inválido');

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
      'INSERT INTO medicos (nombre, usuario, email, password, especialidad) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [nombre, usuario, email, hash, especialidad]
    );

    iniciarSesion(req, res, {
      id: nuevoMedico.rows[0].id,
      nombre,
      rol: 'doctor'
    }, '/inicio?success=staff');
  } catch (err) {
    console.error("Error en registro staff:", err);
    return res.redirect('/inicio?error=usuario_existente');
  }
});

// Login del Staff Médico
app.post('/login/staff', async (req, res) => {
  const { usuario, password } = req.body;

  try {
    const result = await pool.query(
      'SELECT * FROM medicos WHERE usuario = $1 OR email = $1',
      [usuario]
    );

    if (!result.rowCount) return res.redirect('/inicio?error=usuario_existente');

    const medico = result.rows[0];
    const valido = await bcrypt.compare(password, medico.password);
    if (!valido) return res.redirect('/inicio?error=error');

    iniciarSesion(req, res, {
      id: medico.id,
      nombre: medico.nombre,
      rol: 'doctor'
    }, '/inicio');
  } catch (err) {
    console.error("Error en login staff:", err);
    res.redirect('/inicio?error=error');
  }
});

// Login del Paciente
app.post('/login/paciente', async (req, res) => {
  const { email, password } = req.body;

  try {
    const result = await pool.query('SELECT * FROM pacientes WHERE email = $1', [email]);
    if (!result.rowCount) return res.redirect('/inicio?error=no_encontrado');

    const paciente = result.rows[0];
    const valido = await bcrypt.compare(password, paciente.password);
    if (!valido) return res.redirect('/inicio?error=error');

    iniciarSesion(req, res, {
      id: paciente.id,
      nombre: paciente.nombre,
      rol: 'paciente'
    }, '/turno');
  } catch (err) {
    console.error('Error en login paciente:', err);
    res.redirect('/inicio?error=error');
  }
});

// Logout
app.get('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/inicio'));
});

// Turno de Paciente
app.get("/turno", soloPaciente, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM pacientes WHERE id = $1', [req.session.usuario.id]);
    res.render("admisiones/turno", { pacienteSeleccionado: result.rows[0], error: req.query.error });
  } catch (err) {
    console.error("Error en GET /turno:", err);
    res.status(500).send("Error al cargar el turno");
  }
});

// Mostrar pacientes y emergencias
// Mostrar pacientes y emergencias
app.get("/pacientes", soloDoctor, async (req, res) => {
  try {
    const { rows: pacientes } = await pool.query(`
      SELECT p.id, p.nombre, p.telefono,
             m.nombre AS medico_derivante,
             COALESCE(
               (SELECT motivo FROM internaciones WHERE paciente_id = p.id AND fecha_egreso IS NULL ORDER BY fecha_ingreso DESC LIMIT 1),
               (SELECT motivo_derivacion FROM derivaciones WHERE paciente_id = p.id ORDER BY creado_en DESC LIMIT 1),
               (SELECT motivo_turno FROM turnos WHERE paciente_id = p.id ORDER BY fecha DESC LIMIT 1)
             ) AS motivo,
             c.id AS cama_id,
             h.nombre AS habitacion,
             a.nombre AS ala
      FROM pacientes p
      LEFT JOIN derivaciones d ON d.paciente_id = p.id
      LEFT JOIN medicos m ON m.id = d.medico_id
      LEFT JOIN camas c ON c.paciente_id = p.id
      LEFT JOIN habitaciones h ON h.id = c.habitacion_id
      LEFT JOIN alas a ON a.id = h.ala_id
      GROUP BY p.id, m.nombre, c.id, h.nombre, a.nombre
      ORDER BY p.id;
    `);

    const { rows: emergencias } = await pool.query(`
      SELECT sexo, motivo, cama_id
      FROM emergencias
      ORDER BY id DESC
      LIMIT 10;
    `);

    res.render("pacientes/index", {
      pacientes,
      emergencias,
      showSidebar: false,
      success: req.query.success
    });
  } catch (err) {
    console.error("Error en GET /pacientes:", err);
    res.status(500).send("Error al cargar pacientes");
  }
});

// Editar paciente
app.get("/pacientes/:id/editar", soloDoctor, async (req, res) => {
  try {
    const { id } = req.params;

    const pacienteQuery = await pool.query(`
      SELECT p.*, d.medico_id, d.motivo_derivacion,
             m.nombre AS medico_derivante, 
             a.nombre AS ala, h.nombre AS habitacion, c.id AS cama_id
      FROM pacientes p
      LEFT JOIN derivaciones d ON d.paciente_id = p.id
      LEFT JOIN medicos m ON m.id = d.medico_id
      LEFT JOIN camas c ON c.paciente_id = p.id
      LEFT JOIN habitaciones h ON h.id = c.habitacion_id
      LEFT JOIN alas a ON a.id = h.ala_id
      WHERE p.id = $1 LIMIT 1;
    `, [id]);

    const medicosQuery = await pool.query("SELECT id, nombre FROM medicos ORDER BY nombre");

    res.render("pacientes/formulario", {
      paciente: pacienteQuery.rows[0],
      medicos: medicosQuery.rows
    });
  } catch (err) {
    console.error("Error en GET editar paciente:", err);
    res.status(500).send("Error al cargar datos del paciente");
  }
});

// Actualizar paciente y derivación
app.post("/pacientes/:id", soloDoctor, async (req, res) => {
  const { id } = req.params;
  const { nombre, telefono, medico_id, motivo_derivacion } = req.body;

  try {
    await pool.query(
      "UPDATE pacientes SET nombre = $1, telefono = $2 WHERE id = $3",
      [nombre, telefono, id]
    );

    const derivacionExistente = await pool.query(
      "SELECT 1 FROM derivaciones WHERE paciente_id = $1",
      [id]
    );

    if (medico_id) {
      if (derivacionExistente.rowCount) {
        await pool.query(
          "UPDATE derivaciones SET medico_id = $1, motivo_derivacion = COALESCE(NULLIF($2, ''), motivo_derivacion) WHERE paciente_id = $3",
          [medico_id, (motivo_derivacion || '').trim(), id]
        );
      } else {
        await pool.query(
          "INSERT INTO derivaciones (paciente_id, medico_id, motivo_derivacion, creado_en) VALUES ($1, $2, $3, NOW())",
          [id, medico_id, (motivo_derivacion || '').trim() || 'Sin especificar']
        );
      }
    }

    res.redirect("/pacientes?success=1");
  } catch (err) {
    console.error("Error al actualizar paciente:", err);
    res.status(500).send("Error al actualizar paciente");
  }
});

// Eliminar paciente
app.post("/pacientes/:id/eliminar", soloDoctor, async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query("DELETE FROM pacientes WHERE id = $1", [id]);
    res.redirect("/pacientes");
  } catch (err) {
    console.error("Error al eliminar paciente:", err);
    res.status(500).send("Error al eliminar paciente");
  }
});

// Admisiones (solo médicos)
app.get("/admisiones", soloDoctor, (req, res) => {
  res.render("admisiones/formulario");
});

app.post("/admisiones", soloDoctor, async (req, res) => {
  const {
    nombre,
    direccion,
    telefono,
    contacto_emergencia,
    fecha_nacimiento,
    obra_social,
    sexo,
    dni,
    tipo_sangre,
    motivo
  } = req.body;

  try {
    // Paciente y derivación se guardan juntos o no se guarda nada
    await pool.enTransaccion(async (client) => {
      const result = await client.query(`
        INSERT INTO pacientes (nombre, direccion, telefono, contacto_emergencia, fecha_nacimiento, obra_social, sexo, dni, tipo_sangre)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        RETURNING id
      `, [nombre, direccion, telefono, contacto_emergencia, fecha_nacimiento, obra_social, sexo, dni, tipo_sangre]);

      const pacienteId = result.rows[0].id;

      //Guardar el motivo como derivación genérica
      await client.query(`
        INSERT INTO derivaciones (paciente_id, motivo_derivacion, creado_en)
        VALUES ($1, $2, NOW())
      `, [pacienteId, motivo]);
    });

    res.redirect("/inicio?success=admitido");
  } catch (error) {
    console.error("Error al registrar admisión:", error);
    res.status(500).send("Error al registrar paciente admitido.");
  }
});



//  Procesar motivo de ingreso
app.post("/proceso-ingreso", (req, res) => {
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

// Convierte cadenas vacías en null para usarlas con COALESCE
const vacioANull = (v) => (typeof v === 'string' && v.trim() === '' ? null : v);

app.post("/turno-nuevo", soloPaciente, async (req, res) => {
  const {
    direccion, telefono, contacto_emergencia, fecha_nacimiento,
    obra_social, sexo, motivo_turno, dni, tipo_sangre
  } = req.body;
  const pacienteId = req.session.usuario.id;

  try {
    // Completa solo los datos que le faltan al paciente de la sesión
    await pool.query(
      `UPDATE pacientes SET
         dni = COALESCE(dni, $1),
         tipo_sangre = COALESCE(tipo_sangre, $2),
         direccion = COALESCE(direccion, $3),
         contacto_emergencia = COALESCE(contacto_emergencia, $4),
         fecha_nacimiento = COALESCE(fecha_nacimiento, $5),
         obra_social = COALESCE(obra_social, $6),
         telefono = COALESCE(telefono, $7),
         sexo = COALESCE(sexo, $8)
       WHERE id = $9`,
      [
        vacioANull(dni), vacioANull(tipo_sangre), vacioANull(direccion),
        vacioANull(contacto_emergencia), vacioANull(fecha_nacimiento),
        vacioANull(obra_social), vacioANull(telefono), vacioANull(sexo),
        pacienteId
      ]
    );

    // Buscar si ya tiene un turno activo
    const turnoExistente = await pool.query(`
      SELECT id, motivo_turno
      FROM turnos
      WHERE paciente_id = $1
      ORDER BY fecha DESC
      LIMIT 1
    `, [pacienteId]);

    if (turnoExistente.rowCount > 0) {
      const result = await pool.query('SELECT * FROM pacientes WHERE id = $1', [pacienteId]);
      return res.render("admisiones/turno-confirmar", {
        pacienteSeleccionado: result.rows[0],
        turnoAnterior: turnoExistente.rows[0],
        nuevoMotivo: motivo_turno
      });
    }

    // Si no hay turno activo, insertar uno nuevo
    await pool.query(
      `INSERT INTO turnos (paciente_id, motivo_turno, fecha) VALUES ($1, $2, NOW())`,
      [pacienteId, motivo_turno]
    );

    res.redirect("/inicio?success=turno");
  } catch (error) {
    if (error.code === '23505') return res.redirect('/turno?error=El DNI ya está registrado');
    console.error("Error al registrar turno:", error);
    res.status(500).send("Error al registrar el turno");
  }
});

//post de turno confirmado
app.post("/turno-confirmado", soloPaciente, async (req, res) => {
  const { motivo_turno } = req.body;
  const pacienteId = req.session.usuario.id;

  try {
    const existente = await pool.query(`
      SELECT id FROM turnos WHERE paciente_id = $1 ORDER BY fecha DESC LIMIT 1
    `, [pacienteId]);

    if (existente.rowCount > 0) {
      // Actualiza el turno más reciente en vez de crear uno nuevo
      await pool.query(`
        UPDATE turnos SET motivo_turno = $1, fecha = NOW() WHERE id = $2
      `, [motivo_turno, existente.rows[0].id]);
    } else {
      // Si no hay turno previo, lo crea
      await pool.query(
        `INSERT INTO turnos (paciente_id, motivo_turno, fecha) VALUES ($1, $2, NOW())`,
        [pacienteId, motivo_turno]
      );
    }

    res.redirect("/inicio?success=turno_reemplazado");
  } catch (error) {
    console.error("Error al confirmar turno:", error);
    res.status(500).send("Error al confirmar el turno");
  }
});



//Derivación médica 
app.get("/derivacion", soloDoctor, async (req, res) => {
  try {
    await pool.query("SET client_encoding = 'UTF8';");
    const { rows: pacientes } = await pool.query(
      "SELECT id, nombre FROM pacientes ORDER BY nombre"
    );
    const { rows: medicos } = await pool.query(
      "SELECT id, nombre FROM medicos ORDER BY nombre"
    );
    res.render("admisiones/derivacion", { pacientes, medicos });
  } catch (err) {
    console.error("ERROR en /derivacion:", err);
    res.status(500).send("Error al cargar datos");
  }
});

app.post('/derivacion-nuevo', soloDoctor, async (req, res) => {
  const { paciente_id, medico_id, motivo_derivacion, especialidad_derivacion } = req.body;

  try {
    // Actualizar o insertar la derivación
    const existente = await pool.query(`
      SELECT id FROM derivaciones WHERE paciente_id = $1
    `, [paciente_id]);

    if (existente.rowCount > 0) {
      await pool.query(`
        UPDATE derivaciones 
        SET medico_id = $1, motivo_derivacion = $2, especialidad_derivacion = $3, creado_en = NOW()
        WHERE paciente_id = $4
      `, [medico_id, motivo_derivacion, especialidad_derivacion, paciente_id]);
    } else {
      await pool.query(`
        INSERT INTO derivaciones (paciente_id, medico_id, motivo_derivacion, especialidad_derivacion, creado_en)
        VALUES ($1, $2, $3, $4, NOW())
      `, [paciente_id, medico_id, motivo_derivacion, especialidad_derivacion]);
    }

    // Además, actualizar el último turno con el nuevo motivo derivado
    await pool.query(`
      UPDATE turnos SET motivo_turno = $1, fecha = NOW()
      WHERE paciente_id = $2 
      AND fecha = (SELECT MAX(fecha) FROM turnos WHERE paciente_id = $2)
    `, [motivo_derivacion, paciente_id]);

    res.sendStatus(200);
  } catch (err) {
    console.error('Error al registrar derivación:', err);
    res.status(500).send('Error al registrar derivación');
  }
});



//Habitaciones y camas

//funcion para calcular edad
function calcularEdad(fecha) {
  const f = new Date(fecha);
  const hoy = new Date();
  let edad = hoy.getFullYear() - f.getFullYear();
  if (hoy.getMonth() < f.getMonth() || (hoy.getMonth() === f.getMonth() && hoy.getDate() < f.getDate())) {
    edad--;
  }
  return edad;
}

//Listar habitaciones, camas y pacientes disponibles
app.get("/habitaciones", soloDoctor, async (req, res) => {
  const result = await pool.query(`
    SELECT a.id AS ala_id, a.nombre AS ala,
           h.id AS hab_id, h.nombre AS habitacion,
           c.id AS cama_id, c.estado, c.sexo,
           p.id AS paciente_id, p.nombre AS paciente_nombre, p.dni, p.tipo_sangre, p.sexo AS paciente_sexo,
           p.fecha_nacimiento, d.motivo_derivacion, t.motivo_turno
    FROM alas a
    LEFT JOIN habitaciones h ON h.ala_id = a.id
    LEFT JOIN camas c ON c.habitacion_id = h.id
    LEFT JOIN pacientes p ON p.id = c.paciente_id
    LEFT JOIN derivaciones d ON d.paciente_id = p.id
    LEFT JOIN turnos t ON t.paciente_id = p.id
    ORDER BY a.id, h.id, c.id
  `);

  const data = {};
  const camas = [];

  result.rows.forEach(r => {
    if (!data[r.ala_id]) data[r.ala_id] = { nombre: r.ala, habitaciones: {} };

    if (r.hab_id) {
      const ala = data[r.ala_id];
      if (!ala.habitaciones[r.hab_id]) {
        ala.habitaciones[r.hab_id] = { nombre: r.habitacion, camas: [] };
      }

      const paciente = r.paciente_id ? {
        id: r.paciente_id,
        nombre: r.paciente_nombre,
        dni: r.dni,
        tipo_sangre: r.tipo_sangre,
        sexo: r.paciente_sexo,
        edad: r.fecha_nacimiento ? calcularEdad(r.fecha_nacimiento) : '-',
        motivo: r.motivo_derivacion || r.motivo_turno || 'Emergencia'
      } : null;

      const cama = {
        id: r.cama_id,
        estado: r.estado,
        sexo: r.sexo,
        paciente
      };

      // Agregar al array global camas[] solo si no existe
        const yaExisteEnCamas = camas.some(c => c.id === r.cama_id);
        if (!yaExisteEnCamas) {
        camas.push(cama);
        }

        // Agregar al array de la habitación solo si no existe
        const camasHabitacion = ala.habitaciones[r.hab_id].camas;
        const yaExisteEnHabitacion = camasHabitacion.some(c => c.id === r.cama_id);
        if (!yaExisteEnHabitacion) {
        camasHabitacion.push(cama);
        }
    }
  });

  const pacientes_disponibles = (await pool.query(`
    SELECT id, nombre, dni, tipo_sangre, sexo, fecha_nacimiento,
      (SELECT motivo_derivacion FROM derivaciones WHERE paciente_id = pacientes.id ORDER BY creado_en DESC LIMIT 1) as motivo_derivacion
    FROM pacientes
    WHERE id NOT IN (SELECT paciente_id FROM camas WHERE paciente_id IS NOT NULL)
    ORDER BY nombre
  `)).rows;

  res.render("habitaciones/index", {
    alas: Object.entries(data).map(([id, a]) => ({
      id,
      nombre: a.nombre,
      habitaciones: Object.entries(a.habitaciones).map(([hid, h]) => ({
        id: hid,
        nombre: h.nombre,
        camas: h.camas
      })),
    })),
    camas,
    pacientes_disponibles,
    showSidebar: true,
    success: req.query.success,
    error: req.query.error
  });
});

// Crear habitacion

app.post('/habitaciones', soloDoctor, async (req, res) => {
  const { ala_id, nombre } = req.body;
  try {
    await pool.query(
      'INSERT INTO habitaciones (ala_id, nombre) VALUES ($1, $2)',
      [ala_id, nombre]
    );
    res.sendStatus(201);
  } catch (error) {
    console.error("Error al crear habitación:", error);
    res.sendStatus(500);
  }
});

// Crear cama
app.post("/camas", soloDoctor, async (req, res) => {
  const { habitacion_id } = req.body;

  try {
    const { rows } = await pool.query(`
      SELECT a.nombre AS ala, c.sexo
      FROM habitaciones h
      JOIN alas a ON a.id = h.ala_id
      LEFT JOIN camas c ON c.habitacion_id = h.id
      WHERE h.id = $1
    `, [habitacion_id]);

    const alaNombre = rows[0]?.ala || "";
    const sexos = rows.map(r => r.sexo).filter(s => s);
    const cantidadCamas = rows.length;
    const esEmergencia = alaNombre.toLowerCase().includes("emergencia");
    const sexoUnico = new Set(sexos);

    if (!esEmergencia && sexoUnico.size > 1) {
      return res.status(409).send("No se pueden mezclar sexos en una habitación no emergente.");
    }

    if (!esEmergencia && cantidadCamas >= 2) {
      return res.status(409).send("No se pueden agregar más de 2 camas en esta habitación.");
    }

    if (esEmergencia && cantidadCamas >= 6) {
      return res.status(409).send("Máximo 6 camas en sala de emergencia.");
    }

    await pool.query(
      `INSERT INTO camas (habitacion_id, estado) VALUES ($1, 'libre_higienizada')`,
      [habitacion_id]
    );

    res.sendStatus(201);
  } catch (error) {
    console.error("Error al agregar cama:", error);
    res.sendStatus(500);
  }
});

//Editar cama
app.post('/camas/:id/edit', soloDoctor, async (req, res) => {
  const { id } = req.params;
  const { estado, sexo, paciente_id } = req.body;
  const pacienteNuevo = paciente_id ? Number(paciente_id) : null;

  try {
    // Todo el cambio (cama + internación) ocurre en una transacción con la cama bloqueada
    const error = await pool.enTransaccion(async (client) => {
      const { rows } = await client.query(`
        SELECT c.habitacion_id, c.paciente_id, a.nombre AS ala
        FROM camas c
        JOIN habitaciones h ON h.id = c.habitacion_id
        JOIN alas a ON a.id = h.ala_id
        WHERE c.id = $1
        FOR UPDATE OF c
      `, [id]);

      if (!rows[0]) return 'cama_inexistente';

      const { habitacion_id, ala, paciente_id: ocupanteActual } = rows[0];
      const esEmergencia = ala.toLowerCase().includes('emergencia');
      const liberar = estado === 'libre_higienizada' || estado === 'higienizando';

      if (!liberar && pacienteNuevo) {
        if (ocupanteActual && ocupanteActual !== pacienteNuevo) return 'cama_ocupada';
        const otra = await client.query(
          'SELECT 1 FROM camas WHERE paciente_id = $1 AND id != $2',
          [pacienteNuevo, id]
        );
        if (otra.rowCount) return 'paciente_ya_internado';
      }

      // Otras camas de la habitación: sexo asignado y si hay alguien ocupándolas
      const otras = await client.query(
        'SELECT sexo, estado, paciente_id FROM camas WHERE habitacion_id = $1 AND id != $2',
        [habitacion_id, id]
      );
      const hayOtrosOcupados = otras.rows.some(c => c.paciente_id || c.estado === 'ocupada');

      let sexoFinal = sexo || null;
      let pacienteFinal = null;

      if (!liberar) {
        pacienteFinal = pacienteNuevo || ocupanteActual;
        // Con paciente asignado se usa su sexo real, no el que manda el cliente
        if (pacienteFinal) {
          const p = await client.query('SELECT sexo FROM pacientes WHERE id = $1', [pacienteFinal]);
          if (!p.rowCount) return 'paciente_inexistente';
          sexoFinal = p.rows[0].sexo || sexoFinal;
        }
        const sexosOtros = new Set(otras.rows.map(c => c.sexo).filter(s => s));
        if (!esEmergencia && sexoFinal && sexosOtros.size && !sexosOtros.has(sexoFinal)) {
          return 'sexo_mixto';
        }
      } else if (!hayOtrosOcupados) {
        // Sin ocupantes, una cama libre no debe fijar el sexo de la habitación
        sexoFinal = null;
      }

      await client.query(
        'UPDATE camas SET estado = $1, sexo = $2, paciente_id = $3 WHERE id = $4',
        [estado, sexoFinal, pacienteFinal, id]
      );

      // Historial de estadías en internaciones
      if (liberar && ocupanteActual) {
        await client.query(
          'UPDATE internaciones SET fecha_egreso = NOW() WHERE paciente_id = $1 AND fecha_egreso IS NULL',
          [ocupanteActual]
        );
      } else if (pacienteFinal && pacienteFinal !== ocupanteActual) {
        // Cierra estadías abiertas que hayan quedado de una internación anterior
        await client.query(
          'UPDATE internaciones SET fecha_egreso = NOW() WHERE paciente_id = $1 AND fecha_egreso IS NULL',
          [pacienteFinal]
        );
        await client.query(`
          INSERT INTO internaciones (paciente_id, habitacion_id, motivo)
          VALUES ($1, $2, COALESCE(
            (SELECT motivo_derivacion FROM derivaciones WHERE paciente_id = $1 ORDER BY creado_en DESC LIMIT 1),
            'Sin especificar'))
        `, [pacienteFinal, habitacion_id]);
      }

      return null;
    });

    res.redirect(error ? '/habitaciones?error=' + error : '/habitaciones');
  } catch (err) {
    console.error("Error al editar cama:", err);
    res.redirect('/habitaciones?error=fallo_edit');
  }
});


// Eliminar cama
app.post('/camas/:id/delete', soloDoctor, async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query(`DELETE FROM camas WHERE id = $1`, [id]);
    res.redirect('/habitaciones');
  } catch (err) {
    console.error("Error al eliminar cama:", err);
    res.redirect('/habitaciones?error=fallo_delete');
  }
});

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
