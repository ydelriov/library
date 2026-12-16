---
status: draft
stepsCompleted: [1, 2]
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-library-2026-10-22/prd.md
  - _bmad-output/planning-artifacts/architecture/architecture-library-2026-12-15/ARCHITECTURE-SPINE.md
---

# App de biblioteca y lectura - Desglose en épicas

## Resumen

Este documento desglosa en épicas e historias los requisitos del PRD (v0.3) y de la arquitectura (spine final). No existe documento de UX todavía (`bmad-ux` no se ha ejecutado). El detalle de historias se concentra primero en el hito H1 – Mi biblioteca; los demás hitos quedan mapeados.

## Inventario de requisitos

### Requisitos funcionales

FR-1: El Lector crea cuenta e inicia sesión con Apple o Google en iPhone y Android; la sesión persiste; al cerrar sesión con cambios sin sincronizar, sincroniza primero o pide confirmación explícita antes de descartar. (H1)
FR-2: El Lector borra su cuenta desde Perfil con confirmación; se eliminan sus datos del servidor y del dispositivo, se revoca el token de Apple y sus Libros comunitarios aprobados quedan sin vínculo. (H4)
FR-3: En el onboarding el Lector acepta política de privacidad y autorización de tratamiento (Ley 1581); sin aceptación registrada (fecha y versión) no se crea la cuenta; Perfil enlaza la política y un canal de contacto. (H1)
FR-4: El Lector escanea ISBN-10/ISBN-13; ve portada, título y autor y elige Estado antes de guardar; si ya está en la Biblioteca abre su Ficha; sin resultado ofrece crearlo a mano con el ISBN llenado. (H1)
FR-5: El Lector busca por título, autor o ISBN; resultados combinados de fuentes externas y Libros comunitarios aprobados sin duplicados por ISBN; sin resultados, mensaje claro y opción de crear a mano. (H1)
FR-6: El Lector crea un Libro a mano (obligatorios título y autor; opcionales editorial, ISBN, páginas, portada); entra de inmediato a su Biblioteca y queda como Libro comunitario Pendiente, invisible para otros. (H1)
FR-7: El fundador modera Libros comunitarios Pendientes desde una cola (más antiguos primero) en el panel del backend; Aprobado aparece en búsquedas de todos, Rechazado queda solo en la Biblioteca del creador. (H1)
FR-8: Cualquier Lector reporta un Libro comunitario aprobado; el reporte entra a la cola de moderación; el Libro sigue visible hasta la decisión. (H1)
FR-9: Cada Libro de la Biblioteca tiene exactamente un Estado (Quiero, Tengo, Leyendo, Leído, Abandonado); la Biblioteca se filtra y cuenta por Estado; el Estado se cambia desde la Ficha o con un gesto; funciona sin conexión. (H1)
FR-10: El Lector marca un Libro como Prestado (a quién y desde cuándo) como nota privada; puede filtrar por Prestado. (H1)
FR-11: El Lector crea, renombra y borra Listas privadas y agrega o quita Libros; un Libro puede estar en varias; borrar una Lista no borra sus Libros. (H1)
FR-12: La Ficha del libro muestra datos, Estado, Listas, progreso, calificación, notas, citas y "Dónde comprarlo", y da acceso a todas las acciones sobre el Libro. (H1; las secciones de H2 se agregan en H2)
FR-13: El Lector elige su país en el onboarding y lo cambia en Perfil; el país define las Librerías; fuera de Colombia el bloque queda vacío con mensaje claro. (H1)
FR-14: El bloque "Dónde comprarlo" lista las Librerías del país (Colombia: Buscalibre y Bubok con afiliado; Librería Nacional, Panamericana y Lerner sin comisión); busca por ISBN o por título y autor; lleva parámetros de afiliado; la lista se cambia sin publicar versión; cada toque es un evento de analítica. (H1)
FR-15: El Lector inicia, pausa y termina una Sesión de lectura de un Libro Leyendo; al terminar pide página o porcentaje; sobrevive cierre de app y reinicio; una sola activa; funciona sin conexión. (H2)
FR-16: El progreso se actualiza con cada Sesión o a mano, en páginas o porcentaje; al 100% sugiere pasar a Leído y calificar. (H2)
FR-17: El Lector guarda, edita y borra notas y citas por Libro; la cita puede llevar página. (H2)
FR-18: El Lector califica (1–5) y reseña en privado un Libro Leído o Abandonado. (H2)
FR-19: El Lector define Meta anual y diaria, opcionales y editables; la pestaña Leyendo muestra su avance. (H2)
FR-20: El Lector ve tiempo leído, páginas, ritmo, Racha y Libros terminados por semana, mes y año; el resumen de la Sesión muestra la Racha actualizada. (H2)
FR-21: En iPhone, la Sesión activa se ve en pantalla bloqueada y Dynamic Island con Libro y tiempo, y permite pausar. (H3)
FR-22: Un widget de inicio muestra el Libro Leyendo más reciente y el avance de la Meta; tocarlo abre Leyendo. (H3)
FR-23: El Lector fotografía una página y crea una cita con el texto reconocido, editable antes de guardar. (H3)
FR-24: El Lector ve la bibliografía de un autor (marcando lo que ya tiene), lo sigue y agrega Libros a Quiero; Perfil lista los Autores seguidos. (H3)
FR-25: El Lector recibe notificación cuando un Autor seguido tiene un Libro nuevo; se retira si no hay fuente fiable (P-3). (H3)
FR-26: El Lector importa el CSV de Goodreads mapeando estantes a Estados con calificaciones y fechas; resumen de importados, duplicados y fallidos. (H4)
FR-27: El Lector importa un CSV genérico con título y autor (ISBN y Estado opcionales), con el mismo resumen. (H4)
FR-28: El Lector exporta su Biblioteca a CSV (Estado, Listas, calificación, reseña, fechas, progreso) con la hoja de compartir del sistema. (H4)

### Requisitos no funcionales

NFR-1: iPhone y Android desde el lanzamiento con un solo código; versiones mínimas las de Expo SDK 58.
NFR-2: Biblioteca, Listas y Sesiones funcionan sin conexión y sincronizan al reconectar; ningún cambio local se pierde por conflicto ni por cerrar sesión.
NFR-3: Escanear o buscar muestra resultado en menos de 2 s en el 90% de los casos con 4G.
NFR-4: Español como idioma principal; textos preparados para traducción.
NFR-5: Ningún dato de lectura, Lista, nota ni reseña es visible para otros Lectores; solo los Libros comunitarios aprobados se comparten.
NFR-6: Sin scraping que viole términos de tiendas o fuentes.
NFR-7: Dynamic Type / tamaño de letra del sistema, VoiceOver (y TalkBack) en UJ-1 a UJ-3, contraste WCAG AA.
NFR-8: Infraestructura por debajo de USD 25/mes hasta 1.000 Lectores activos (decisión actual: USD 0/mes en planes gratuitos).

