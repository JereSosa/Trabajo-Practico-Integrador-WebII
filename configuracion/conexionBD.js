const { Pool } = require("pg");
require("dotenv").config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false, require: true
  }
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

pool.connect()
.then(client => {
console.log('Conexión exitosa a Neon');
client.release();
})
.catch(err => {
console.error('Error de conexión a Neon', err);
});

module.exports = pool;

