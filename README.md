# Trabajo-Practico-Integrador-WebII
Este proyecto es una aplicación web completa desarrollada para la gestión de internaciones hospitalarias. Permite administrar pacientes, médicos, camas, habitaciones, derivaciones y emergencias, todo desde una interfaz moderna y funcional.


Tecnologías que use: 
Node.js - entorno de ejecución del backend.
Express - framework web ligero para el servidor.
Pug - motor de plantillas usado para renderizar vistas en el servidor.
Tailwind CSS - framework CSS utility-first para diseño moderno y responsive.
PostgreSQL - base de datos relacional.
pg - cliente de PostgreSQL para Node.js.
bcryptjs - encriptación segura de contraseñas.
express-session - manejo de sesiones de usuario.
dotenv - configuración de variables de entorno.

Que puedo hacer en este proyecto? Registro e inicio de sesión para pacientes y personal médico.
Gestión de pacientes: turnos, derivaciones, internaciones y emergencias.
Administración visual de alas, habitaciones y camas.
Asignación de pacientes a camas con validaciones por sexo, estado de cama y tipo de sala.
Alta y baja de habitaciones, camas y pacientes.
Formularios conectados, datos prellenados, y vistas renderizadas en Pug.

Para este proyecto se necesita
RequisitosNode.js
PostgreSQL

Instalación y configuración

1) Instalar dependencias (la carpeta node_modules no se versiona):

    pnpm install   (o: npm install)

2) Crear un archivo `.env` en la raíz (no se versiona) con estas variables:

| Variable | Descripción | Ejemplo |
|---|---|---|
| `DATABASE_URL` | Cadena de conexión a PostgreSQL | `postgres://usuario:contraseña@localhost:5432/his_db` |
| `CODIGO_REGISTRO_STAFF` | Código para registrar personal médico | `SOYMEDICO2024` |
| `PUERTO` | Puerto local del servidor | `3000` |

Crear la base de datos con postgre
Como lo hice yo: 1) haber instalado postgreSQL
2) crear una terminal de bash en vscode
3) usar el siguiente comando para la creacion de base de datos y funcionamiento de la aplicacion:
A) psql -U postgres -d his_db -f hospital.sql
B) te deberia preguntrar tu contraseña de postgres y cargarte la base de datos

una vez terminado en una nueva terminal bash ejecutar el comando:
npm start (o npm run dev para recargar al guardar) y entrar a la primera pagina http://localhost:3000/inicio
## Estructura del proyecto

```
app.js                  Configuración de Express (vistas, sesión, middlewares) y montaje de las rutas
configuracion/          Conexión a PostgreSQL (conexionBD.js) y store de sesiones (sesionStore.js)
middlewares/auth.js     Control de acceso por rol: requiereRol, soloDoctor, soloPaciente
rutas/                  Un router por módulo:
  auth.js                 inicio, registro, login, logout y proceso de ingreso
  turnos.js               turnos: pedido, cancelación del paciente y agenda de los médicos
  portal.js               portal del paciente: mi perfil y mi historial
  derivaciones.js         derivaciones médicas
  pacientes.js            pacientes y admisiones
  habitaciones.js         habitaciones, camas y alas
  emergencias.js          emergencias: paciente NN, internación y cama de emergencia
  historial.js            historial clínico (listado y detalle de altas)
  api.js                  endpoints /api y /test-db
servicios/              Lógica con SQL reutilizable (emergencias, altas, turnos y portal del paciente), usada por las rutas dentro de una transacción
vistas/                 Plantillas Pug (layout.pug es la base compartida)
hospital.sql           Respaldo de la base: esquema completo y datos de prueba
```

Las sesiones se guardan en la tabla `sesiones` de PostgreSQL (se crea sola al iniciar la aplicación), de modo que funcionan también en Vercel, donde no hay memoria compartida entre instancias.

## Migraciones

