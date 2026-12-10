-- 010: datos de prueba (un usuario por rol y la infraestructura minima para probar el flujo).
-- Todos los usuarios usan la contrasena Hospital2026. Es idempotente: no pisa datos existentes.

-- Personal: un usuario por rol
INSERT INTO medicos (nombre, usuario, email, password, especialidad, rol) VALUES
  ('Martin Medina', 'medico', 'medico@hospital.com', '$2b$10$/QvGqMhUQALNzymKr9.rrO5.elb2AXULtImBfp8fqi9TMN4RA3rrC', 'Clinica medica', 'medico'),
  ('Elena Enfermera', 'enfermero', 'enfermero@hospital.com', '$2b$10$7YpUAcnqT5I5WLAOR.85p.uiwSn3K5.3ATeZtTRjZ9qbClvqNJimK', NULL, 'enfermero'),
  ('Adrian Admision', 'admision', 'admision@hospital.com', '$2b$10$pQAYUMbZ5OcjlLz1WNVVcuxbvrB1VVQ1a136GNLehdYPsaClhaFC2', NULL, 'admision')
ON CONFLICT DO NOTHING;

-- Paciente de prueba con sus datos completos
INSERT INTO pacientes (nombre, email, password, telefono, sexo, dni, fecha_nacimiento, tipo_sangre)
VALUES ('Paula Paciente', 'paciente@hospital.com', '$2b$10$tlqJ.FSKLnytxoMdMRZdt.Y3UVOs0NMMZ47AFhkrzq1AnEZiv/eBW', '2664000000', 'F', '10000001', '1990-05-15', 'O+')
ON CONFLICT DO NOTHING;

-- Un turno pendiente a futuro para el paciente de prueba
INSERT INTO turnos (paciente_id, motivo_turno, fecha_turno, estado, especialidad)
SELECT p.id, 'Control general', date_trunc('day', now()) + interval '30 days 10 hours', 'pendiente', 'Clinica medica'
FROM pacientes p
WHERE p.email = 'paciente@hospital.com'
  AND NOT EXISTS (SELECT 1 FROM turnos t WHERE t.paciente_id = p.id AND t.estado = 'pendiente');

-- Infraestructura minima: un ala de emergencias y una sala comun con camas libres e higienizadas
DO $infra$
DECLARE
  v_ala integer;
  v_hab integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM alas a
    JOIN habitaciones h ON h.ala_id = a.id
    JOIN camas c ON c.habitacion_id = h.id
    WHERE a.nombre ILIKE '%emergencia%' AND c.estado = 'libre_higienizada'
  ) THEN
    INSERT INTO alas (nombre) VALUES ('Emergencias') RETURNING id INTO v_ala;
    INSERT INTO habitaciones (ala_id, nombre) VALUES (v_ala, 'Sala de emergencias') RETURNING id INTO v_hab;
    INSERT INTO camas (habitacion_id, estado) VALUES (v_hab, 'libre_higienizada'), (v_hab, 'libre_higienizada');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM habitaciones h
    JOIN alas a ON a.id = h.ala_id
    WHERE a.nombre NOT ILIKE '%emergencia%'
      AND (SELECT count(*) FROM camas c WHERE c.habitacion_id = h.id) = 2
      AND NOT EXISTS (SELECT 1 FROM camas c WHERE c.habitacion_id = h.id AND c.estado <> 'libre_higienizada')
  ) THEN
    INSERT INTO alas (nombre) VALUES ('Ala de internacion') RETURNING id INTO v_ala;
    INSERT INTO habitaciones (ala_id, nombre) VALUES (v_ala, 'Habitacion 101') RETURNING id INTO v_hab;
    INSERT INTO camas (habitacion_id, estado) VALUES (v_hab, 'libre_higienizada'), (v_hab, 'libre_higienizada');
  END IF;
END
$infra$;
