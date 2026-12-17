-- =====================================================================
-- Respaldo de la base de datos del Sistema HIS (hospital)
-- Crea el esquema completo (tablas, claves, restricciones, indices y
-- comentarios) y carga los datos de prueba (un usuario por rol, un turno
-- y las camas necesarias). Contrasena de todos los usuarios: Hospital2026
--
-- Uso (sobre una base nueva y vacia):
--   createdb his_db
--   psql -v ON_ERROR_STOP=1 --single-transaction -d his_db -f hospital.sql
--
-- Se arma con el esquema base original (sin datos) mas las migraciones
-- 001 a 010 de la carpeta migraciones/, en orden. Al final se registran
-- como aplicadas para que "pnpm run migrar" no las vuelva a ejecutar.
-- =====================================================================

SET statement_timeout = 0;
SET lock_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET check_function_bodies = false;
SET client_min_messages = warning;

-- ---------------------------------------------------------------------
-- Parte 1: esquema base (tablas originales, sin datos)
-- ---------------------------------------------------------------------
SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- TOC entry 226 (class 1259 OID 16969)
-- Name: alas; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.alas (
    id integer NOT NULL,
    nombre character varying(50) NOT NULL
);


--
-- TOC entry 225 (class 1259 OID 16968)
-- Name: alas_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.alas_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- TOC entry 5006 (class 0 OID 0)
-- Dependencies: 225
-- Name: alas_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.alas_id_seq OWNED BY public.alas.id;


--
-- TOC entry 230 (class 1259 OID 16988)
-- Name: camas; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.camas (
    id integer NOT NULL,
    habitacion_id integer NOT NULL,
    paciente_id integer,
    estado character varying(20) DEFAULT 'libre_higienizada'::character varying NOT NULL,
    sexo character(1),
    CONSTRAINT camas_estado_check CHECK (((estado)::text = ANY ((ARRAY['libre_higienizada'::character varying, 'ocupada'::character varying, 'higienizando'::character varying])::text[])))
);


--
-- TOC entry 229 (class 1259 OID 16987)
-- Name: camas_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.camas_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- TOC entry 5007 (class 0 OID 0)
-- Dependencies: 229
-- Name: camas_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.camas_id_seq OWNED BY public.camas.id;


--
-- TOC entry 224 (class 1259 OID 16949)
-- Name: derivaciones; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.derivaciones (
    id integer NOT NULL,
    paciente_id integer NOT NULL,
    medico_id integer,
    motivo_derivacion text NOT NULL,
    creado_en timestamp without time zone DEFAULT now(),
    especialidad_derivacion character varying(100)
);


--
-- TOC entry 223 (class 1259 OID 16948)
-- Name: derivaciones_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.derivaciones_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- TOC entry 5008 (class 0 OID 0)
-- Dependencies: 223
-- Name: derivaciones_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.derivaciones_id_seq OWNED BY public.derivaciones.id;


--
-- TOC entry 234 (class 1259 OID 17041)
-- Name: emergencias; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.emergencias (
    id integer NOT NULL,
    motivo text NOT NULL,
    sexo character(1) NOT NULL,
    cama_id integer,
    creado_en timestamp without time zone DEFAULT now()
);


--
-- TOC entry 233 (class 1259 OID 17040)
-- Name: emergencias_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.emergencias_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- TOC entry 5009 (class 0 OID 0)
-- Dependencies: 233
-- Name: emergencias_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.emergencias_id_seq OWNED BY public.emergencias.id;


--
-- TOC entry 228 (class 1259 OID 16976)
-- Name: habitaciones; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.habitaciones (
    id integer NOT NULL,
    ala_id integer NOT NULL,
    nombre character varying(50) NOT NULL
);


--
-- TOC entry 227 (class 1259 OID 16975)
-- Name: habitaciones_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.habitaciones_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- TOC entry 5010 (class 0 OID 0)
-- Dependencies: 227
-- Name: habitaciones_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.habitaciones_id_seq OWNED BY public.habitaciones.id;


