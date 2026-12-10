-- 006: antecedentes del paciente y evaluaciones de enfermería
-- Tercera forma normal: los antecedentes dependen solo del paciente (1:1) y cada evaluación
-- de enfermería depende solo de su internación; los nombres del personal salen de medicos por FK.

-- Antecedentes clínicos estructurados: una fila por paciente, se mantienen entre internaciones
CREATE TABLE IF NOT EXISTS antecedentes (
  paciente_id integer PRIMARY KEY REFERENCES pacientes(id) ON DELETE CASCADE,
  enfermedades_previas text,
  cirugias text,
  alergias text,
  medicacion_habitual text,
  antecedentes_familiares text,
  actualizado_por integer REFERENCES medicos(id) ON DELETE SET NULL,
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_antecedentes_actualizado_por ON antecedentes (actualizado_por);

COMMENT ON TABLE antecedentes IS 'Antecedentes clínicos del paciente (enfermedades, cirugías, alergias, medicación habitual y familiares); uno por paciente';

-- Evaluaciones de enfermería: varias por internación (proceso continuo durante la estadía)
CREATE TABLE IF NOT EXISTS evaluaciones_enfermeria (
  id serial PRIMARY KEY,
  internacion_id integer NOT NULL REFERENCES internaciones(id) ON DELETE CASCADE,
  registrado_por integer NOT NULL REFERENCES medicos(id) ON DELETE RESTRICT,
  fecha timestamptz NOT NULL DEFAULT now(),
  presion_sistolica smallint NOT NULL CHECK (presion_sistolica BETWEEN 50 AND 260),
  presion_diastolica smallint NOT NULL CHECK (presion_diastolica BETWEEN 30 AND 160),
  frecuencia_cardiaca smallint NOT NULL CHECK (frecuencia_cardiaca BETWEEN 20 AND 250),
  frecuencia_respiratoria smallint NOT NULL CHECK (frecuencia_respiratoria BETWEEN 5 AND 60),
  temperatura numeric(3,1) NOT NULL CHECK (temperatura BETWEEN 30 AND 45),
  saturacion_oxigeno smallint CHECK (saturacion_oxigeno BETWEEN 50 AND 100),
  aspecto_general text,
  sintomas text,
  plan_cuidados text,
  CONSTRAINT evaluaciones_enfermeria_presion_check CHECK (presion_sistolica > presion_diastolica)
);

CREATE INDEX IF NOT EXISTS idx_evaluaciones_enfermeria_internacion_id ON evaluaciones_enfermeria (internacion_id);
CREATE INDEX IF NOT EXISTS idx_evaluaciones_enfermeria_registrado_por ON evaluaciones_enfermeria (registrado_por);

COMMENT ON TABLE evaluaciones_enfermeria IS 'Evaluaciones de enfermería de una internación: signos vitales, aspecto general, síntomas y plan de cuidados';