Los cambios de esquema y de datos viven en `migraciones/*.sql` y se aplican en orden por nombre. El runner (`scripts/migrar.js`) guarda las ya aplicadas en la tabla `migraciones_aplicadas` y corre cada archivo en su propia transacción, por lo que es seguro ejecutarlo varias veces.

- **Local / desarrollo** (usa `DATABASE_URL`): `pnpm run migrar` (o `node scripts/migrar.js`).
- **Producción** (usa `DATABASE_URL_PRODUCCION`):
  1. `node scripts/migrar.js --produccion` es un simulacro: lista las migraciones pendientes y no escribe nada.
  2. Revisar la lista y, recién entonces, aplicarlas con `node scripts/migrar.js --produccion --confirmar`.

Para agregar un cambio, crear el siguiente archivo numerado (por ejemplo `003_descripcion.sql`); no se editan las migraciones ya aplicadas.

## Roles y flujo para probar

- **Paciente:** registrarse desde "Ingresar" > "Regístrate", iniciar sesión y usar el portal del paciente (ver más abajo).
- **Médico (staff):** registrarse con el código de staff (`CODIGO_REGISTRO_STAFF`) e iniciar sesión. Desde ahí puede usar habitaciones (`/habitaciones`), alas (`/alas`), pacientes (`/pacientes`), admisiones (`/admisiones`), derivaciones (`/derivacion`) e historial clínico (`/historial`).
- **Emergencia (pública):** `/emergencia` no requiere iniciar sesión y asigna una cama libre de la sala de emergencias según el sexo indicado. Crea un paciente NN (sin identificar, "NN-<id>") con su internación activa; la cama queda ocupada por ese paciente.

## Alta e historial clínico

- **Dar de alta:** el médico abre una cama ocupada en `/habitaciones` y usa "Dar de alta" (tipo de alta, diagnóstico final, indicaciones, receta y seguimiento). En una sola transacción se registra el alta en `historial_clinico`, se cierra la internación (y la emergencia, si la hubo) y la cama pasa a "higienizando". Una cama con internación activa no se libera desde el formulario de edición.
- **Historial clínico (`/historial`, solo médicos):** listado de altas con búsqueda por nombre o DNI (`?q=`) y detalle en `/historial/:id`: datos del paciente, ingreso, quién lo internó, quién lo derivó (con especialidad y motivo), alta, médico de alta y duración de la estadía. Se lee desde la vista `vista_historial_clinico` (migración 004).

## Ficha de internación

`GET /internaciones/:id` (solo médicos; se llega con "Ver ficha" desde la cama ocupada en `/habitaciones` o desde `/historial/:id`) reúne todo lo clínico de una estadía:

- **Datos:** paciente con contacto de emergencia, ingreso (origen, motivo, cama, quién internó, derivación) y **antecedentes** estructurados (enfermedades previas, cirugías, alergias, medicación habitual y familiares), que se guardan por paciente (`POST /internaciones/:id/antecedentes`, alta o actualización).
- **Enfermería:** varias evaluaciones por internación con presión arterial, frecuencia cardíaca y respiratoria, temperatura, saturación (opcional), aspecto general, síntomas y plan de cuidados (`POST /internaciones/:id/enfermeria`). Los rangos se validan en el servidor y con CHECK en la base.
- **Médica:** evaluaciones periódicas con diagnóstico, plan de tratamiento y observaciones (`POST /internaciones/:id/evaluacion-medica`).
- **Estudios:** se solicitan (`POST /internaciones/:id/estudios`), se les carga el resultado (`POST /estudios/:id/resultado`) o se cancelan (`POST /estudios/:id/cancelar`).
- **Medicación:** se indica con dosis, vía y frecuencia (`POST /internaciones/:id/medicaciones`) y se suspende (`POST /medicaciones/:id/suspender`); para ajustar una dosis se suspende y se indica la nueva.

Solo una internación activa admite registros nuevos: al dar el alta la ficha pasa a solo lectura y el detalle del historial (`/historial/:id`) muestra las mismas secciones. Tablas en las migraciones 006 y 007.

