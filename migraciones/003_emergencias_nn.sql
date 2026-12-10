-- 003: emergencias como pacientes NN con internación, y camas consistentes con su ocupante

-- Pacientes NN (sin identificar) creados desde la sala de emergencias
ALTER TABLE pacientes ADD COLUMN IF NOT EXISTS es_nn boolean NOT NULL DEFAULT false;

-- Internaciones: cama, origen, quién la ingresó, derivación asociada y estado
ALTER TABLE internaciones
  ADD COLUMN IF NOT EXISTS cama_id integer REFERENCES camas(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS origen varchar(20) NOT NULL DEFAULT 'admision',
  ADD COLUMN IF NOT EXISTS medico_ingreso_id integer REFERENCES medicos(id),
  ADD COLUMN IF NOT EXISTS derivacion_id integer REFERENCES derivaciones(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS estado varchar(15) NOT NULL DEFAULT 'activa';

ALTER TABLE internaciones DROP CONSTRAINT IF EXISTS internaciones_origen_check;
ALTER TABLE internaciones ADD CONSTRAINT internaciones_origen_check
  CHECK (origen IN ('turno', 'derivacion', 'emergencia', 'admision'));

ALTER TABLE internaciones DROP CONSTRAINT IF EXISTS internaciones_estado_check;
ALTER TABLE internaciones ADD CONSTRAINT internaciones_estado_check
  CHECK (estado IN ('activa', 'alta', 'cancelada'));

-- Datos existentes: el estado se deduce de la fecha de egreso
UPDATE internaciones SET estado = 'alta' WHERE fecha_egreso IS NOT NULL AND estado = 'activa';

-- Internaciones activas: se completa la cama con la que ocupa el paciente hoy
UPDATE internaciones i SET cama_id = c.id
FROM camas c
WHERE c.paciente_id = i.paciente_id AND i.estado = 'activa' AND i.cama_id IS NULL;

-- Un paciente tiene una sola internación activa: si hubiera repetidas se conserva la más reciente
UPDATE internaciones
SET estado = 'cancelada', fecha_egreso = COALESCE(fecha_egreso, now())
WHERE estado = 'activa'
  AND id NOT IN (
    SELECT DISTINCT ON (paciente_id) id
    FROM internaciones
    WHERE estado = 'activa'
    ORDER BY paciente_id, fecha_ingreso DESC, id DESC
  );

CREATE UNIQUE INDEX IF NOT EXISTS uq_internaciones_activa_paciente
  ON internaciones (paciente_id) WHERE estado = 'activa';
CREATE INDEX IF NOT EXISTS idx_internaciones_cama_id ON internaciones (cama_id);
CREATE INDEX IF NOT EXISTS idx_internaciones_medico_ingreso_id ON internaciones (medico_ingreso_id);
CREATE INDEX IF NOT EXISTS idx_internaciones_derivacion_id ON internaciones (derivacion_id);

-- Emergencias: paciente NN, internación asociada y estado
ALTER TABLE emergencias
  ADD COLUMN IF NOT EXISTS paciente_id integer REFERENCES pacientes(id),
  ADD COLUMN IF NOT EXISTS internacion_id integer REFERENCES internaciones(id),
  ADD COLUMN IF NOT EXISTS estado varchar(10) NOT NULL DEFAULT 'activa',
  ADD COLUMN IF NOT EXISTS cerrada_en timestamptz;

ALTER TABLE emergencias DROP CONSTRAINT IF EXISTS emergencias_estado_check;
ALTER TABLE emergencias ADD CONSTRAINT emergencias_estado_check
  CHECK (estado IN ('activa', 'cerrada'));

-- La tabla se vació en 002; solo se exige paciente si no quedaron filas sin él
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM emergencias WHERE paciente_id IS NULL) THEN
    ALTER TABLE emergencias ALTER COLUMN paciente_id SET NOT NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_emergencias_paciente_id ON emergencias (paciente_id);
CREATE INDEX IF NOT EXISTS idx_emergencias_internacion_id ON emergencias (internacion_id);

-- Camas: una cama ocupada siempre tiene paciente y un paciente ocupa una sola cama
UPDATE camas SET estado = 'libre_higienizada', sexo = NULL
WHERE estado = 'ocupada' AND paciente_id IS NULL;

ALTER TABLE camas DROP CONSTRAINT IF EXISTS camas_ocupada_con_paciente;
ALTER TABLE camas ADD CONSTRAINT camas_ocupada_con_paciente
  CHECK (estado <> 'ocupada' OR paciente_id IS NOT NULL);

CREATE UNIQUE INDEX IF NOT EXISTS uq_camas_paciente
  ON camas (paciente_id) WHERE paciente_id IS NOT NULL;
