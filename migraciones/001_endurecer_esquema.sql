-- 001: endurecimiento del esquema (índices en claves foráneas, constraint duplicado, CHECK de sexo)

-- Índices sobre columnas de clave foránea
CREATE INDEX IF NOT EXISTS idx_camas_habitacion_id ON camas (habitacion_id);
CREATE INDEX IF NOT EXISTS idx_camas_paciente_id ON camas (paciente_id);
CREATE INDEX IF NOT EXISTS idx_habitaciones_ala_id ON habitaciones (ala_id);
CREATE INDEX IF NOT EXISTS idx_internaciones_paciente_id ON internaciones (paciente_id);
CREATE INDEX IF NOT EXISTS idx_internaciones_habitacion_id ON internaciones (habitacion_id);
CREATE INDEX IF NOT EXISTS idx_derivaciones_paciente_id ON derivaciones (paciente_id);
CREATE INDEX IF NOT EXISTS idx_derivaciones_medico_id ON derivaciones (medico_id);
CREATE INDEX IF NOT EXISTS idx_turnos_paciente_id ON turnos (paciente_id);
CREATE INDEX IF NOT EXISTS idx_emergencias_cama_id ON emergencias (cama_id);

-- Constraint UNIQUE duplicado: se conserva email_unico
ALTER TABLE pacientes DROP CONSTRAINT IF EXISTS pacientes_email_key;

-- Sexo acotado a M/F (en camas puede ser NULL: cama sin ocupante)
ALTER TABLE camas DROP CONSTRAINT IF EXISTS camas_sexo_check;
ALTER TABLE camas ADD CONSTRAINT camas_sexo_check CHECK (sexo IN ('M', 'F'));

ALTER TABLE emergencias DROP CONSTRAINT IF EXISTS emergencias_sexo_check;
ALTER TABLE emergencias ADD CONSTRAINT emergencias_sexo_check CHECK (sexo IN ('M', 'F'));