--
-- TOC entry 232 (class 1259 OID 17017)
-- Name: internaciones; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.internaciones (
    id integer NOT NULL,
    paciente_id integer NOT NULL,
    habitacion_id integer NOT NULL,
    fecha_ingreso timestamp without time zone DEFAULT now() NOT NULL,
    fecha_egreso timestamp without time zone,
    motivo text
);


--
-- TOC entry 231 (class 1259 OID 17016)
-- Name: internaciones_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.internaciones_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- TOC entry 5011 (class 0 OID 0)
-- Dependencies: 231
-- Name: internaciones_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.internaciones_id_seq OWNED BY public.internaciones.id;


--
-- TOC entry 222 (class 1259 OID 16942)
-- Name: medicos; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.medicos (
    id integer NOT NULL,
    nombre character varying(100) NOT NULL,
    especialidad character varying(100),
    email character varying(120),
    usuario character varying(80),
    password character varying(100)
);


--
-- TOC entry 221 (class 1259 OID 16941)
-- Name: medicos_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.medicos_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- TOC entry 5012 (class 0 OID 0)
-- Dependencies: 221
-- Name: medicos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.medicos_id_seq OWNED BY public.medicos.id;


--
-- TOC entry 218 (class 1259 OID 16918)
-- Name: pacientes; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.pacientes (
    id integer NOT NULL,
    nombre character varying(100) NOT NULL,
    direccion character varying(200),
    telefono character varying(30),
    contacto_emergencia character varying(30),
    fecha_nacimiento date,
    obra_social character varying(100),
    sexo character(1),
    created_at timestamp without time zone DEFAULT now(),
    email character varying(120),
    password character varying(100),
    dni character varying(20),
    tipo_sangre character varying(5),
    CONSTRAINT pacientes_sexo_check CHECK ((sexo = ANY (ARRAY['M'::bpchar, 'F'::bpchar]))),
    CONSTRAINT tipo_sangre_valido CHECK (((tipo_sangre)::text = ANY ((ARRAY['A+'::character varying, 'A-'::character varying, 'B+'::character varying, 'B-'::character varying, 'AB+'::character varying, 'AB-'::character varying, 'O+'::character varying, 'O-'::character varying])::text[])))
);


--
-- TOC entry 217 (class 1259 OID 16917)
-- Name: pacientes_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.pacientes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- TOC entry 5013 (class 0 OID 0)
-- Dependencies: 217
-- Name: pacientes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.pacientes_id_seq OWNED BY public.pacientes.id;


--
-- TOC entry 220 (class 1259 OID 16927)
-- Name: turnos; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.turnos (
    id integer NOT NULL,
    paciente_id integer NOT NULL,
    motivo_turno text NOT NULL,
    creado_en timestamp without time zone DEFAULT now(),
    fecha timestamp without time zone DEFAULT now()
);


--
-- Name: sesiones; Type: TABLE; Schema: public
-- Sesiones de express-session (la app también la crea sola si no existe)
--

CREATE TABLE IF NOT EXISTS public.sesiones (
    sid character varying NOT NULL PRIMARY KEY,
    sess json NOT NULL,
    expira timestamp with time zone NOT NULL
);

CREATE INDEX IF NOT EXISTS sesiones_expira_idx ON public.sesiones (expira);


--
-- TOC entry 219 (class 1259 OID 16926)
-- Name: turnos_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.turnos_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- TOC entry 5014 (class 0 OID 0)
-- Dependencies: 219
-- Name: turnos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.turnos_id_seq OWNED BY public.turnos.id;


--
-- TOC entry 4790 (class 2604 OID 16972)
-- Name: alas id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.alas ALTER COLUMN id SET DEFAULT nextval('public.alas_id_seq'::regclass);