### Requisitos adicionales (arquitectura)

**Plantilla inicial (impacta Épica 1, Historia 1):** la arquitectura no nombra un starter externo; el proyecto arranca con la plantilla por defecto de Expo (`npx create-expo-app`, SDK 58.1.x, Expo Router, TypeScript ~6.0.3), instalando dependencias con `npx expo install`, con development build (Expo Go no soportado) y perfiles EAS `development`, `preview` y `production`.

- Estructura de carpetas: `app/`, `src/features/*`, `src/ui`, `src/domain`, `src/data/{db,repositories,hooks,sync,supabase,analytics}`, `src/i18n`, `supabase/{migrations,functions,tests}`; regla de lint de límites de importación (una feature no importa de otra; capas app → features → data → domain).
- AD-1: la UI lee solo de SQLite mediante hooks de `src/data`; solo auth, consentimiento, Catálogo y borrado de cuenta tocan la red. Bajan a SQLite los `books`/`authors`/`book_authors` referenciados y las `stores` del país.
- AD-2: cola de escritura única serializada (`withExclusiveTransactionAsync`) + outbox (`seq`, `table`, `row_id`, `op`, `columns`); solo `src/data/sync` sube por lotes a la RPC idempotente `sync_push`; errores permanentes a `outbox_dead` con aviso en UI.
- AD-3: LWW por columna con `field_clock`; cursor de bajada `server_seq` asignado por trigger; no sobrescribir columnas con outbox pendiente; borrado lógico pegajoso con cascada a hijos; op `restore`; cerrar sesión vacía el outbox o pide confirmación.
- AD-4: ids en `src/domain/ids.ts` y `supabase/functions/_shared/ids.ts` (UUID v5 deterministas para books con ISBN, user_books, list_books, author_follows, goals; UUID v7 para el resto con `expo-crypto`; `profiles.id = auth.uid()`).
- AD-5: RLS por `user_id = auth.uid()`; escrituras de cliente solo por `sync_push`; reglas de lectura de `books`; `stores`, `authors`, `book_authors`, `app_config` solo lectura; `reports` solo insert; `apple_tokens` y `consents` sin acceso de cliente; `moderation_status` solo con clave secreta.
- AD-6: `books` lo escriben solo Edge Functions; ISBN-13 normalizado con índice único parcial (`src/domain/isbn.ts` + gemela con mismos tests); `catalog-lookup` (ISBN, texto, lote de 50) consulta `books`, Google Books y Open Library; `book-submit` crea `community`/`pending`; importados sin coincidencia `import`/`private`; Libro creado sin conexión se encola antes de sus referencias.
- AD-7: `user_books` una fila por (user, book); Estado en códigos `want`, `own`, `reading`, `read`, `abandoned` con etiquetas solo en i18n; Prestado, calificación, reseña, fechas y progreso en `user_books`; `lists` + `list_books`.
- AD-8 / AD-9 (H2): sesión activa como marcas de tiempo con `paused_ranges`, `local_date`, `tz`; estadísticas y Racha calculadas en `src/domain/stats.ts` (sesión ≥ 60 s cuenta).
- AD-10: Enlaces desde la tabla `stores` (`country`, `search_url_template` con `{isbn}`/`{query}`, `affiliate_params`, `sort_order`, `active`); evento `store_link_tapped` con `store_id` y `book_id`.
- AD-11: Supabase Auth con Apple (nativo iOS, OAuth web en Android) y Google (SDK nativo); `apple-token-exchange` guarda refresh token; `accept-consent` crea `consents` y `profiles`; un archivo SQLite por `uid`; sesión en `expo-secure-store`; `sync_push` responde `account_deleted`.
- AD-12: migraciones de Postgres solo en `supabase/migrations/` y aditivas; SQLite con migraciones numeradas (`PRAGMA user_version`) en el mismo commit; `schema_version` en `sync_push` y pantalla de actualización obligatoria según `app_config.min_supported_version`; EAS Update.
- AD-13: la app usa solo la clave publishable (`sb_publishable_…`), URL y clave pública de PostHog vía `EXPO_PUBLIC_*`; clave secret, Google Books y `.p8` de Apple solo como secretos de Edge Functions; validar JWT en código; nunca claves `anon`/`service_role`.
- AD-14: eventos declarados en `src/data/analytics/events.ts`, enviados por PostHog sin PII (solo ids y códigos); `sync_failed` y `outbox_dead_added` como salud del sync.
- Convenciones: `snake_case` en BD, `PascalCase`/`camelCase` en TS con conversión solo en `src/data`; SQL directo sin ORM; hooks refrescados por bus de cambios por tabla; `Result<T, AppError>` con códigos estables traducidos por i18n; i18n `es-CO`; etiquetas accesibles; pruebas unitarias obligatorias en `src/domain` y sync, y pruebas SQL de RLS y `sync_push` en `supabase/tests/`.
- Operación: proyectos Supabase `dev` y `prod` separados en plan gratuito, en una cuenta personal nueva (no la institucional); migraciones primero a `dev`; secretos con `supabase secrets set` y `.env.local` fuera de git; `pg_dump` semanal por GitHub Actions mientras `prod` sea gratuito; Apple Services ID y deep link de redirección configurados.
- Datos semilla: tabla `stores` con las 5 Librerías de Colombia; `app_config` con `min_supported_version`.

### Requisitos de diseño UX

No hay documento de UX. Las decisiones de navegación y sistema de diseño quedan para `bmad-ux` (incluida P-4, la pestaña Descubrir). Mientras tanto, las historias usan los recorridos UJ-1 a UJ-3 del PRD y la convención de accesibilidad de la arquitectura.

### Mapa de cobertura de FR

