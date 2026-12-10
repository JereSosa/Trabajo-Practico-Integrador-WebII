-- 004: historial clínico (registro del alta de cada internación)
-- Tercera forma normal: solo guarda lo propio del alta y referencia a la internación;
-- paciente, cama, médicos y derivación se obtienen por las claves foráneas (ver la vista).

CREATE TABLE IF NOT EXISTS historial_clinico (
  id serial PRIMARY KEY,
  internacion_id integer NOT NULL UNIQUE REFERENCES internaciones(id) ON DELETE RESTRICT,
  medico_alta_id integer NOT NULL REFERENCES medicos(id),
  fecha_alta timestamptz NOT NULL DEFAULT now(),
  tipo_alta varchar(25) NOT NULL
    CHECK (tipo_alta IN ('medica', 'voluntaria', 'derivacion_externa', 'fallecimiento')),
  diagnostico_final text NOT NULL,
  indicaciones text,
  receta text,
  seguimiento text
);

CREATE INDEX IF NOT EXISTS idx_historial_clinico_medico_alta_id ON historial_clinico (medico_alta_id);

-- Registro completo: quién, cuándo y dónde (paciente, ingreso, derivación y alta)
CREATE OR REPLACE VIEW vista_historial_clinico AS
SELECT
  h.id,
  h.internacion_id,
  h.fecha_alta,
  h.tipo_alta,
  h.diagnostico_final,
  h.indicaciones,
  h.receta,
  h.seguimiento,
  h.medico_alta_id,
  ma.nombre AS medico_alta,
  ma.especialidad AS medico_alta_especialidad,
  i.paciente_id,
  p.nombre AS paciente_nombre,
  p.dni,
  p.sexo,
  p.fecha_nacimiento,
  p.tipo_sangre,
  p.obra_social,
  p.es_nn,
  i.fecha_ingreso,
  i.fecha_egreso,
  i.origen,
  i.motivo,
  i.cama_id,
  hab.nombre AS habitacion,
  al.nombre AS ala,
  i.medico_ingreso_id,
  mi.nombre AS medico_ingreso,
  i.derivacion_id,
  d.motivo_derivacion,
  d.medico_id AS medico_derivante_id,
  md.nombre AS medico_derivante,
  md.especialidad AS medico_derivante_especialidad
FROM historial_clinico h
JOIN internaciones i ON i.id = h.internacion_id
JOIN pacientes p ON p.id = i.paciente_id
JOIN habitaciones hab ON hab.id = i.habitacion_id
JOIN alas al ON al.id = hab.ala_id
JOIN medicos ma ON ma.id = h.medico_alta_id
LEFT JOIN medicos mi ON mi.id = i.medico_ingreso_id
LEFT JOIN derivaciones d ON d.id = i.derivacion_id
LEFT JOIN medicos md ON md.id = d.medico_id;