--
-- TOC entry 4792 (class 2604 OID 16991)
-- Name: camas id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.camas ALTER COLUMN id SET DEFAULT nextval('public.camas_id_seq'::regclass);


--
-- TOC entry 4788 (class 2604 OID 16952)
-- Name: derivaciones id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.derivaciones ALTER COLUMN id SET DEFAULT nextval('public.derivaciones_id_seq'::regclass);


--
-- TOC entry 4796 (class 2604 OID 17044)
-- Name: emergencias id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.emergencias ALTER COLUMN id SET DEFAULT nextval('public.emergencias_id_seq'::regclass);


--
-- TOC entry 4791 (class 2604 OID 16979)
-- Name: habitaciones id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.habitaciones ALTER COLUMN id SET DEFAULT nextval('public.habitaciones_id_seq'::regclass);


--
-- TOC entry 4794 (class 2604 OID 17020)
-- Name: internaciones id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.internaciones ALTER COLUMN id SET DEFAULT nextval('public.internaciones_id_seq'::regclass);


--
-- TOC entry 4787 (class 2604 OID 16945)
-- Name: medicos id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.medicos ALTER COLUMN id SET DEFAULT nextval('public.medicos_id_seq'::regclass);


--
-- TOC entry 4782 (class 2604 OID 16921)
-- Name: pacientes id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.pacientes ALTER COLUMN id SET DEFAULT nextval('public.pacientes_id_seq'::regclass);


--
-- TOC entry 4784 (class 2604 OID 16930)
-- Name: turnos id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.turnos ALTER COLUMN id SET DEFAULT nextval('public.turnos_id_seq'::regclass);


--
-- TOC entry 4820 (class 2606 OID 16974)
-- Name: alas alas_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.alas
    ADD CONSTRAINT alas_pkey PRIMARY KEY (id);


--
-- TOC entry 4824 (class 2606 OID 16995)
-- Name: camas camas_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.camas
    ADD CONSTRAINT camas_pkey PRIMARY KEY (id);


--
-- TOC entry 4818 (class 2606 OID 16957)
-- Name: derivaciones derivaciones_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.derivaciones
    ADD CONSTRAINT derivaciones_pkey PRIMARY KEY (id);


--
-- TOC entry 4802 (class 2606 OID 17038)
-- Name: pacientes dni_unico; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.pacientes
    ADD CONSTRAINT dni_unico UNIQUE (dni);


--
-- TOC entry 4804 (class 2606 OID 17057)
-- Name: pacientes email_unico; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.pacientes
    ADD CONSTRAINT email_unico UNIQUE (email);


--
-- TOC entry 4828 (class 2606 OID 17049)
-- Name: emergencias emergencias_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.emergencias
    ADD CONSTRAINT emergencias_pkey PRIMARY KEY (id);


--
-- TOC entry 4822 (class 2606 OID 16981)
-- Name: habitaciones habitaciones_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.habitaciones
    ADD CONSTRAINT habitaciones_pkey PRIMARY KEY (id);


--
-- TOC entry 4826 (class 2606 OID 17023)
-- Name: internaciones internaciones_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.internaciones
    ADD CONSTRAINT internaciones_pkey PRIMARY KEY (id);


--
-- TOC entry 4812 (class 2606 OID 17007)
-- Name: medicos medicos_email_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.medicos
    ADD CONSTRAINT medicos_email_key UNIQUE (email);


--
-- TOC entry 4814 (class 2606 OID 16947)
-- Name: medicos medicos_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.medicos
    ADD CONSTRAINT medicos_pkey PRIMARY KEY (id);


--
-- TOC entry 4816 (class 2606 OID 17009)
-- Name: medicos medicos_usuario_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.medicos
    ADD CONSTRAINT medicos_usuario_key UNIQUE (usuario);


--
-- TOC entry 4806 (class 2606 OID 17013)
-- Name: pacientes pacientes_email_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.pacientes
    ADD CONSTRAINT pacientes_email_key UNIQUE (email);


