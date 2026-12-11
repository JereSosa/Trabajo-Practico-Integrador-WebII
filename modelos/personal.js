// Personal del hospital (tabla medicos): médicos, enfermeros y admisión.

async function listarMedicos(client) {
  const { rows } = await client.query("SELECT id, nombre FROM medicos WHERE rol = 'medico' ORDER BY nombre");
  return rows;
}

module.exports = { listarMedicos };