FR-1: Épica 1 - Iniciar sesión con Apple o Google (el cierre de sesión con cambios pendientes se completa en la Épica 2, cuando existe el outbox)
FR-2: Épica 10 - Borrar cuenta
FR-3: Épica 1 - Consentimiento de datos
FR-4: Épica 2 - Escanear ISBN
FR-5: Épica 2 - Buscar Libros
FR-6: Épica 2 - Crear Libro a mano
FR-7: Épica 5 - Moderar Libros comunitarios
FR-8: Épica 5 - Reportar un Libro comunitario
FR-9: Épica 2 - Estados
FR-10: Épica 3 - Prestado
FR-11: Épica 3 - Listas
FR-12: Épica 2 - Ficha del libro (base; cada épica posterior agrega su sección)
FR-13: Épica 1 - Elegir país en el onboarding; Épica 4 - cambiarlo desde Perfil
FR-14: Épica 4 - Enlaces de librería
FR-15: Épica 6 - Sesión de lectura
FR-16: Épica 6 - Progreso
FR-17: Épica 6 - Notas y citas
FR-18: Épica 6 - Calificar y reseñar
FR-19: Épica 7 - Metas
FR-20: Épica 7 - Estadísticas y Racha
FR-21: Épica 8 - Live Activity
FR-22: Épica 8 - Widget
FR-23: Épica 8 - Cita con la cámara
FR-24: Épica 9 - Seguir autores
FR-25: Épica 9 - Aviso de Libro nuevo
FR-26: Épica 10 - Importar Goodreads
FR-27: Épica 10 - Importar CSV genérico
FR-28: Épica 10 - Exportar

## Lista de épicas

### Épica 1: Entrar a la app y crear mi cuenta (H1)
El Lector instala la app en iPhone o Android, entra con Apple o Google, elige su país y acepta el tratamiento de datos; la sesión persiste.
**FR cubiertas:** FR-1, FR-3, FR-13

### Épica 2: Agregar libros y verlos en mi Biblioteca (H1)
El Lector escanea, busca o crea Libros, los guarda con un Estado, filtra su Biblioteca y abre la Ficha del libro, con o sin conexión.
**FR cubiertas:** FR-4, FR-5, FR-6, FR-9, FR-12

### Épica 3: Organizar mi Biblioteca con Listas y Prestados (H1)
El Lector agrupa Libros en Listas propias y marca los que prestó.
**FR cubiertas:** FR-10, FR-11

### Épica 4: Dónde comprarlo (H1)
El Lector abre en un toque la búsqueda del Libro en las Librerías de su país, con enlaces de afiliado medidos.
**FR cubiertas:** FR-13 (cambio en Perfil), FR-14

### Épica 5: Catálogo comunitario confiable (H1)
El fundador aprueba o rechaza Libros creados a mano y los Lectores reportan Libros problemáticos.
**FR cubiertas:** FR-7, FR-8

### Épica 6: Registrar mi lectura (H2)
El Lector cronometra Sesiones de lectura, actualiza su progreso, guarda notas y citas, y califica y reseña.
**FR cubiertas:** FR-15, FR-16, FR-17, FR-18

### Épica 7: Metas, estadísticas y Racha (H2)
El Lector define Metas y ve su Racha y estadísticas.
**FR cubiertas:** FR-19, FR-20

### Épica 8: Extras del teléfono (H3)
Live Activity (iPhone), widget y captura de citas con la cámara.
**FR cubiertas:** FR-21, FR-22, FR-23

### Épica 9: Seguir autores (H3)
El Lector sigue autores, ve su bibliografía y recibe avisos de Libros nuevos.
**FR cubiertas:** FR-24, FR-25

### Épica 10: Mis datos y lanzamiento (H4)
El Lector borra su cuenta, importa desde Goodreads o CSV y exporta su Biblioteca.
**FR cubiertas:** FR-2, FR-26, FR-27, FR-28

## Épica 1: Entrar a la app y crear mi cuenta

El Lector instala la app en iPhone o Android, entra con Apple o Google, elige su país y acepta el tratamiento de datos; la sesión persiste. Al cerrar la épica, el fundador tiene la app corriendo en sus dos teléfonos con una cuenta real en el proyecto Supabase `dev`.

### Historia 1.1: Crear el proyecto base de la app

Como fundador,
quiero el proyecto Expo creado con la estructura y las herramientas que fija la arquitectura,
para que cada historia siguiente se construya sobre la misma base en iPhone y Android.

**Criterios de aceptación:**

**Given** el repositorio `ydelriov/library`
**When** se crea el proyecto con `npx create-expo-app` (Expo SDK 58.1.x, Expo Router, TypeScript ~6.0.3) en la raíz
**Then** existen `app/`, `src/features/`, `src/ui/`, `src/domain/`, `src/data/{db,repositories,hooks,sync,supabase,analytics}/`, `src/i18n/` y `supabase/`
**And** las dependencias se instalan con `npx expo install` y coinciden con la tabla Stack de la arquitectura

**Given** el proyecto creado
**When** se ejecuta el lint
**Then** una regla de límites de importación falla si una feature importa de otra feature, o si `src/domain` importa React, Expo o Supabase

**Given** el proyecto creado
**When** se ejecutan las pruebas unitarias
**Then** el runner de pruebas corre al menos una prueba de ejemplo en `src/domain`

**Given** el proyecto creado
**When** se abre la app en un development build (no Expo Go) en simulador de iOS y emulador de Android
**Then** se ve una pantalla de bienvenida con su texto en español servido por i18n (`es-CO`)
**And** el texto respeta el tamaño de letra del sistema y tiene etiqueta accesible

**Given** el archivo `eas.json`
**When** se revisa
**Then** existen los perfiles `development`, `preview` y `production`
**And** `.env.local` está en `.gitignore` y un `.env.example` lista solo variables `EXPO_PUBLIC_*` sin valores

### Historia 1.2: Iniciar sesión con Google

Como Lector,
quiero entrar con mi cuenta de Google en iPhone o Android,
para crear mi cuenta sin inventar otra contraseña.

**Criterios de aceptación:**

**Given** un proyecto Supabase `dev` en la cuenta personal del fundador, con el proveedor Google activo
**When** la app arranca
**Then** el cliente de Supabase usa solo la URL del proyecto y la clave publishable (`sb_publishable_…`) desde `EXPO_PUBLIC_*`
**And** no aparece ninguna clave `anon`, `service_role` ni secret en el repositorio

**Given** un Lector sin sesión en la pantalla de entrada
**When** toca "Continuar con Google" y completa el inicio nativo (`@react-native-google-signin/google-signin`)
**Then** la app obtiene una sesión de Supabase Auth y avanza al onboarding
**And** la sesión se guarda en `expo-secure-store`, no en SQLite

**Given** un Lector con sesión iniciada
**When** cierra la app por completo y la vuelve a abrir
**Then** entra directo sin volver a iniciar sesión (FR-1)

