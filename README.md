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
Tres roles de personal (médico, enfermero y admisión) con permisos distintos, más el portal del paciente.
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
| `DATABASE_URL` | Cadena de conexión a PostgreSQL (si es `localhost` se conecta sin SSL; si es remota, con SSL) | `postgres://usuario:contraseña@localhost:5432/his_db` |
| `CODIGO_REGISTRO_STAFF` | Código para registrar personal médico | `SOYMEDICO2024` |
| `PUERTO` | Puerto local del servidor | `3000` |

## Restaurar la base

El respaldo `hospital.sql` (en la raíz) crea todo el esquema (tablas, claves foráneas, CHECK, índices y comentarios) y carga los datos de prueba. Está armado con el esquema original más las migraciones 001 a 013, y las deja registradas en `migraciones_aplicadas`.

1. Crear una base nueva y cargar el respaldo:

       createdb -U postgres his_db
       psql -U postgres -v ON_ERROR_STOP=1 --single-transaction -d his_db -f hospital.sql

2. Crear el `.env` (ver la tabla de arriba) apuntando a esa base.
3. Instalar y arrancar: `pnpm install` (o `npm install`) y `pnpm start` (o `npm start`). Abrir http://localhost:3000/inicio.

## Usuarios de prueba

Todos usan la contraseña `Hospital2026`. El personal ingresa por "Ingresar" > pestaña "Personal" y el paciente por la pestaña "Paciente".

| Rol | Usuario / email | Qué puede hacer |
|---|---|---|
| Médico | `medico` o `medico@hospital.com` | Todo lo clínico: ficha, evaluación médica, estudios, medicación, alta, derivaciones e historial. Acepta o devuelve los turnos que admisión le reserva y atiende los suyos. También puede cancelar, identificar y trasladar internaciones. |
| Enfermero | `enfermero` o `enfermero@hospital.com` | Ver camas y fichas, cargar antecedentes y evaluaciones de enfermería, y marcar como libre una cama que estaba higienizándose. No asigna pacientes. |
| Admisión | `admision` o `admision@hospital.com` | Admitir por DNI, cargar el DNI de los pacientes, aprobar o rechazar pedidos de turno y reservarlos a un médico, habitaciones, camas y alas, pacientes (editar y eliminar), identificar NN, trasladar y cancelar internaciones. No ve lo clínico. |
| Paciente | `paciente@hospital.com` | Portal del paciente: pedir y cancelar turnos, mi perfil y mi historial. Tiene un turno confirmado cargado. |

### Datos de demostración

`pnpm run demo` borra todos los datos y carga un hospital de ejemplo (es el que está en producción): admisión, 2 enfermeros, 2 médicos por especialidad (`clinica1` de mañana y `clinica2` de tarde, `cardiologia1`, `cardiologia2`, etc.) y 10 pacientes (`paciente1@hospital.com` a `paciente10@hospital.com`) en situaciones distintas: internados, con alta, esperando turno o sin nada. Contraseña: `Hospital2026`.

El panel **Developer** (abajo a la izquierda) lista todas esas cuentas. Como muestra contraseñas, solo aparece en local o en Vercel con la variable `MODO_DEMO=1`.

## Estructura del proyecto

```
app.js                  Configuración de Express (vistas, sesión, middlewares) y montaje de las rutas
rutas/                  Qué dirección existe y quién puede usarla: dirección + middleware + controlador
controladores/          Reciben la petición, llaman al modelo y responden (página, redirección o error). Sin SQL
modelos/                SQL y reglas del hospital (camas, admisión, internaciones, altas, turnos...)
vistas/                 Plantillas Pug (layout.pug es la base compartida)
middlewares/auth.js     Control de acceso por rol: requiereRol, soloMedico, soloAdmision, soloPaciente, personal y combinaciones
configuracion/          Conexión a PostgreSQL (conexionBD.js, ssl.js) y store de sesiones (sesionStore.js)
utilidades/             Formato de fechas, nombres que se muestran en las vistas, redirecciones y datos de demostración
scripts/                migrar.js (aplica migraciones) y datos-demo.js (carga el hospital de ejemplo)
migraciones/            Cambios de la base, numerados (los aplica scripts/migrar.js)
hospital.sql            Respaldo de la base: esquema completo y datos de prueba
```

