-- 012: una sola lista de especialidades para el personal y los turnos, y el estado 'reservado'
-- (admisión ya le asignó fecha y médico al turno; falta que el médico lo acepte).

-- Lleva el texto libre que había a la lista de la aplicación (utilidades/etiquetas.js)
CREATE FUNCTION pg_temp.especialidad_de_lista(v text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN k IN ('clinica medica', 'clinico', 'clinica', 'medicina general', 'medico clinico', 'clinico general') THEN 'Clínica médica'
    WHEN k LIKE 'cardiolog%' THEN 'Cardiología'
    WHEN k LIKE 'traumatolog%' THEN 'Traumatología'
    WHEN k LIKE 'pediat%' THEN 'Pediatría'
    WHEN k LIKE 'ginecolog%' OR k LIKE 'obstet%' THEN 'Ginecología y obstetricia'
    WHEN k LIKE 'ciruj%' OR k LIKE 'cirugia%' THEN 'Cirugía general'
    WHEN k LIKE 'neumonolog%' THEN 'Neumonología'
    WHEN k LIKE 'urolog%' THEN 'Urología'
    ELSE 'Otra'
  END
  FROM (SELECT translate(lower(trim(v)), 'áéíóú', 'aeiou') AS k) AS t
$$;

UPDATE medicos SET especialidad = pg_temp.especialidad_de_lista(especialidad) WHERE especialidad IS NOT NULL;
UPDATE turnos SET especialidad = pg_temp.especialidad_de_lista(especialidad) WHERE especialidad IS NOT NULL;

ALTER TABLE turnos DROP CONSTRAINT IF EXISTS turnos_estado_check;
ALTER TABLE turnos ADD CONSTRAINT turnos_estado_check
  CHECK (estado IN ('solicitado', 'reservado', 'pendiente', 'atendido', 'cancelado', 'rechazado'));

-- Un turno reservado o confirmado siempre tiene médico asignado
ALTER TABLE turnos DROP CONSTRAINT IF EXISTS turnos_reservado_medico_check;
ALTER TABLE turnos ADD CONSTRAINT turnos_reservado_medico_check
  CHECK (estado <> 'reservado' OR medico_id IS NOT NULL);

COMMENT ON COLUMN turnos.estado IS 'solicitado (espera a admisión), reservado (espera al médico), pendiente (confirmado), atendido, cancelado o rechazado';
COMMENT ON COLUMN turnos.medico_id IS 'Médico asignado por admisión; al atender, el que lo atendió';
