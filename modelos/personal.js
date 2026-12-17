// Personal del hospital (tabla medicos): médicos, enfermeros y admisión.

async function listarMedicos(client) {
  const { rows } = await client.query("SELECT id, nombre, especialidad FROM medicos WHERE rol = 'medico' ORDER BY nombre");
  return rows;
}

// Busca por usuario o por email (se puede ingresar con cualquiera de los dos)
async function buscarPorUsuario(client, usuario) {
  // El email no distingue mayúsculas (el usuario sí, como siempre)
  const { rows } = await client.query('SELECT * FROM medicos WHERE usuario = $1 OR lower(email) = lower(trim($1))', [usuario]);
  return rows[0] || null;
}

async function existe(client, usuario, email) {
  const { rowCount } = await client.query('SELECT 1 FROM medicos WHERE usuario = $1 OR lower(email) = lower(trim($2))', [usuario, email]);
  return rowCount > 0;
}

// La contraseña llega ya convertida en hash. Devuelve el id creado
async function registrar(client, { nombre, usuario, email, hash, especialidad, franja = null, rol }) {
  const { rows } = await client.query(
    'INSERT INTO medicos (nombre, usuario, email, password, especialidad, franja, rol) VALUES ($1, $2, lower(trim($3)), $4, $5, $6, $7) RETURNING id',
    [nombre, usuario, email, hash, especialidad, franja, rol]
  );
  return rows[0].id;
}

async function buscarMedico(client, id) {
  const { rows } = await client.query("SELECT id, nombre, especialidad FROM medicos WHERE id = $1 AND rol = 'medico'", [id]);
  return rows[0] || null;
}

module.exports = { listarMedicos, buscarMedico, buscarPorUsuario, existe, registrar };
