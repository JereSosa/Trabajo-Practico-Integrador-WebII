// Historial clínico: altas registradas, leídas de la vista vista_historial_clinico.

// Listado de altas, con filtro opcional por nombre o DNI
async function listarAltas(client, q) {
  const { rows } = await client.query(`
    SELECT id, paciente_nombre, dni, es_nn, fecha_ingreso, fecha_alta, tipo_alta, medico_alta, ala, habitacion
    FROM vista_historial_clinico
    WHERE $1 = '' OR paciente_nombre ILIKE '%' || $1 || '%' OR dni ILIKE '%' || $1 || '%'
    ORDER BY fecha_alta DESC, id DESC
  `, [q]);
  return rows;
}

// Un alta con la duración de la estadía en segundos, o null si no existe
async function obtenerAlta(client, id) {
  const { rows } = await client.query(`
    SELECT *, EXTRACT(EPOCH FROM (fecha_egreso - fecha_ingreso))::bigint AS segundos_estadia
    FROM vista_historial_clinico
    WHERE id = $1
  `, [id]);
  return rows[0] || null;
}

module.exports = { listarAltas, obtenerAlta };
