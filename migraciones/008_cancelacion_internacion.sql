-- 008: cancelación de internaciones (error de carga o paciente arrepentido)
-- Una internación cancelada guarda quién la canceló y por qué; no se borra para conservar la trazabilidad.

ALTER TABLE internaciones
  ADD COLUMN IF NOT EXISTS motivo_cancelacion text,
  ADD COLUMN IF NOT EXISTS cancelada_por integer REFERENCES medicos(id) ON DELETE SET NULL;

-- Las canceladas por el código anterior (cierre de estadías abiertas) no tienen motivo: se completa antes del CHECK
UPDATE internaciones
SET motivo_cancelacion = 'Cerrada automaticamente'
WHERE estado = 'cancelada' AND motivo_cancelacion IS NULL;

ALTER TABLE internaciones DROP CONSTRAINT IF EXISTS internaciones_cancelacion_check;
ALTER TABLE internaciones ADD CONSTRAINT internaciones_cancelacion_check
  CHECK (estado <> 'cancelada' OR motivo_cancelacion IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_internaciones_cancelada_por ON internaciones (cancelada_por);

COMMENT ON COLUMN internaciones.motivo_cancelacion IS 'Motivo por el que se canceló la internación (obligatorio cuando estado = cancelada)';
COMMENT ON COLUMN internaciones.cancelada_por IS 'Médico que canceló la internación; NULL si fue un cierre automático o el médico se eliminó';
