const { Pool } = require("pg");
require("dotenv").config();
const opcionSsl = require('./ssl');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: opcionSsl(process.env.DATABASE_URL)
});

// Una desconexión de un cliente inactivo (Neon) no debe tirar el proceso
pool.on('error', err => console.error('Error inesperado en el pool:', err));

// Ejecuta fn(client) dentro de una transacción: COMMIT si termina bien, ROLLBACK si falla
pool.enTransaccion = async function enTransaccion(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultado = await fn(client);
    await client.query('COMMIT');
    return resultado;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) { /* conexión ya caída */ }
    throw err;
  } finally {
    client.release();
  }
};

// Hora del servidor de base de datos (para probar la conexión)
pool.fechaServidor = async function fechaServidor() {
  const { rows } = await pool.query('SELECT NOW()');
  return rows[0].now;
};

pool.connect()
.then(client => {
console.log('Conexión exitosa a la base de datos');
client.release();
})
.catch(err => {
console.error('Error de conexión a la base de datos', err);
});

module.exports = pool;