**Given** un Lector que entra por segunda vez con la misma cuenta de Google
**When** completa el inicio
**Then** recupera el mismo usuario de Supabase (mismo `uid`)

**Given** el Lector cancela el inicio de Google o no hay conexión
**When** vuelve a la app
**Then** ve un mensaje en español con código de error estable y puede reintentar

**Given** un Lector con sesión iniciada
**When** toca "Cerrar sesión"
**Then** la sesión se borra de `expo-secure-store` y vuelve a la pantalla de entrada

### Historia 1.3: Iniciar sesión con Apple

Como Lector,
quiero entrar con mi cuenta de Apple,
para usar la opción que App Store exige junto a Google.

**Criterios de aceptación:**

**Given** un iPhone en la pantalla de entrada
**When** el Lector toca "Continuar con Apple" y completa `expo-apple-authentication`
**Then** la app obtiene una sesión de Supabase Auth con el `identityToken`
**And** envía el `authorizationCode` a la Edge Function `apple-token-exchange`, que guarda el refresh token en `apple_tokens`

**Given** la tabla `apple_tokens`
**When** un cliente intenta leerla o escribirla con la clave publishable
**Then** RLS lo impide (prueba SQL en `supabase/tests/`)

**Given** la Edge Function `apple-token-exchange`
**When** recibe una llamada sin JWT válido
**Then** responde 401 y no guarda nada
**And** la clave `.p8` de Apple vive solo como secreto de Edge Functions

**Given** un teléfono Android en la pantalla de entrada
**When** el Lector toca "Continuar con Apple"
**Then** se abre el flujo OAuth web de Apple y al volver por deep link la app tiene sesión de Supabase

**Given** el Lector cancela el inicio de Apple
**When** vuelve a la app
**Then** sigue en la pantalla de entrada con un mensaje claro, sin errores sin traducir

### Historia 1.4: Onboarding con país y consentimiento de datos

Como Lector nuevo,
quiero elegir mi país y aceptar la política de tratamiento de datos al empezar,
para que la app sepa qué Librerías mostrarme y cumpla la Ley 1581.

**Criterios de aceptación:**

**Given** un Lector con sesión pero sin consentimiento registrado
**When** abre la app
**Then** entra al onboarding y no puede llegar a ninguna otra pantalla hasta terminarlo (FR-3)

**Given** el onboarding
**When** el Lector elige su país (Colombia preseleccionada) y acepta la política, con enlace para leerla completa
**Then** la app llama a la Edge Function `accept-consent` con el país y la versión de la política
**And** la función crea en la misma transacción `consents` (fecha y versión) y `profiles` (`id = auth.uid()`, `country`)

**Given** `consents` y `profiles` creadas por migración en `supabase/migrations/`
**When** un cliente intenta escribir en ellas directamente
**Then** RLS lo impide; `consents` no es legible por clientes y `profiles` solo es legible por su dueño (pruebas SQL)

**Given** el Lector sin conexión en el paso de aceptar
**When** toca "Aceptar"
**Then** ve un aviso de que necesita conexión y el consentimiento no se da por registrado

**Given** un Lector que ya aceptó
**When** vuelve a abrir la app o inicia sesión en otro teléfono
**Then** no ve el onboarding otra vez

**Given** el Lector que terminó el onboarding
**When** abre Perfil
**Then** ve su país, el enlace a la política de privacidad, un canal de contacto para consultas y reclamos, y "Cerrar sesión"

### Historia 1.5: Base local por Lector

Como Lector,
quiero que mis datos vivan en mi teléfono separados de los de otra cuenta,
para usar la app sin conexión y no mezclar Bibliotecas si cambio de cuenta.

**Criterios de aceptación:**

**Given** un Lector que termina el onboarding
**When** la app abre la base local
**Then** usa un archivo SQLite nombrado por su `uid` (AD-11)
**And** aplica las migraciones numeradas de `src/data/db/migrations/` según `PRAGMA user_version`

**Given** la base local
**When** se inicializa por primera vez
**Then** guarda el `profile` del Lector (país incluido) y Perfil lo lee desde SQLite mediante un hook de `src/data/hooks` (AD-1)

**Given** la capa `src/data`
**When** una operación falla
**Then** devuelve `Result<T, AppError>` con un `code` estable y no lanza excepciones a las features

**Given** un Lector A que cierra sesión y entra un Lector B en el mismo teléfono
**When** B abre Perfil
**Then** ve solo sus datos; el archivo de A no se abre

**Given** las funciones de conversión `snake_case` ↔ `camelCase` de `src/data`
**When** se ejecutan las pruebas unitarias
**Then** pasan para el perfil

## Épica 2: Agregar libros y verlos en mi Biblioteca

El Lector escanea, busca o crea Libros, los guarda con un Estado, filtra su Biblioteca y abre la Ficha del libro, con o sin conexión. Aquí nacen el Catálogo (Edge Functions), la cola de escritura con outbox y el motor de sincronización (AD-1 a AD-7).

### Historia 2.1: Consultar un Libro por ISBN en el Catálogo

Como Lector,
quiero escribir un ISBN y ver la portada, el título y el autor del Libro,
para confirmar que es el que tengo en la mano.

**Criterios de aceptación:**

**Given** las tablas `books`, `authors` y `book_authors` creadas por migración, con índice único parcial en `books.isbn13`
**When** un cliente intenta escribir en ellas con la clave publishable
**Then** RLS lo impide; solo puede leer `books` aprobados, los propios o los referenciados por sus `user_books` (pruebas SQL)

**Given** `src/domain/isbn.ts` y su gemela `supabase/functions/_shared/isbn.ts`
**When** se ejecutan las pruebas
**Then** ambas pasan los mismos casos: ISBN-10 → ISBN-13, guiones y espacios eliminados, dígito de control inválido rechazado

**Given** `src/domain/ids.ts` y su gemela `supabase/functions/_shared/ids.ts`
**When** se calcula el id de un Libro con ISBN
**Then** ambas devuelven el mismo UUID v5 de `isbn13` con el namespace fijo del proyecto (AD-4)

**Given** un ISBN que ya está en `books`
**When** la app llama a `catalog-lookup` por ISBN
**Then** la función lo devuelve sin consultar fuentes externas

**Given** un ISBN que no está en `books`
**When** la app llama a `catalog-lookup`
**Then** la función consulta Google Books y Open Library, guarda el resultado con `source = 'external'` y `moderation_status = 'approved'`, y lo devuelve
**And** la clave de Google Books vive solo como secreto de Edge Functions y la función valida el JWT del Lector