Las sesiones se guardan en la tabla `sesiones` de PostgreSQL (se crea sola al iniciar la aplicación), de modo que funcionan también en Vercel, donde no hay memoria compartida entre instancias.

### Cómo viaja una petición

```
navegador -> app.js (sesión) -> rutas/ (¿tiene permiso?) -> controladores/ -> modelos/ -> PostgreSQL
                                                                 |
navegador <----------------- vistas/ (Pug) <---------------------+
```

Cuando un cambio toca varias tablas, el controlador abre una transacción (`pool.enTransaccion`) y se la pasa al modelo: se guarda todo o no se guarda nada.

## Migraciones

Los cambios de esquema y de datos viven en `migraciones/*.sql` y se aplican en orden por nombre. El runner (`scripts/migrar.js`) guarda las ya aplicadas en la tabla `migraciones_aplicadas` y corre cada archivo en su propia transacción, por lo que es seguro ejecutarlo varias veces.

- **Local / desarrollo** (usa `DATABASE_URL`): `pnpm run migrar` (o `node scripts/migrar.js`).
- **Producción** (usa `DATABASE_URL_PRODUCCION`):
  1. `node scripts/migrar.js --produccion` es un simulacro: lista las migraciones pendientes y no escribe nada.
  2. Revisar la lista y, recién entonces, aplicarlas con `node scripts/migrar.js --produccion --confirmar`.

Para agregar un cambio, crear el siguiente archivo numerado (por ejemplo `003_descripcion.sql`); no se editan las migraciones ya aplicadas.

## Roles y flujo para probar

- **Paciente:** registrarse desde "Ingresar" > "Regístrate", iniciar sesión y usar el portal del paciente (ver más abajo).
- **Personal (médico, enfermero o admisión):** registrarse con el código de personal (`CODIGO_REGISTRO_STAFF`) eligiendo el rol (la especialidad se pide solo a los médicos y se elige de una lista) o usar los usuarios de prueba. Qué puede hacer cada uno está en "Permisos por rol".
- **Emergencia (admisión):** `/emergencia` la registra solo el personal de admisión; asigna una cama libre de la sala de emergencias según el sexo indicado. Crea un paciente NN (sin identificar, "NN-<id>") con su internación activa; la cama queda ocupada por ese paciente.

## Alta e historial clínico

- **Dar de alta:** el médico abre una cama ocupada en `/habitaciones` y usa "Dar de alta" (tipo de alta, diagnóstico final, indicaciones, receta y seguimiento). En una sola transacción se registra el alta en `historial_clinico`, se cierra la internación (y la emergencia, si la hubo) y la cama pasa a "higienizando". Una cama con internación activa no se libera desde el formulario de edición.
- **Historial clínico (`/historial`, médicos):** listado de altas con búsqueda por nombre o DNI (`?q=`) y detalle en `/historial/:id`: datos del paciente, ingreso, quién lo internó, quién lo derivó (con especialidad y motivo), alta, médico de alta y duración de la estadía. Se lee desde la vista `vista_historial_clinico` (migración 004).

## Ficha de internación

`GET /internaciones/:id` (todo el personal, con acciones según el rol; se llega con "Ver ficha" desde la cama ocupada en `/habitaciones` o desde `/historial/:id`) reúne todo lo clínico de una estadía:

- **Datos:** paciente con contacto de emergencia, ingreso (origen, motivo, cama, quién internó, derivación) y **antecedentes** estructurados (enfermedades previas, cirugías, alergias, medicación habitual y familiares), que se guardan por paciente (`POST /internaciones/:id/antecedentes`, alta o actualización).
- **Enfermería:** varias evaluaciones por internación con presión arterial, frecuencia cardíaca y respiratoria, temperatura, saturación (opcional), aspecto general, síntomas y plan de cuidados (`POST /internaciones/:id/enfermeria`). Los rangos se validan en el servidor y con CHECK en la base.
- **Carga rápida:** cada campo tiene botones con valores frecuentes (`utilidades/opciones.js`). En los signos vitales completan el valor exacto (por ejemplo 120/80 llena sistólica y diastólica) y al lado se muestra en qué rango cae (Normal, Alta, Fiebre...) como referencia para adultos; en los textos suman o quitan frases, y al elegir un medicamento frecuente se completan dosis, vía y frecuencia habituales. Todo se puede escribir a mano y lo que se guarda es siempre el dato exacto.
- **Médica:** evaluaciones periódicas con diagnóstico, plan de tratamiento y observaciones (`POST /internaciones/:id/evaluacion-medica`).
- **Estudios:** se solicitan (`POST /internaciones/:id/estudios`), se les carga el resultado (`POST /estudios/:id/resultado`) o se cancelan (`POST /estudios/:id/cancelar`).
- **Medicación:** se indica con dosis, vía y frecuencia (`POST /internaciones/:id/medicaciones`) y se suspende (`POST /medicaciones/:id/suspender`); para ajustar una dosis se suspende y se indica la nueva.