--
-- TOC entry 4808 (class 2606 OID 16925)
-- Name: pacientes pacientes_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.pacientes
    ADD CONSTRAINT pacientes_pkey PRIMARY KEY (id);


--
-- TOC entry 4810 (class 2606 OID 16935)
-- Name: turnos turnos_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.turnos
    ADD CONSTRAINT turnos_pkey PRIMARY KEY (id);


--
-- TOC entry 4833 (class 2606 OID 16996)
-- Name: camas camas_habitacion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.camas
    ADD CONSTRAINT camas_habitacion_id_fkey FOREIGN KEY (habitacion_id) REFERENCES public.habitaciones(id) ON DELETE CASCADE;


--
-- TOC entry 4834 (class 2606 OID 17001)
-- Name: camas camas_paciente_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.camas
    ADD CONSTRAINT camas_paciente_id_fkey FOREIGN KEY (paciente_id) REFERENCES public.pacientes(id);


--
-- TOC entry 4830 (class 2606 OID 16963)
-- Name: derivaciones derivaciones_medico_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.derivaciones
    ADD CONSTRAINT derivaciones_medico_id_fkey FOREIGN KEY (medico_id) REFERENCES public.medicos(id);


--
-- TOC entry 4831 (class 2606 OID 16958)
-- Name: derivaciones derivaciones_paciente_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.derivaciones
    ADD CONSTRAINT derivaciones_paciente_id_fkey FOREIGN KEY (paciente_id) REFERENCES public.pacientes(id) ON DELETE CASCADE;


--
-- TOC entry 4837 (class 2606 OID 17050)
-- Name: emergencias emergencias_cama_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.emergencias
    ADD CONSTRAINT emergencias_cama_id_fkey FOREIGN KEY (cama_id) REFERENCES public.camas(id) ON DELETE SET NULL;


--
-- TOC entry 4832 (class 2606 OID 16982)
-- Name: habitaciones habitaciones_ala_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.habitaciones
    ADD CONSTRAINT habitaciones_ala_id_fkey FOREIGN KEY (ala_id) REFERENCES public.alas(id) ON DELETE CASCADE;


--
-- TOC entry 4835 (class 2606 OID 17029)
-- Name: internaciones internaciones_habitacion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.internaciones
    ADD CONSTRAINT internaciones_habitacion_id_fkey FOREIGN KEY (habitacion_id) REFERENCES public.habitaciones(id);


--
-- TOC entry 4836 (class 2606 OID 17024)
-- Name: internaciones internaciones_paciente_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.internaciones
    ADD CONSTRAINT internaciones_paciente_id_fkey FOREIGN KEY (paciente_id) REFERENCES public.pacientes(id);


--
-- TOC entry 4829 (class 2606 OID 16936)
-- Name: turnos turnos_paciente_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.turnos
    ADD CONSTRAINT turnos_paciente_id_fkey FOREIGN KEY (paciente_id) REFERENCES public.pacientes(id) ON DELETE CASCADE;


-- ---------------------------------------------------------------------
-- Migracion 001_endurecer_esquema.sql
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Migracion 002_limpieza_datos.sql
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Migracion 003_emergencias_nn.sql
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Migracion 004_historial_clinico.sql
-- ---------------------------------------------------------------------
-- 004: historial clínico (registro del alta de cada internación)
-- Tercera forma normal: solo guarda lo propio del alta y referencia a la internación;
-- paciente, cama, médicos y derivación se obtienen por las claves foráneas (ver la vista).

CREATE TABLE IF NOT EXISTS historial_clinico (
  id serial PRIMARY KEY,
  internacion_id integer NOT NULL UNIQUE REFERENCES internaciones(id) ON DELETE RESTRICT,
  medico_alta_id integer NOT NULL REFERENCES medicos(id),
  fecha_alta timestamptz NOT NULL DEFAULT now(),
  tipo_alta varchar(25) NOT NULL
    CHECK (tipo_alta IN ('medica', 'voluntaria', 'derivacion_externa', 'fallecimiento')),
  diagnostico_final text NOT NULL,
  indicaciones text,
  receta text,
  seguimiento text
);