**Given** ninguna fuente encuentra el ISBN
**When** la función responde
**Then** devuelve un resultado vacío con código estable (`catalog_not_found`), no un error genérico

**Given** el Lector en la pantalla "Agregar" con conexión
**When** escribe un ISBN válido
**Then** ve portada, título y autor
**And** el módulo `src/data/analytics/events.ts` (PostHog, sin PII) registra `catalog_lookup_completed` con `source` (`cache`, `google`, `openlibrary`, `none`) y `duration_ms`, para medir NFR-3 y SM-5

### Historia 2.2: Guardar un Libro en mi Biblioteca con un Estado

Como Lector,
quiero guardar el Libro que encontré eligiendo su Estado,
para empezar a armar mi Biblioteca aunque no tenga señal.

**Criterios de aceptación:**

**Given** el resultado de la Historia 2.1
**When** el Lector elige un Estado (Quiero, Tengo, Leyendo, Leído, Abandonado) y toca "Guardar"
**Then** se crea en SQLite una fila de `user_books` con id UUID v5 de `user_id` + `book_id` y Estado en código (`want`, `own`, `reading`, `read`, `abandoned`)
**And** el Libro y sus autores quedan guardados en SQLite para leerlos sin conexión

**Given** la cola de escritura de `src/data/db`
**When** se guarda o cambia una fila
**Then** en una sola transacción (`withExclusiveTransactionAsync`) se escribe la fila, se actualiza su `field_clock` y se agrega una entrada al outbox (`seq`, `table`, `row_id`, `op`, `columns` congeladas)

**Given** la pestaña Biblioteca
**When** se guarda un Libro
**Then** aparece de inmediato en la lista, leída desde SQLite por un hook que se refresca con el bus de cambios por tabla

**Given** el teléfono en modo avión
**When** el Lector cambia el Estado de un Libro ya guardado
**Then** el cambio se ve al instante y queda en el outbox (NFR-2)

**Given** las etiquetas de Estado
**When** se muestran
**Then** vienen de i18n; en código y base solo existen los cinco códigos

### Historia 2.3: Subir mis cambios al servidor

Como Lector,
quiero que lo que guardo en el teléfono quede respaldado en el servidor,
para no perderlo si cambio de teléfono.

**Criterios de aceptación:**

**Given** la tabla `user_books` en Postgres con las columnas comunes (`id`, `user_id`, `created_at`, `client_updated_at`, `field_clock`, `server_seq`, `deleted_at`) y un trigger que asigna `server_seq`
**When** se revisa la migración
**Then** la tabla SQLite equivalente cambió en el mismo commit (AD-12)

**Given** entradas en el outbox y conexión
**When** corre el motor de `src/data/sync`
**Then** sube las entradas en orden de `seq`, por lotes, a la RPC `sync_push` con `schema_version`
**And** `sync_push` fija `user_id = auth.uid()` y aplica cada columna solo si su reloj es más nuevo que el guardado (LWW por columna)

**Given** el mismo lote enviado dos veces
**When** `sync_push` lo procesa
**Then** el resultado es idéntico al de enviarlo una vez (prueba SQL de idempotencia)

**Given** una entrada que el servidor rechaza con error permanente
**When** el motor recibe la respuesta
**Then** la mueve a `outbox_dead`, la UI muestra un aviso, se registra `outbox_dead_added` y el resto de la cola sigue

**Given** una app cuyo `schema_version` está por debajo de `app_config.min_supported_version`
**When** llama a `sync_push`
**Then** recibe un código estable y la app muestra la pantalla de actualización obligatoria

**Given** `sync_push` recibe un usuario que ya no existe
**When** responde `account_deleted`
**Then** la app borra la base local y vuelve a la pantalla de entrada

**Given** un fallo de red o de servidor
**When** el sync falla
**Then** reintenta con espera creciente y registra `sync_failed` en PostHog, sin datos personales

### Historia 2.4: Ver mi Biblioteca en otro teléfono

Como Lector,
quiero que mi Biblioteca aparezca al entrar en otro teléfono,
para tener los mismos datos en todas partes.

**Criterios de aceptación:**

**Given** un Lector con Libros en el servidor que entra en un teléfono nuevo
**When** termina el inicio de sesión
**Then** el motor baja, por tabla, las filas con `server_seq` mayor que el último cursor guardado y su Biblioteca aparece completa
**And** también bajan los `books`, `authors` y `book_authors` referenciados por sus `user_books`

**Given** una columna con una entrada pendiente en el outbox local
**When** llega una versión más nueva de esa fila desde el servidor
**Then** esa columna local no se sobrescribe; las demás columnas sí se actualizan

**Given** dos teléfonos que cambian columnas distintas del mismo Libro sin conexión
**When** ambos sincronizan
**Then** ambos cambios se conservan (pruebas unitarias del motor de sync)

**Given** la app vuelve al primer plano o recupera conexión
**When** el motor corre
**Then** sube y baja sin acción del Lector, y la UI se refresca por el bus de cambios

### Historia 2.5: Cerrar sesión sin perder cambios

Como Lector,
quiero que la app no borre cambios que aún no se subieron cuando cierro sesión,
para no perder nada por accidente (FR-1, NFR-2).

**Criterios de aceptación:**

**Given** un Lector con entradas en el outbox y conexión
**When** toca "Cerrar sesión"
**Then** la app sincroniza primero y luego cierra la sesión y borra la base local

**Given** un Lector con entradas en el outbox y sin conexión
**When** toca "Cerrar sesión"
**Then** la app avisa cuántos cambios se perderían y pide confirmación explícita antes de borrar
**And** si cancela, no se pierde nada

**Given** un Lector sin entradas pendientes
**When** cierra sesión
**Then** la sesión se borra de `expo-secure-store` y el archivo SQLite de su `uid` se elimina

### Historia 2.6: Filtrar mi Biblioteca y cambiar Estados

Como Lector,
quiero filtrar mi Biblioteca por Estado y cambiar el Estado con un gesto,
para encontrar rápido lo que quiero leer o comprar (FR-9).

**Criterios de aceptación:**

**Given** la pestaña Biblioteca
**When** el Lector la abre
**Then** ve el conteo de Libros por Estado y puede filtrar por cada uno o ver todos

**Given** un Libro en la lista
**When** el Lector hace el gesto de cambiar Estado y elige uno nuevo
**Then** el Estado cambia al instante, pasa por la cola de escritura y el conteo se actualiza

