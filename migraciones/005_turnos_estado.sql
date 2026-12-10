-- 005: turnos con fecha pedida, estado y médico que los atendió

ALTER TABLE turnos
  ADD COLUMN IF NOT EXISTS fecha_turno timestamptz,
  ADD COLUMN IF NOT EXISTS estado varchar(12) NOT NULL DEFAULT 'pendiente',
  ADD COLUMN IF NOT EXISTS medico_id integer REFERENCES medicos(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS especialidad varchar(80),
  ADD COLUMN IF NOT EXISTS atendido_en timestamptz;

-- Turnos existentes: la fecha pedida es la de su último registro (queda pendiente)
UPDATE turnos
SET fecha_turno = COALESCE(fecha, creado_en, now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
WHERE fecha_turno IS NULL;

ALTER TABLE turnos ALTER COLUMN fecha_turno SET NOT NULL;

ALTER TABLE turnos DROP CONSTRAINT IF EXISTS turnos_estado_check;
ALTER TABLE turnos ADD CONSTRAINT turnos_estado_check
  CHECK (estado IN ('pendiente', 'atendido', 'cancelado'));

-- Un turno atendido siempre dice qué médico lo atendió
ALTER TABLE turnos DROP CONSTRAINT IF EXISTS turnos_atendido_medico_check;
ALTER TABLE turnos ADD CONSTRAINT turnos_atendido_medico_check
  CHECK (estado <> 'atendido' OR medico_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_turnos_paciente_estado ON turnos (paciente_id, estado);
CREATE INDEX IF NOT EXISTS idx_turnos_medico_id ON turnos (medico_id);