CREATE INDEX IF NOT EXISTS idx_historial_clinico_medico_alta_id ON historial_clinico (medico_alta_id);

-- Registro completo: quién, cuándo y dónde (paciente, ingreso, derivación y alta)
CREATE OR REPLACE VIEW vista_historial_clinico AS
SELECT
  h.id,
  h.internacion_id,
  h.fecha_alta,
  h.tipo_alta,
  h.diagnostico_final,
  h.indicaciones,
  h.receta,
  h.seguimiento,
  h.medico_alta_id,
  ma.nombre AS medico_alta,
  ma.especialidad AS medico_alta_especialidad,
  i.paciente_id,
  p.nombre AS paciente_nombre,
  p.dni,
  p.sexo,
  p.fecha_nacimiento,
  p.tipo_sangre,
  p.obra_social,
  p.es_nn,
  i.fecha_ingreso,
  i.fecha_egreso,
  i.origen,
  i.motivo,
  i.cama_id,
  hab.nombre AS habitacion,
  al.nombre AS ala,
  i.medico_ingreso_id,
  mi.nombre AS medico_ingreso,
  i.derivacion_id,
  d.motivo_derivacion,
  d.medico_id AS medico_derivante_id,
  md.nombre AS medico_derivante,
  md.especialidad AS medico_derivante_especialidad
FROM historial_clinico h
JOIN internaciones i ON i.id = h.internacion_id
JOIN pacientes p ON p.id = i.paciente_id
JOIN habitaciones hab ON hab.id = i.habitacion_id
JOIN alas al ON al.id = hab.ala_id
JOIN medicos ma ON ma.id = h.medico_alta_id
LEFT JOIN medicos mi ON mi.id = i.medico_ingreso_id
LEFT JOIN derivaciones d ON d.id = i.derivacion_id
LEFT JOIN medicos md ON md.id = d.medico_id;

-- ---------------------------------------------------------------------
-- Migracion 005_turnos_estado.sql
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Migracion 006_antecedentes_y_enfermeria.sql
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Migracion 007_evaluacion_medica.sql
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Migracion 008_cancelacion_internacion.sql
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Migracion 009_roles_personal.sql
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Migracion 010_datos_de_prueba.sql
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Migracion 011_turnos_solicitud.sql
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Migracion 012_especialidades_y_reserva.sql
-- ---------------------------------------------------------------------
-- 012: una sola lista de especialidades para el personal y los turnos, y el estado 'reservado'
-- (admisión ya le asignó fecha y médico al turno; falta que el médico lo acepte).