**Given** el teléfono sin conexión
**When** el Lector filtra o cambia Estados
**Then** todo funciona igual

**Given** VoiceOver o TalkBack activos
**When** el Lector recorre la Biblioteca
**Then** cada Libro anuncia título, autor y Estado, y el cambio de Estado está disponible como acción accesible (NFR-7)

### Historia 2.7: Ficha del libro

Como Lector,
quiero abrir la Ficha de un Libro de mi Biblioteca,
para ver sus datos y gestionarlo en un solo lugar (FR-12).

**Criterios de aceptación:**

**Given** un Libro de la Biblioteca
**When** el Lector lo toca
**Then** se abre la Ficha, compuesta en `app/`, con portada, título, autores, editorial, páginas, ISBN y Estado

**Given** la Ficha
**When** el Lector cambia el Estado
**Then** el cambio se guarda igual que en la Historia 2.6

**Given** la Ficha
**When** el Lector toca "Quitar de mi Biblioteca" y confirma
**Then** se pone `deleted_at` en el `user_book` y sus hijos en la misma transacción, y desaparece de la lista

**Given** un Libro quitado de la Biblioteca
**When** el Lector lo vuelve a agregar
**Then** se usa la op `restore` sobre la misma fila (mismo id), nunca un insert nuevo

**Given** la Ficha
**When** se revisa su estructura
**Then** tiene espacios para las secciones que agregan épicas posteriores (Listas, Dónde comprarlo, progreso, notas) sin que una feature importe de otra

### Historia 2.8: Crear un Libro a mano

Como Lector,
quiero crear un Libro que no aparece en el Catálogo,
para tenerlo en mi Biblioteca de inmediato (FR-6).

**Criterios de aceptación:**

**Given** el formulario "Crear Libro"
**When** el Lector lo llena
**Then** título y autor son obligatorios; editorial, ISBN, páginas y foto de portada son opcionales; un ISBN inválido se rechaza con mensaje claro

**Given** un Libro creado a mano con o sin conexión
**When** el Lector toca "Guardar" con un Estado
**Then** el Libro se guarda en SQLite con su id final (UUID v5 del ISBN si lo tiene; UUID v7 si no) y entra de inmediato a su Biblioteca
**And** la llamada a `book-submit` se encola en el outbox antes que el `user_book` que lo referencia

**Given** la Edge Function `book-submit`
**When** recibe el Libro
**Then** lo guarda con `source = 'community'`, `moderation_status = 'pending'` y `created_by = auth.uid()`
**And** si ya existe un Libro con ese ISBN, devuelve el existente sin modificarlo y el `user_book` apunta a él

**Given** un Libro comunitario Pendiente
**When** otro Lector busca o consulta su ISBN
**Then** no lo ve (prueba SQL de RLS; NFR-5)

**Given** una foto de portada
**When** se sube con conexión
**Then** se comprime (lado mayor ≤ 1024 px, JPEG) y se guarda en el bucket `covers` de Supabase Storage con la misma regla de lectura que su fila de `books`

### Historia 2.9: Escanear el ISBN con la cámara

Como Lector en una librería,
quiero escanear el código de barras de un Libro,
para guardarlo en menos de 10 segundos (FR-4, UJ-1).

**Criterios de aceptación:**

**Given** el botón "+" en la app
**When** el Lector lo toca
**Then** se abre el Escáner (`expo-camera`, EAN-13), pidiendo permiso de cámara la primera vez con un texto en español

**Given** el Escáner apuntando a un código de barras de libro
**When** lee un ISBN-13 (o un ISBN-10 impreso convertido)
**Then** consulta `catalog-lookup` y muestra portada, título y autor con los botones de Estado

**Given** un ISBN que ya está en la Biblioteca del Lector
**When** se escanea
**Then** la app lo indica y abre su Ficha en vez de duplicarlo

**Given** un ISBN sin resultado en el Catálogo
**When** termina la consulta
**Then** la app ofrece crear el Libro a mano con el ISBN ya llenado (Historia 2.8)
**And** se registra el evento de escaneo no resuelto (SM-5)

**Given** permiso de cámara denegado
**When** el Lector toca "+"
**Then** ve cómo activarlo en Ajustes y la opción de escribir el ISBN a mano

**Given** sin conexión
**When** el Lector escanea
**Then** ve un aviso claro y la opción de crear el Libro a mano

### Historia 2.10: Buscar Libros por título o autor

Como Lector,
quiero buscar por título, autor o ISBN,
para agregar Libros que no tengo a la mano (FR-5).

**Criterios de aceptación:**

**Given** la pantalla "Agregar"
**When** el Lector escribe un texto y busca
**Then** `catalog-lookup` en modo texto devuelve resultados de fuentes externas y de Libros comunitarios aprobados, sin duplicados por ISBN

**Given** los resultados
**When** el Lector toca uno
**Then** ve el detalle y puede guardarlo con un Estado como en la Historia 2.2; si ya está en su Biblioteca, se indica

**Given** una búsqueda sin resultados
**When** termina
**Then** ve un mensaje claro y la opción de crear el Libro a mano con el texto prellenado en el título

**Given** el Lector escribe rápido
**When** cambia el texto varias veces
**Then** la app espera a que deje de escribir antes de consultar y descarta respuestas viejas

## Épica 3: Organizar mi Biblioteca con Listas y Prestados

El Lector agrupa Libros en Listas propias y marca los que prestó. Completa UJ-3. Todo pasa por la cola de escritura y el sync de la Épica 2; nada es visible para otros Lectores (NFR-5).

### Historia 3.1: Marcar un Libro como Prestado

Como Lector,
quiero anotar a quién le presté un Libro y desde cuándo,
para acordarme de pedirlo de vuelta (FR-10).

**Criterios de aceptación:**

**Given** las columnas `loaned_to` y `loaned_since` agregadas a `user_books` en Postgres y SQLite en el mismo commit (migración aditiva)
**When** se revisan las migraciones
**Then** `sync_push` y la bajada las incluyen con su reloj por columna

**Given** un Libro en Estado Tengo, Leyendo o Leído
**When** el Lector toca "Marcar como prestado" en la Ficha, escribe un nombre y elige la fecha (hoy por defecto)
**Then** la marca se guarda por la cola de escritura y la Ficha la muestra

**Given** un Libro en Estado Quiero o Abandonado
**When** el Lector abre la Ficha
**Then** la opción de Prestado no está disponible

