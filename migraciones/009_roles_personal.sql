-- 009: el personal del hospital se divide en tres roles (medico, enfermero, admision).
-- La tabla medicos conserva su nombre para no romper las claves foraneas existentes.

ALTER TABLE medicos ADD COLUMN IF NOT EXISTS rol varchar(12) NOT NULL DEFAULT 'medico';

-- La especialidad solo es obligatoria para los medicos: se completan los datos viejos sin ella
UPDATE medicos SET especialidad = 'Clinica medica' WHERE rol = 'medico' AND especialidad IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'medicos_rol_check' AND conrelid = 'medicos'::regclass) THEN
    ALTER TABLE medicos ADD CONSTRAINT medicos_rol_check
      CHECK (rol IN ('medico', 'enfermero', 'admision'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'medicos_especialidad_medico_check' AND conrelid = 'medicos'::regclass) THEN
    ALTER TABLE medicos ADD CONSTRAINT medicos_especialidad_medico_check
      CHECK (rol <> 'medico' OR especialidad IS NOT NULL);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_medicos_rol ON medicos (rol);

COMMENT ON TABLE medicos IS 'Personal del hospital (medicos, enfermeros y admision)';
COMMENT ON COLUMN medicos.rol IS 'Rol del personal: medico, enfermero o admision';
COMMENT ON COLUMN medicos.especialidad IS 'Especialidad medica (obligatoria solo para el rol medico)';