## Admisión, cancelación, pacientes NN y traslado

- **Admisión (`/admisiones`):** se busca al paciente por DNI. Si existe se actualizan sus datos personales y de seguro ("Paciente existente"); si no, se crea su cuenta ("Paciente nuevo"). El mismo formulario registra la internación: motivo, origen (admisión directa, turno o derivación pendientes, que quedan vinculados) y una cama libre e higienizada; en habitaciones de 2 camas no se asigna si la otra está ocupada por un paciente de sexo diferente. Todo ocurre en una transacción (`POST /admisiones`) y rechaza al paciente que ya tiene una internación activa. Las reglas de cama están en `servicios/camas.js` y las comparte la edición de camas de `/habitaciones`.
- **Cancelación (`POST /internaciones/:id/cancelar`):** para errores de carga o si el paciente se arrepiente. Pide el motivo, guarda quién canceló y cuándo (migración 008), cierra la emergencia asociada y libera la cama: "libre e higienizada" si se marca "La cama no llegó a usarse", si no "higienizando". Funciona también sin cama. Si la internación ya tiene evaluaciones, estudios o medicación se bloquea y corresponde dar el alta. El motivo se ve en la ficha y en `/mi-historial`.
- **Identificar un paciente NN (`POST /internaciones/:id/identificar`):** desde la ficha. Con un DNI nuevo se completan los datos de la misma fila. Si el DNI ya pertenece a un paciente, la internación, la emergencia, la cama y los antecedentes pasan a ese paciente (que conserva sus datos y completa los vacíos) y se elimina el registro NN; se rechaza si ese paciente ya tiene una internación activa o el sexo no es compatible con la habitación.
- **Traslado desde emergencias (`POST /internaciones/:id/trasladar`):** es el caso del paciente derivado por la guardia, que ya tiene la atención registrada: solo cambia su ubicación a una cama de sala libre e higienizada; la cama de emergencias pasa a "higienizando" y la emergencia se cierra.

## Portal del paciente y agenda de turnos

Al iniciar sesión, el paciente entra a `/mis-turnos`. Rutas (solo rol paciente):

- `GET /turno` y `POST /turno-nuevo`: pedir un turno con fecha y hora futuras, especialidad y motivo. Se puede tener más de un turno pendiente.
- `GET /mis-turnos`: turnos propios (pendientes primero), con estado y "Atendido por Dr. X" cuando corresponde. `POST /mis-turnos/:id/cancelar` cancela un turno propio que siga pendiente.
- `GET /mi-perfil` y `POST /mi-perfil`: datos personales de solo lectura y edición de los datos de contacto (teléfono, dirección, contacto de emergencia y obra social). El email, el DNI, el sexo, la fecha de nacimiento y el tipo de sangre no se editan desde acá.
- `GET /mi-historial`: internaciones, altas (diagnóstico, indicaciones, receta, seguimiento y médico), derivaciones y turnos atendidos. Además muestra los estudios propios (tipo, estado, resultado solo si ya se realizó, quién lo solicitó y fechas) y, por internación, los médicos que te atendieron (los que hicieron evaluaciones médicas y el que dio el alta). Cada paciente ve solo sus datos.

Para los médicos:

- `GET /turnos`: agenda de turnos con filtro `?estado=pendiente|atendido|cancelado|todos` (por defecto, pendientes con los de hoy en adelante primero).
- `POST /turnos/:id/atender`: marca el turno como atendido por el médico de la sesión. `POST /turnos/:id/cancelar`: lo cancela. Ambas solo aplican a turnos pendientes.

Los estados, la fecha pedida y el médico que atendió viven en la tabla `turnos` (migración 005).

Las rutas de cada rol están protegidas: si no se tiene el rol correspondiente, los GET redirigen a `/inicio?error=acceso_denegado` y el resto de los métodos responden 403.