Solo una internación activa admite registros nuevos: al dar el alta la ficha pasa a solo lectura y el detalle del historial (`/historial/:id`) muestra las mismas secciones. Tablas en las migraciones 006 y 007.

## Admisión, cancelación, pacientes NN y traslado

- **Admisión (`/admisiones`):** se busca al paciente por DNI. Si existe se actualizan sus datos personales y de seguro ("Paciente existente"); si no, se crea su cuenta ("Paciente nuevo"). El mismo formulario registra la internación: motivo, origen (admisión directa, turno o derivación pendientes, que quedan vinculados) y una cama libre e higienizada; en habitaciones de 2 camas no se asigna si la otra está ocupada por un paciente de sexo diferente. Todo ocurre en una transacción (`POST /admisiones`) y rechaza al paciente que ya tiene una internación activa. Las reglas de cama están en `modelos/camas.js` y las comparte la edición de camas de `/habitaciones`.
- **Cancelación (`POST /internaciones/:id/cancelar`):** para errores de carga o si el paciente se arrepiente. Pide el motivo, guarda quién canceló y cuándo (migración 008), cierra la emergencia asociada y libera la cama: "libre e higienizada" si se marca "La cama no llegó a usarse", si no "higienizando". Funciona también sin cama. Si la internación ya tiene evaluaciones, estudios o medicación se bloquea y corresponde dar el alta. El motivo se ve en la ficha y en `/mi-historial`.
- **Identificar un paciente NN (`POST /internaciones/:id/identificar`):** desde la ficha. Con un DNI nuevo se completan los datos de la misma fila. Si el DNI ya pertenece a un paciente, la internación, la emergencia, la cama y los antecedentes pasan a ese paciente (que conserva sus datos y completa los vacíos) y se elimina el registro NN; se rechaza si ese paciente ya tiene una internación activa o el sexo no es compatible con la habitación.
- **Vincular un paciente NN con uno ya registrado (`POST /internaciones/:id/vincular`):** desde la ficha se lo elige de una lista, aunque no tenga DNI cargado. Aplica las mismas reglas que la fusión por DNI.
- **Traslado desde emergencias (`POST /internaciones/:id/trasladar`):** es el caso del paciente derivado por la guardia, que ya tiene la atención registrada: solo cambia su ubicación a una cama de sala libre e higienizada; la cama de emergencias pasa a "higienizando" y la emergencia se cierra.

## Portal del paciente y agenda de turnos

Un turno pasa por estos estados (migraciones 011 y 012):

1. **Solicitado:** el paciente lo pide con motivo, especialidad y la fecha que prefiere.
2. **Reservado:** admisión lo aprueba (puede cambiar la fecha) y elige al médico. No se aprueba si el paciente no tiene DNI cargado. También puede **rechazarlo**.
3. **Pendiente (confirmado):** el médico lo acepta viendo los datos del paciente, sus alergias y la última derivación. Si lo devuelve, vuelve a "solicitado" sin médico.
4. **Atendido** o **cancelado.**

Cada médico atiende su especialidad, más Clínica médica y "Otra" (cualquiera las puede tomar). Las especialidades son una sola lista (`ESPECIALIDADES` en `utilidades/etiquetas.js`) que usan el registro del personal y el pedido de turno. En el inicio, unos globitos rojos avisan lo pendiente: a admisión, los pedidos por aprobar y los pacientes sin DNI; al médico, los turnos para aceptar; al paciente, los pedidos en espera.

Al iniciar sesión, el paciente entra a `/mis-turnos`. Rutas (solo rol paciente):

