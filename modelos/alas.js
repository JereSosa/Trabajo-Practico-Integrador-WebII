// Alas del hospital. Cada ala tiene habitaciones, y cada habitación sus camas.

async function listar(client) {
  const { rows } = await client.query('SELECT id, nombre FROM alas ORDER BY id');
  return rows;
}

async function crear(client, nombre) {
  await client.query('INSERT INTO alas (nombre) VALUES ($1)', [nombre]);
}

async function editar(client, id, nombre) {
  await client.query('UPDATE alas SET nombre = $1 WHERE id = $2', [nombre, id]);
}

// Las habitaciones y camas se eliminan en cascada; si alguna figura en una internación, la base lo impide (23503)
async function eliminar(client, id) {
  await client.query('DELETE FROM alas WHERE id = $1', [id]);
}

module.exports = { listar, crear, editar, eliminar };
