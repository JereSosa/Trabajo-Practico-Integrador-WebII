-- 007: evaluación médica, estudios diagnósticos y medicación de una internación
-- Tercera forma normal: cada tabla depende solo de su internación y del médico que registra;
-- los nombres y especialidades del personal salen de medicos por FK.

-- Evaluaciones médicas periódicas con diagnóstico (varias por internación)
CREATE TABLE IF NOT EXISTS evaluaciones_medicas (
  id serial PRIMARY KEY,
  internacion_id integer NOT NULL REFERENCES internaciones(id) ON DELETE CASCADE,
  medico_id integer NOT NULL REFERENCES medicos(id) ON DELETE RESTRICT,
  fecha timestamptz NOT NULL DEFAULT now(),
  diagnostico text NOT NULL,
  plan_tratamiento text,
  observaciones text
);

CREATE INDEX IF NOT EXISTS idx_evaluaciones_medicas_internacion_id ON evaluaciones_medicas (internacion_id);
CREATE INDEX IF NOT EXISTS idx_evaluaciones_medicas_medico_id ON evaluaciones_medicas (medico_id);

COMMENT ON TABLE evaluaciones_medicas IS 'Evaluaciones médicas periódicas de una internación: diagnóstico, plan de tratamiento y observaciones';

-- Estudios diagnósticos solicitados (laboratorio, imágenes, etc.) y su resultado
CREATE TABLE IF NOT EXISTS estudios (
  id serial PRIMARY KEY,
  internacion_id integer NOT NULL REFERENCES internaciones(id) ON DELETE CASCADE,
  solicitado_por integer NOT NULL REFERENCES medicos(id) ON DELETE RESTRICT,
  tipo varchar(20) NOT NULL
    CHECK (tipo IN ('laboratorio', 'radiografia', 'tomografia', 'resonancia', 'ecografia', 'electrocardiograma', 'otro')),
  descripcion text NOT NULL,
  estado varchar(12) NOT NULL DEFAULT 'solicitado'
    CHECK (estado IN ('solicitado', 'realizado', 'cancelado')),
  resultado text,
  solicitado_en timestamptz NOT NULL DEFAULT now(),
  realizado_en timestamptz,
  CONSTRAINT estudios_realizado_con_resultado
    CHECK (estado <> 'realizado' OR (resultado IS NOT NULL AND realizado_en IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_estudios_internacion_id ON estudios (internacion_id);
CREATE INDEX IF NOT EXISTS idx_estudios_solicitado_por ON estudios (solicitado_por);

COMMENT ON TABLE estudios IS 'Estudios diagnósticos solicitados durante una internación, con su estado y resultado';

-- Medicación indicada, con dosis, vía y frecuencia; se ajusta suspendiendo e indicando de nuevo
CREATE TABLE IF NOT EXISTS medicaciones (
  id serial PRIMARY KEY,
  internacion_id integer NOT NULL REFERENCES internaciones(id) ON DELETE CASCADE,
  indicada_por integer NOT NULL REFERENCES medicos(id) ON DELETE RESTRICT,
  medicamento varchar(120) NOT NULL,
  dosis varchar(60) NOT NULL,
  via varchar(20) NOT NULL
    CHECK (via IN ('oral', 'intravenosa', 'intramuscular', 'subcutanea', 'topica', 'inhalatoria', 'otra')),
  frecuencia varchar(60) NOT NULL,
  desde timestamptz NOT NULL DEFAULT now(),
  hasta timestamptz,
  suspendida boolean NOT NULL DEFAULT false,
  CONSTRAINT medicaciones_periodo_check CHECK (hasta IS NULL OR hasta >= desde)
);

CREATE INDEX IF NOT EXISTS idx_medicaciones_internacion_id ON medicaciones (internacion_id);
CREATE INDEX IF NOT EXISTS idx_medicaciones_indicada_por ON medicaciones (indicada_por);

COMMENT ON TABLE medicaciones IS 'Medicación indicada durante una internación (medicamento, dosis, vía, frecuencia y vigencia)';