- `GET /turno` y `POST /turno-nuevo`: pedir un turno con fecha y hora futuras, especialidad y motivo obligatorio. Se puede tener más de un pedido a la vez.
- `GET /mis-turnos`: turnos propios (activos primero), con estado, médico asignado y avisos: si falta el DNI, si hay pedidos esperando confirmación y la fecha de cada turno confirmado (con el recordatorio de llevar el DNI). `POST /mis-turnos/:id/cancelar` cancela un turno propio solicitado, reservado o confirmado.
- `GET /mi-perfil` y `POST /mi-perfil`: datos personales de solo lectura y edición de los datos de contacto (teléfono, dirección, contacto de emergencia y obra social). El email, el DNI, el sexo, la fecha de nacimiento y el tipo de sangre no se editan desde acá.
- `GET /mi-historial`: internaciones, altas (diagnóstico, indicaciones, receta, seguimiento y médico), derivaciones y turnos atendidos. Además muestra los estudios propios (tipo, estado, resultado solo si ya se realizó, quién lo solicitó y fechas) y, por internación, los médicos que te atendieron (los que hicieron evaluaciones médicas y el que dio el alta). Cada paciente ve solo sus datos.

Para el personal:

- `GET /turnos` (médico y admisión): agenda con filtro `?estado=solicitado|reservado|pendiente|atendido|cancelado|rechazado|todos`. Admisión ve por defecto los pedidos por aprobar; el médico, sus turnos confirmados (solo los suyos).
- `POST /turnos/:id/aceptar` y `POST /turnos/:id/rechazar` (admisión): aprueba un pedido reservándolo a un médico de la especialidad, o lo rechaza.
- `POST /turnos/:id/confirmar` y `POST /turnos/:id/devolver` (médico): acepta o devuelve un turno que le reservaron.
- `POST /turnos/:id/atender` (médico): marca como atendido un turno confirmado. `POST /turnos/:id/cancelar` (médico y admisión): cancela un turno reservado o confirmado; el médico, solo los suyos.

Los estados, la fecha, el médico y quién aprobó viven en la tabla `turnos` (migraciones 005, 011 y 012).

## Permisos por rol

El control está en el servidor (`middlewares/auth.js`, un middleware por ruta); las vistas solo ocultan lo que el rol no puede usar. Sin el rol correcto, los GET redirigen a `/inicio?error=acceso_denegado` y el resto de los métodos responden 403.

| Función | Médico | Enfermero | Admisión | Paciente |
|---|:-:|:-:|:-:|:-:|
| Ver habitaciones y camas | sí | sí | sí | no |
| Asignar paciente a una cama | sí | no | sí | no |
| Marcar libre una cama higienizada | sí | sí | sí | no |
| Crear/eliminar habitaciones, camas y alas | no | no | sí | no |
| Ver la ficha de internación | sí | sí | sí | no |
| Antecedentes y evaluación de enfermería | sí | sí | no | no |
| Evaluación médica, estudios y medicación | sí | no | no | no |
| Dar de alta, derivaciones e historial clínico | sí | no | no | no |
| Admitir (internar desde /admisiones) | no | no | sí | no |
| Cancelar, identificar NN y trasladar | sí | no | sí | no |
| Registrar una emergencia | no | no | sí | no |
| Lista de pacientes | sí | no | sí | no |
| Editar y eliminar pacientes, cargar el DNI | no | no | sí | no |
| Agenda: ver y cancelar turnos | sí | no | sí | no |
| Aprobar, rechazar y reservar pedidos de turno | no | no | sí | no |
| Aceptar, devolver y atender sus turnos | sí | no | no | no |
| Pedir turno, mi perfil, mi historial | no | no | no | sí |

## Endpoints

Entre paréntesis, quién puede usarlos (M = médico, E = enfermero, A = admisión, P = paciente).

