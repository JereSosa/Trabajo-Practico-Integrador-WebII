-- 011: el paciente solicita el turno y admisión lo acepta o lo rechaza.
-- 'solicitado' espera la aprobación de admisión; 'pendiente' es un turno confirmado que falta atender.

ALTER TABLE turnos
  ADD COLUMN IF NOT EXISTS aceptado_por integer REFERENCES medicos(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS aceptado_en timestamptz;

ALTER TABLE turnos DROP CONSTRAINT IF EXISTS turnos_estado_check;
ALTER TABLE turnos ADD CONSTRAINT turnos_estado_check
  CHECK (estado IN ('solicitado', 'pendiente', 'atendido', 'cancelado', 'rechazado'));

-- Un turno nuevo siempre arranca esperando la aprobación
ALTER TABLE turnos ALTER COLUMN estado SET DEFAULT 'solicitado';

COMMENT ON COLUMN turnos.estado IS 'solicitado (espera a admisión), pendiente (confirmado), atendido, cancelado o rechazado';
COMMENT ON COLUMN turnos.aceptado_por IS 'Persona de admisión que confirmó el turno';