-- Lleva el texto libre que había a la lista de la aplicación (utilidades/etiquetas.js)
CREATE FUNCTION pg_temp.especialidad_de_lista(v text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN k IN ('clinica medica', 'clinico', 'clinica', 'medicina general', 'medico clinico', 'clinico general') THEN 'Clínica médica'
    WHEN k LIKE 'cardiolog%' THEN 'Cardiología'
    WHEN k LIKE 'traumatolog%' THEN 'Traumatología'
    WHEN k LIKE 'pediat%' THEN 'Pediatría'
    WHEN k LIKE 'ginecolog%' OR k LIKE 'obstet%' THEN 'Ginecología y obstetricia'
    WHEN k LIKE 'ciruj%' OR k LIKE 'cirugia%' THEN 'Cirugía general'
    WHEN k LIKE 'neumonolog%' THEN 'Neumonología'
    WHEN k LIKE 'urolog%' THEN 'Urología'
    ELSE 'Otra'
  END
  FROM (SELECT translate(lower(trim(v)), 'áéíóú', 'aeiou') AS k) AS t
$$;

UPDATE medicos SET especialidad = pg_temp.especialidad_de_lista(especialidad) WHERE especialidad IS NOT NULL;
UPDATE turnos SET especialidad = pg_temp.especialidad_de_lista(especialidad) WHERE especialidad IS NOT NULL;

ALTER TABLE turnos DROP CONSTRAINT IF EXISTS turnos_estado_check;
ALTER TABLE turnos ADD CONSTRAINT turnos_estado_check
  CHECK (estado IN ('solicitado', 'reservado', 'pendiente', 'atendido', 'cancelado', 'rechazado'));

-- Un turno reservado o confirmado siempre tiene médico asignado
ALTER TABLE turnos DROP CONSTRAINT IF EXISTS turnos_reservado_medico_check;
ALTER TABLE turnos ADD CONSTRAINT turnos_reservado_medico_check
  CHECK (estado <> 'reservado' OR medico_id IS NOT NULL);

COMMENT ON COLUMN turnos.estado IS 'solicitado (espera a admisión), reservado (espera al médico), pendiente (confirmado), atendido, cancelado o rechazado';
COMMENT ON COLUMN turnos.medico_id IS 'Médico asignado por admisión; al atender, el que lo atendió';

-- 013: horario de atención de cada médico. El hospital atiende turnos de corrido de 08:00 a 21:00,
-- dividido en dos franjas: mañana (08:00 a 14:30) y tarde (14:30 a 21:00). Los turnos duran 30 minutos.

ALTER TABLE medicos ADD COLUMN IF NOT EXISTS franja varchar(6);
ALTER TABLE medicos DROP CONSTRAINT IF EXISTS medicos_franja_check;
ALTER TABLE medicos ADD CONSTRAINT medicos_franja_check CHECK (franja IS NULL OR franja IN ('manana', 'tarde'));

-- Reparte a los médicos ya cargados: en cada especialidad, uno a la mañana y el siguiente a la tarde
UPDATE medicos m
SET franja = CASE WHEN r.orden % 2 = 1 THEN 'manana' ELSE 'tarde' END
FROM (
  SELECT id, row_number() OVER (PARTITION BY especialidad ORDER BY id) AS orden
  FROM medicos WHERE rol = 'medico'
) AS r
WHERE m.id = r.id AND m.franja IS NULL;

-- Un médico no puede tener dos turnos vigentes en el mismo horario
CREATE UNIQUE INDEX IF NOT EXISTS turnos_medico_horario_unico ON turnos (medico_id, fecha_turno)
  WHERE medico_id IS NOT NULL AND estado IN ('solicitado', 'reservado', 'pendiente');

COMMENT ON COLUMN medicos.franja IS 'Horario de atención de turnos: manana (08:00 a 14:30) o tarde (14:30 a 21:00). Solo médicos';
COMMENT ON COLUMN turnos.medico_id IS 'Médico elegido por el paciente (o asignado por admisión); al atender, el que lo atendió';

-- ---------------------------------------------------------------------
-- Registro de migraciones aplicadas (lo usa scripts/migrar.js)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS migraciones_aplicadas (
  nombre varchar PRIMARY KEY,
  aplicada_en timestamptz NOT NULL DEFAULT now()
);
INSERT INTO migraciones_aplicadas (nombre) VALUES
  ('001_endurecer_esquema.sql'),
  ('002_limpieza_datos.sql'),
  ('003_emergencias_nn.sql'),
  ('004_historial_clinico.sql'),
  ('005_turnos_estado.sql'),
  ('006_antecedentes_y_enfermeria.sql'),
  ('007_evaluacion_medica.sql'),
  ('008_cancelacion_internacion.sql'),
  ('009_roles_personal.sql'),
  ('010_datos_de_prueba.sql'),
  ('011_turnos_solicitud.sql'),
  ('012_especialidades_y_reserva.sql'),
  ('013_horarios_medicos.sql')
ON CONFLICT DO NOTHING;