- **Públicos:** `GET /inicio`, `POST /login/staff`, `POST /login/paciente`, `POST /registro-staff`, `POST /registro-paciente`, `GET /logout`, `POST /proceso-ingreso`.
- **Emergencia (A):** `GET /emergencia`, `POST /emergencia/asignar`.
- **Turnos y portal (P):** `GET /turno`, `POST /turno-nuevo`, `GET /mis-turnos`, `POST /mis-turnos/:id/cancelar`, `GET /mi-perfil`, `POST /mi-perfil`, `GET /mi-historial`.
- **Agenda:** `GET /turnos` (M, A), `POST /turnos/:id/aceptar` y `.../rechazar` (A), `.../confirmar`, `.../devolver` y `.../atender` (M), `.../cancelar` (M, A).
- **Pacientes y admisión:** `GET /pacientes` (M, A), `GET /pacientes/:id/editar`, `POST /pacientes/:id` y `POST /pacientes/:id/eliminar` (A), `GET /admisiones` y `POST /admisiones` (A).
- **Habitaciones:** `GET /habitaciones` (M, E, A), `POST /camas/:id/edit` (M, E con restricciones, A), `POST /camas/:id/alta` (M), `POST /habitaciones`, `POST /habitaciones/:id/delete`, `POST /camas`, `POST /camas/:id/delete`, `GET /alas`, `POST /alas`, `POST /alas/:id/edit` y `POST /alas/:id/delete` (A).
- **Ficha de internación:** `GET /internaciones/:id` (M, E, A), `POST /internaciones/:id/antecedentes` y `.../enfermeria` (M, E), `.../evaluacion-medica`, `.../estudios`, `.../medicaciones`, `POST /estudios/:id/resultado`, `POST /estudios/:id/cancelar` y `POST /medicaciones/:id/suspender` (M), `.../cancelar`, `.../identificar`, `.../vincular` y `.../trasladar` (M, A).
- **Derivaciones e historial (M):** `GET /derivacion`, `POST /derivacion-nuevo`, `GET /historial`, `GET /historial/:id`. El médico solo deriva a los pacientes que atiende (internados que trata o con un turno suyo reservado, confirmado o atendido hoy).
- **Pestañas de `/pacientes` para el médico:** `?ver=mios` (sus pacientes), `?ver=especialidad` (pidieron o tuvieron turno de su especialidad, fueron derivados a ella o los evaluó un médico de ella) y `?ver=todos`.
- **API (M):** `GET /api/pacientes-con-turno`, `GET /test-db`.

## Informe: problemas encontrados y cómo los resolví

- **`.gitignore` mal nombrado:** el archivo no se llamaba como correspondía, así que git subía `node_modules` y el `.env`. Lo renombré y saqué esos archivos del repositorio; las credenciales que habían quedado en el historial hay que rotarlas.
- **Sesiones que se perdían en Vercel:** las sesiones en memoria no se comparten entre instancias. Las pasé a una tabla de PostgreSQL con un store propio (`configuracion/sesionStore.js`).
- **Dos bases distintas entre local y Vercel:** los cambios de esquema se habían hecho a mano en una sola. Armé migraciones versionadas (`migraciones/*.sql`) con un runner que registra lo aplicado y hace un simulacro antes de tocar producción.
- **Rutas sin control de acceso:** cualquiera podía entrar a páginas del personal. Agregué un middleware por rol aplicado en cada ruta, y ahora hay tres roles de personal más el paciente.
- **XSS en la vista de camas:** se incrustaban datos del paciente sin escapar dentro de un script. Ahora los datos se escapan antes de incrustarlos (`jsonSeguro`) y en el navegador se escriben como texto.
- **Camas ocupadas sin paciente por las emergencias:** la emergencia dejaba la cama ocupada sin nadie asociado. Ahora crea un paciente NN con su internación, y un CHECK en la base impide una cama `ocupada` sin paciente.
- **Asignación de camas con condiciones de carrera:** dos personas podían tomar la misma cama a la vez. Uso transacciones con `FOR UPDATE` (y `SKIP LOCKED` al buscar una libre) más índices únicos.
- **Borrado de pacientes con historia clínica:** se perdían internaciones o fallaba con un error técnico. Ahora se bloquea con un mensaje claro y se ofrece cancelar la internación.
- **Texto con codificación rota:** había nombres y datos con caracteres ilegibles. Los corregí con una migración de limpieza.
- **No arrancaba con una base local:** la conexión exigía SSL siempre, como Neon, y un PostgreSQL instalado en la propia PC no lo tiene. Ahora depende de si la base es local o remota (`configuracion/ssl.js`).
- **Se podía borrar una cama ocupada:** la internación quedaba sin ubicación y sin aviso. Ahora no se elimina una cama ocupada, ni una habitación con pacientes o que figure en el historial (`modelos/habitaciones.js`).
- **`app.js` de 900 líneas:** estaba todo mezclado. Lo separé en rutas, controladores y modelos: el SQL está solo en `modelos/` y los permisos se ven de un vistazo en `rutas/`.