**Given** un Libro Prestado
**When** el Lector cambia su Estado a Quiero o Abandonado
**Then** la marca se quita y la app muestra un aviso con "Deshacer"

**Given** un Libro Prestado
**When** el Lector toca "Me lo devolvieron"
**Then** la marca se borra

**Given** la Biblioteca
**When** el Lector elige el filtro "Prestados"
**Then** ve solo esos Libros, con a quién y desde cuándo

**Given** cualquier evento de analítica o reporte de error
**When** involucra un Libro Prestado
**Then** nunca incluye el nombre de la persona (AD-14)

### Historia 3.2: Crear, renombrar y borrar Listas

Como Lector,
quiero crear Listas con el nombre que yo quiera,
para agrupar Libros por motivo, como "Para regalar" (FR-11).

**Criterios de aceptación:**

**Given** la tabla `lists` (columnas comunes + `name`) en Postgres y SQLite, con RLS por `user_id`
**When** otro Lector intenta leerla
**Then** RLS lo impide (prueba SQL)

**Given** la sección Listas de la Biblioteca
**When** el Lector toca "Nueva lista" y escribe un nombre
**Then** se crea una Lista con id UUID v7 y aparece de inmediato, con o sin conexión

**Given** un nombre vacío o igual al de otra Lista suya
**When** intenta guardar
**Then** ve un mensaje claro y no se crea

**Given** una Lista existente
**When** el Lector la renombra
**Then** el nuevo nombre se ve en todas partes

**Given** una Lista con Libros
**When** el Lector la borra y confirma
**Then** se pone `deleted_at` en la Lista, sus Libros siguen en la Biblioteca con su mismo Estado

### Historia 3.3: Agregar y quitar Libros de Listas

Como Lector,
quiero poner un Libro en una o varias Listas desde su Ficha,
para organizarlo sin cambiar su Estado (FR-11, UJ-3).

**Criterios de aceptación:**

**Given** la tabla `list_books` (`list_id`, `user_book_id`, columnas comunes) en Postgres y SQLite
**When** se agrega un Libro a una Lista
**Then** la fila usa id UUID v5 de `list_id` + `user_book_id`

**Given** la Ficha de un Libro
**When** el Lector toca "Agregar a lista"
**Then** ve sus Listas con una marca en las que ya contienen el Libro, y puede marcar varias o crear una nueva ahí mismo

**Given** un Libro en una Lista
**When** el Lector lo desmarca
**Then** sale de la Lista y su Estado no cambia

**Given** un Libro que se quitó de una Lista
**When** el Lector lo vuelve a agregar
**Then** se usa `restore` sobre la misma fila

**Given** un Libro quitado de la Biblioteca (Historia 2.7)
**When** se borra
**Then** sus `list_books` se borran en la misma transacción y ya no aparece en ninguna Lista

**Given** la Ficha
**When** el Lector la abre
**Then** ve en qué Listas está el Libro

### Historia 3.4: Ver una Lista

Como Lector,
quiero abrir una Lista y ver solo sus Libros con su Estado,
para usarla, por ejemplo, al buscar un regalo (UJ-3).

**Criterios de aceptación:**

**Given** la sección Listas
**When** el Lector la abre
**Then** ve sus Listas con el número de Libros de cada una

**Given** una Lista
**When** el Lector la toca
**Then** ve solo sus Libros, cada uno con su Estado visible, leídos desde SQLite

**Given** un Libro dentro de la Lista
**When** el Lector lo toca
**Then** se abre su Ficha

**Given** una Lista vacía
**When** se abre
**Then** muestra un mensaje que explica cómo agregar Libros desde la Ficha

**Given** VoiceOver o TalkBack activos
**When** el Lector recorre las Listas
**Then** cada una anuncia su nombre y número de Libros (NFR-7)

## Épica 4: Dónde comprarlo

El Lector abre en un toque la búsqueda del Libro en las Librerías de su país, con enlaces de afiliado medidos (AD-10). Completa UJ-1 y habilita la métrica principal SM-1. Antes de activar los parámetros de afiliado de Buscalibre conviene haber resuelto P-1 (si sus términos permiten enlaces desde una app).

### Historia 4.1: Ver "Dónde comprarlo" en la Ficha

Como Lector,
quiero ver en la Ficha las Librerías de mi país donde buscar el Libro,
para decidir dónde comprarlo sin abrir cinco webs (FR-14).

**Criterios de aceptación:**

**Given** la tabla `stores` (`id`, `country`, `name`, `search_url_template`, `affiliate_params`, `sort_order`, `active`) creada por migración, de solo lectura para clientes
**When** un cliente intenta escribirla
**Then** RLS lo impide (prueba SQL)

**Given** una migración de datos semilla
**When** se aplica
**Then** `stores` tiene para Colombia: Buscalibre, Bubok, Librería Nacional, Panamericana y Lerner, cada una con plantilla de búsqueda que usa `{isbn}` o `{query}`, verificada a mano abriendo la URL resultante
**And** `affiliate_params` queda vacío hasta que el fundador tenga sus códigos de afiliado

**Given** un Lector de Colombia
**When** el motor de sync baja datos
**Then** baja la tabla `stores` completa de su país a SQLite (AD-1)

**Given** la Ficha de cualquier Libro de un Lector de Colombia
**When** la abre, con o sin conexión
**Then** ve el bloque "Dónde comprarlo" con las Librerías activas en orden de `sort_order`
**And** no hay precios, disponibilidad, banners ni notificaciones para empujar compras (SM-C1)

**Given** un Lector de un país sin Librerías
**When** abre la Ficha
**Then** el bloque muestra un mensaje claro de que aún no hay Librerías para su país

### Historia 4.2: Abrir el Enlace de librería

Como Lector,
quiero tocar una Librería y llegar a la búsqueda de ese Libro en su web,
para comprarlo ahí (FR-14, UJ-1).

**Criterios de aceptación:**

**Given** un Libro con ISBN
**When** el Lector toca una Librería cuya plantilla usa `{isbn}`
**Then** se abre el navegador del sistema con la URL de búsqueda con el ISBN-13

**Given** un Libro sin ISBN o una plantilla que usa `{query}`
**When** el Lector toca la Librería
**Then** la búsqueda usa título y autor, codificados para URL

**Given** una Librería con `affiliate_params`
**When** se construye el Enlace
**Then** los parámetros de afiliado se agregan a la URL; sin parámetros, el Enlace funciona igual

**Given** la construcción de Enlaces
**When** se ejecutan las pruebas unitarias
**Then** una función pura cubre ISBN, sin ISBN, caracteres especiales (tildes, ñ, comillas) y con y sin afiliado

