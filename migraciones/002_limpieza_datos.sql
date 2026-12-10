-- 002: limpieza de datos (emergencias, camas inconsistentes y nombres con codificación rota)
-- No elimina pacientes, internaciones, turnos ni derivaciones.

-- Emergencias registradas: se vacía la tabla y se reinicia su numeración
DELETE FROM emergencias;
SELECT setval(pg_get_serial_sequence('emergencias', 'id'), 1, false);

-- Camas marcadas como ocupadas sin paciente: vuelven a estar libres
UPDATE camas SET estado = 'libre_higienizada', sexo = NULL
WHERE estado = 'ocupada' AND paciente_id IS NULL;

-- Camas sin paciente no deben conservar el sexo (bloqueo viejo de la habitación)
UPDATE camas SET sexo = NULL
WHERE paciente_id IS NULL AND sexo IS NOT NULL;

-- Texto UTF-8 leído como Latin-1 (mojibake): se reemplazan las secuencias más comunes.
-- Se arman con chr() para que el archivo no dependa de la codificación del cliente.
CREATE FUNCTION pg_temp.arreglar_mojibake(texto text) RETURNS text AS $$
  SELECT replace(replace(replace(replace(replace(replace(replace(texto,
    chr(195) || chr(169), chr(233)),     -- é
    chr(195) || chr(161), chr(225)),     -- á
    chr(195) || chr(173), chr(237)),     -- í
    chr(195) || chr(179), chr(243)),     -- ó
    chr(195) || chr(186), chr(250)),     -- ú
    chr(195) || chr(177), chr(241)),     -- ñ
    chr(195) || chr(8240), chr(201))     -- É
$$ LANGUAGE sql IMMUTABLE;

UPDATE medicos
SET nombre = pg_temp.arreglar_mojibake(nombre),
    especialidad = pg_temp.arreglar_mojibake(especialidad)
WHERE nombre LIKE '%' || chr(195) || '%' OR especialidad LIKE '%' || chr(195) || '%';

UPDATE pacientes
SET nombre = pg_temp.arreglar_mojibake(nombre)
WHERE nombre LIKE '%' || chr(195) || '%';
