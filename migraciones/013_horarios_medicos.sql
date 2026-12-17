-- 013: horario de atención de cada médico. El hospital atiende turnos de corrido de 08:00 a 21:00,
-- dividido en dos franjas: mañana (08:00 a 14:30) y tarde (14:30 a 21:00). Los turnos duran 30 minutos.

ALTER TABLE medicos ADD COLUMN IF NOT EXISTS franja varchar(6);
ALTER TABLE medicos DROP CONSTRAINT IF EXISTS medicos_franja_check;
ALTER TABLE medicos ADD CONSTRAINT medicos_franja_check CHECK (franja IS NULL OR franja IN ('manana', 'tarde'));

-- Reparte a los médicos ya cargados: en cada especialidad, uno a la mañana y el siguiente a la tarde
UPDATE medicos m
SET franja = CASE WHEN r.orden % 2 = 1 THEN 'manana' ELSE 'tarde' END
FROM (
  SELECT id, row_number() OVER (PARTITION BY especialidad ORDER BY id) AS orden
  FROM medicos WHERE rol = 'medico'
) AS r
WHERE m.id = r.id AND m.franja IS NULL;

-- Un médico no puede tener dos turnos vigentes en el mismo horario
CREATE UNIQUE INDEX IF NOT EXISTS turnos_medico_horario_unico ON turnos (medico_id, fecha_turno)
  WHERE medico_id IS NOT NULL AND estado IN ('solicitado', 'reservado', 'pendiente');

COMMENT ON COLUMN medicos.franja IS 'Horario de atención de turnos: manana (08:00 a 14:30) o tarde (14:30 a 21:00). Solo médicos';
COMMENT ON COLUMN turnos.medico_id IS 'Médico elegido por el paciente (o asignado por admisión); al atender, el que lo atendió';
