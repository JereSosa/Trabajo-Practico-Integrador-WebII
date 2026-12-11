// Aplica las migraciones de /migraciones (*.sql) en orden alfabético.
//
// Uso:
//   node scripts/migrar.js                          -> aplica en DATABASE_URL (desarrollo/local)
//   node scripts/migrar.js --produccion             -> SIMULACRO sobre DATABASE_URL_PRODUCCION (no escribe nada)
//   node scripts/migrar.js --produccion --confirmar -> aplica en producción
const fs = require('fs');
const path = require('path');
const opcionSsl = require('../configuracion/ssl');
const { Client } = require('pg');
require('dotenv').config();

const args = process.argv.slice(2);
const produccion = args.includes('--produccion');
const confirmar = args.includes('--confirmar');
const simulacro = produccion && !confirmar;

const variable = produccion ? 'DATABASE_URL_PRODUCCION' : 'DATABASE_URL';
const url = process.env[variable];
if (!url) {
  console.error(`Falta la variable ${variable} en el entorno (.env).`);
  process.exit(1);
}

// Solo se muestra la primera etiqueta del host (nunca la URL completa)
function nombreDestino(cadena) {
  try {
    return new URL(cadena).hostname.split('.')[0];
  } catch (_) {
    return '(desconocido)';
  }
}

const carpeta = path.join(__dirname, '..', 'migraciones');

async function main() {
  const archivos = fs.readdirSync(carpeta).filter(f => f.endsWith('.sql')).sort();
  const client = new Client({ connectionString: url, ssl: opcionSsl(url) });
  await client.connect();

  console.log(`Destino: ${nombreDestino(url)} (${produccion ? 'PRODUCCIÓN' : 'desarrollo'})${simulacro ? ' - SIMULACRO, no se escribe nada' : ''}`);

  try {
    // En simulacro no se crea ni la tabla de control: solo se consulta si existe
    const existe = (await client.query(`SELECT to_regclass('public.migraciones_aplicadas') AS t`)).rows[0].t !== null;
    if (!simulacro) {
      await client.query(`CREATE TABLE IF NOT EXISTS migraciones_aplicadas (
        nombre varchar PRIMARY KEY,
        aplicada_en timestamptz NOT NULL DEFAULT now()
      )`);
    }

    const aplicadas = new Set(
      existe || !simulacro
        ? (await client.query('SELECT nombre FROM migraciones_aplicadas')).rows.map(r => r.nombre)
        : []
    );
    const pendientes = archivos.filter(f => !aplicadas.has(f));

    if (pendientes.length === 0) {
      console.log('No hay migraciones pendientes.');
      return;
    }

    if (simulacro) {
      console.log('Migraciones pendientes (no aplicadas):');
      pendientes.forEach(f => console.log(`  - ${f}`));
      console.log('Para aplicarlas: node scripts/migrar.js --produccion --confirmar');
      return;
    }

    for (const archivo of pendientes) {
      const sql = fs.readFileSync(path.join(carpeta, archivo), 'utf8');
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO migraciones_aplicadas (nombre) VALUES ($1)', [archivo]);
        await client.query('COMMIT');
        console.log(`Aplicada: ${archivo}`);
      } catch (err) {
        await client.query('ROLLBACK');
        console.error(`Error en ${archivo}: ${err.message}`);
        process.exitCode = 1;
        return;
      }
    }
  } finally {
    await client.end();
  }
}

main().catch(err => {
  console.error('Error de migración:', err.message);
  process.exit(1);
});