**Given** cualquier toque en una Librería
**When** se abre el Enlace
**Then** se registra `store_link_tapped` con `store_id` y `book_id`, sin título ni datos personales (AD-14, SM-1)
**And** si no hay conexión, el evento queda en cola y se envía después

**Given** VoiceOver o TalkBack activos
**When** el Lector llega a una Librería
**Then** se anuncia como "Buscar en <Librería>, abre el navegador" (NFR-7)

### Historia 4.3: Cambiar las Librerías sin publicar la app

Como fundador,
quiero activar, desactivar, reordenar o agregar Librerías y códigos de afiliado desde el panel de Supabase,
para ajustar la lista sin pasar por App Store ni Google Play (FR-14).

**Criterios de aceptación:**

**Given** la tabla `stores` con columnas de sincronización (`server_seq` asignado por trigger y `deleted_at`)
**When** el fundador cambia una fila en el panel de Supabase
**Then** la siguiente bajada del sync lleva el cambio a los teléfonos

**Given** una Librería con `active = false`
**When** el Lector abre la Ficha
**Then** ya no aparece

**Given** el fundador agrega su código de afiliado de Buscalibre en `affiliate_params`
**When** el Lector toca Buscalibre después de sincronizar
**Then** el Enlace lleva el parámetro

**Given** la documentación del proyecto
**When** el fundador la consulta
**Then** hay una guía breve en `docs/` para editar `stores` sin romper las plantillas

### Historia 4.4: Cambiar mi país desde Perfil

Como Lector,
quiero cambiar mi país en Perfil,
para ver las Librerías correctas si me mudo (FR-13).

**Criterios de aceptación:**

**Given** `profiles` con las columnas comunes de sincronización
**When** el Lector cambia su país en Perfil
**Then** el cambio pasa por la cola de escritura y el outbox, con o sin conexión (AD-2)

**Given** el nuevo país guardado
**When** el sync baja datos
**Then** baja las `stores` del nuevo país y el bloque "Dónde comprarlo" se actualiza

**Given** un país sin Librerías
**When** el Lector lo elige
**Then** Perfil le avisa que el bloque quedará vacío hasta que haya Librerías ahí

**Given** el selector de países
**When** se muestra
**Then** los nombres vienen de i18n y Colombia aparece primero

## Épica 5: Catálogo comunitario confiable

El fundador aprueba o rechaza Libros creados a mano y los Lectores reportan Libros problemáticos (FR-7, FR-8; guía 1.2 de App Store). La moderación se hace en el panel de Supabase, sin pantalla interna (Deferred de la arquitectura). Cierra el hito H1.

### Historia 5.1: Aprobar o rechazar Libros comunitarios

Como fundador,
quiero revisar los Libros creados a mano, del más antiguo al más nuevo, y aprobarlos o rechazarlos,
para que el Catálogo compartido tenga datos confiables (FR-7).

**Criterios de aceptación:**

**Given** `books.moderation_status` con los valores `approved`, `pending`, `private` y `rejected` (este último se agrega a los de AD-6 por migración aditiva)
**When** se revisa la migración
**Then** la regla de lectura de `books` trata `rejected` igual que `pending`: solo lo ve su creador o quien ya lo tiene en su Biblioteca

**Given** una vista `moderation_queue` sin acceso para clientes
**When** el fundador la abre en el panel de Supabase
**Then** ve los Libros `pending` ordenados por `created_at` ascendente, con título, autor, ISBN, portada y fecha

**Given** un Libro `pending`
**When** el fundador cambia `moderation_status` a `approved`
**Then** el Libro aparece en `catalog-lookup` (por ISBN y por texto) para todos los Lectores

**Given** un Libro `pending`
**When** el fundador lo cambia a `rejected`
**Then** sigue en la Biblioteca de su creador y no aparece en búsquedas de otros (prueba SQL)

**Given** un cliente con la clave publishable
**When** intenta cambiar `moderation_status`
**Then** RLS lo impide (AD-5)

**Given** la carpeta `docs/`
**When** el fundador la consulta
**Then** hay una guía corta de moderación: dónde está la cola, qué aprobar, qué rechazar y con qué frecuencia revisarla (semanal)

### Historia 5.2: Reportar un Libro comunitario

Como Lector,
quiero reportar un Libro comunitario con contenido ofensivo o datos falsos,
para ayudar a mantener limpio el Catálogo (FR-8).

**Criterios de aceptación:**

**Given** la tabla `reports` (id UUID v7, `user_id`, `book_id`, `reason`, `comment` opcional, `status`, `created_at`) de solo inserción para clientes
**When** un cliente intenta leer o cambiar reportes
**Then** RLS lo impide (prueba SQL)

**Given** la Ficha de un Libro comunitario aprobado que no creó el Lector
**When** toca "Reportar", elige un motivo ("Contenido ofensivo" o "Datos falsos") y confirma
**Then** el reporte se guarda por la cola de escritura y se sube con el sync, con o sin conexión
**And** el Lector ve una confirmación de que el fundador lo revisará

**Given** un Libro externo (de Google Books u Open Library) o uno creado por el mismo Lector
**When** el Lector abre su Ficha
**Then** no aparece la opción de reportar

**Given** un Lector que ya reportó ese Libro
**When** vuelve a la Ficha
**Then** ve "Ya lo reportaste" en lugar del botón

**Given** un Libro con reporte pendiente
**When** cualquier Lector lo busca
**Then** sigue visible hasta que el fundador decida

### Historia 5.3: Resolver reportes

Como fundador,
quiero ver los reportes pendientes junto con la cola de Libros y resolverlos,
para quitar del Catálogo lo que no debe estar (FR-7, FR-8).

**Criterios de aceptación:**

**Given** la vista `moderation_queue`
**When** el fundador la abre
**Then** también ve los Libros con reportes pendientes, con el número de reportes y sus motivos, ordenados por el reporte más antiguo

**Given** un Libro reportado
**When** el fundador decide retirarlo
**Then** cambia el Libro a `rejected` y marca sus reportes como `resolved`; deja de aparecer en búsquedas de otros Lectores
**And** quienes ya lo tienen en su Biblioteca lo conservan

**Given** un Libro reportado
**When** el fundador decide mantenerlo
**Then** marca sus reportes como `dismissed` y el Libro sigue `approved`

**Given** la guía de moderación en `docs/`
**When** el fundador la consulta
**Then** incluye cómo resolver reportes
