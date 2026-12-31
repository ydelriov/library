---
status: final
stepsCompleted: [1, 2, 3, 4]
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-library-2026-10-22/prd.md
  - _bmad-output/planning-artifacts/architecture/architecture-library-2026-12-15/ARCHITECTURE-SPINE.md
---

# App de biblioteca y lectura - Desglose en épicas

## Resumen

Este documento desglosa en épicas e historias los requisitos del PRD (v0.5), de la arquitectura (spine final) y del diseño UX final (`ux-designs/ux-library-2026-12-29/`: DESIGN.md y EXPERIENCE.md). El detalle de historias se concentra primero en el hito H1 – Mi biblioteca; los demás hitos quedan mapeados.

**Regla transversal (web):** Toda historia funciona en iPhone, Android y web, salvo las marcadas como solo móvil (2.10, 8.1, 8.2, 8.3, 9.3). Cada historia con UI se verifica también en web.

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
FR-29: El Lector abre Descubrir desde la barra principal y ve las secciones de FR-25, FR-30, FR-31 y FR-32; cada sección tiene estado vacío propio; necesita conexión (aviso sin conexión); antes de H3 muestra "Pronto"; sin recomendaciones con IA ni precios. (H3)
FR-30: El Lector ve las Listas de Readi curadas por el equipo y agrega cualquiera de sus Libros a Quiero con un toque; el fundador las crea, ordena y publica desde el panel del backend; una lista no publicada no se ve. (H3)
FR-31: El Lector ve lo más guardado en Colombia (Libros en Quiero o Leyendo); un Libro aparece solo con 10 o más Lectores; se muestran rangos, nunca números exactos ni quién; se recalcula al menos una vez al día. (H3)
FR-32: El Lector ve novedades y eventos de las Librerías de su país con enlace a la Librería; sin precios ni descuentos; publicados por el fundador desde el panel; no generan notificaciones (SM-C1). (H3)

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

El diseño UX está en `_bmad-output/planning-artifacts/ux-designs/ux-library-2026-12-29/` (DESIGN.md y EXPERIENCE.md, finales; maquetas en `mockups/`). Toda historia con interfaz sigue sus tokens, componentes, estados y piso de accesibilidad; P-4 quedó resuelta (Descubrir, Épica 11).

### Mapa de cobertura de FR

FR-1: Épica 1 - Iniciar sesión con Apple o Google; Épica 1 (1.5: web) (el cierre de sesión con cambios pendientes se completa en la Épica 2, cuando existe el outbox)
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
FR-25: Épicas 9 y 11 - Aviso de Libro nuevo (Épica 9); novedades de Autores seguidos en Descubrir (Épica 11)
FR-26: Épica 10 - Importar Goodreads
FR-27: Épica 10 - Importar CSV genérico
FR-28: Épica 10 - Exportar
FR-29: Épica 11 - Pestaña Descubrir
FR-30: Épica 11 - Listas de Readi
FR-31: Épica 11 - Lo más guardado en Colombia
FR-32: Épica 11 - Librerías y eventos

## Lista de épicas

### Épica 1: Entrar a la app y crear mi cuenta (H1)
El Lector instala la app en iPhone o Android, o la abre en el navegador web, entra con Apple o Google, elige su país y acepta el tratamiento de datos; la sesión persiste.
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

### Épica 11: Descubrir (H3)
El Lector encuentra qué leer después en la pestaña Descubrir: novedades de sus Autores seguidos, Listas de Readi, lo más guardado en Colombia y novedades de Librerías, sin precios ni recomendaciones con IA.
**FR cubiertas:** FR-25 (sección de novedades), FR-29, FR-30, FR-31, FR-32

## Epic 1: Entrar a la app y crear mi cuenta

El Lector instala la app en iPhone o Android, o la abre en el navegador web, entra con Apple o Google, elige su país y acepta el tratamiento de datos; la sesión persiste. Al cerrar la épica, el fundador tiene la app corriendo en sus dos teléfonos con una cuenta real en el proyecto Supabase `dev`.

### Story 1.1: Crear el proyecto base de la app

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

### Story 1.2: Iniciar sesión con Google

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

### Story 1.3: Iniciar sesión con Apple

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

### Story 1.4: Versión web base y despliegue

Como Lector,
quiero abrir la app en el navegador,
para usar mi Biblioteca también en el computador.

**Criterios de aceptación:**

**Given** el proyecto
**When** se ejecuta `npx expo export -p web`
**Then** genera un sitio estático (`web.output: "static"`) con la bienvenida y la entrada
**And** Metro empaqueta `.wasm`

**Given** el sitio en Cloudflare Pages (o el servidor de desarrollo)
**When** se abre
**Then** responde con COOP `same-origin` y COEP `credentialless`
**And** `crossOriginIsolated` es verdadero

**Given** la web
**When** la sesión de Supabase se guarda
**Then** usa `localStorage` mediante el adaptador `.web.ts`, sin cargar `expo-secure-store`

**Given** la web
**When** se carga
**Then** no importa los SDK nativos de Google ni Apple
**And** el botón de Google queda deshabilitado con un mensaje hasta la Historia 1.5

**Given** una pantalla ancha
**When** se ve la entrada
**Then** el contenido queda centrado con ancho máximo legible
**And** se puede usar solo con teclado

**Given** la rama de trabajo
**When** se publica
**Then** existe una URL de vista previa documentada en `docs/`

### Story 1.5: Iniciar sesión en la web con Google y Apple

Como Lector en el navegador,
quiero entrar con Google o Apple,
para ver la misma Biblioteca que en mi teléfono.

**Criterios de aceptación:**

**Given** la web
**When** el Lector toca "Continuar con Google" o "Continuar con Apple"
**Then** se usa `signInWithOAuth` con PKCE y redirección a la URL web
**And** al volver se canjea el código por la sesión

**Given** el mismo usuario que entró en el teléfono
**When** entra en web con la misma cuenta
**Then** obtiene el mismo `uid`

**Given** el Lector cancela o falla la red
**When** vuelve
**Then** se comporta como en la Historia 1.2 (silencio al cancelar, reintentar en error de red)

**Given** la web
**When** se cierra sesión
**Then** se borra la sesión del navegador y vuelve a la entrada

**Given** la guía de `docs/`
**When** el fundador la sigue
**Then** sabe registrar las URLs web en Supabase, Google y el Services ID de Apple

### Story 1.6: Onboarding con país y consentimiento de datos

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
**Then** ve el enlace a la política de privacidad, un canal de contacto para consultas y reclamos, y "Cerrar sesión" (el país se muestra desde la base local en la Historia 1.7)

### Story 1.7: Base local por Lector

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

**Given** la web
**When** se abre la base
**Then** usa un archivo por `uid` en OPFS y las mismas migraciones

**Given** la web con otra pestaña ya abierta
**When** se abre una segunda pestaña
**Then** muestra un aviso de "la app ya está abierta en otra pestaña" y no escribe

## Epic 2: Agregar libros y verlos en mi Biblioteca

El Lector escanea, busca o crea Libros, los guarda con un Estado, filtra su Biblioteca y abre la Ficha del libro, con o sin conexión. Aquí nacen el Catálogo (Edge Functions), la cola de escritura con outbox y el motor de sincronización (AD-1 a AD-7).

### Story 2.1: Navegación principal y design system

Como Lector,
quiero moverme entre Leyendo, Biblioteca, Agregar, Descubrir y Perfil con una barra clara,
para encontrar todo fácil.

**Criterios de aceptación:**

**Given** la app con sesión y onboarding hecho
**When** se abre
**Then** se ve la barra Leyendo · Biblioteca · Agregar (central, destacado) · Descubrir · Perfil según DESIGN.md (píldora solo en el ícono, nombre debajo)

**Given** la pantalla ancha (1024 px o más)
**When** se abre
**Then** se ve el riel lateral con Agregar arriba

**Given** Descubrir antes de H3
**When** el Lector lo abre
**Then** ve el estado "Pronto"

**Given** las pantallas de la Épica 1
**When** se abren
**Then** usan los tokens, Nunito/Literata y componentes de DESIGN.md, en claro y oscuro

### Story 2.2: Consultar un Libro por ISBN en el Catálogo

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

### Story 2.3: Guardar un Libro en mi Biblioteca con un Estado

Como Lector,
quiero guardar el Libro que encontré eligiendo su Estado,
para empezar a armar mi Biblioteca aunque no tenga señal.

**Criterios de aceptación:**

**Given** el resultado de la Historia 2.2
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

**Given** la web
**When** se guarda un Libro
**Then** la cola usa la variante web (cola en memoria + `withTransactionAsync`) con el mismo resultado
**And** las pruebas del motor corren para ambas variantes

### Story 2.4: Subir mis cambios al servidor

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

**Given** la tabla `app_config` (solo lectura para clientes) creada en esta historia con `min_supported_version`, y una app cuyo `schema_version` está por debajo de ese valor
**When** llama a `sync_push`
**Then** recibe un código estable y la app muestra la pantalla de actualización obligatoria

**Given** `sync_push` recibe un usuario que ya no existe
**When** responde `account_deleted`
**Then** la app borra la base local y vuelve a la pantalla de entrada

**Given** un fallo de red o de servidor
**When** el sync falla
**Then** reintenta con espera creciente y registra `sync_failed` en PostHog, sin datos personales

### Story 2.5: Ver mi Biblioteca en otro teléfono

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

### Story 2.6: Cerrar sesión sin perder cambios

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

### Story 2.7: Filtrar mi Biblioteca y cambiar Estados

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

### Story 2.8: Ficha del libro

Como Lector,
quiero abrir la Ficha de un Libro de mi Biblioteca,
para ver sus datos y gestionarlo en un solo lugar (FR-12).

**Criterios de aceptación:**

**Given** un Libro de la Biblioteca
**When** el Lector lo toca
**Then** se abre la Ficha, compuesta en `app/`, con portada, título, autores, editorial, páginas, ISBN y Estado

**Given** la Ficha
**When** el Lector cambia el Estado
**Then** el cambio se guarda igual que en la Historia 2.7

**Given** la Ficha
**When** el Lector toca "Quitar de mi Biblioteca" y confirma
**Then** se pone `deleted_at` en el `user_book` y sus hijos en la misma transacción, y desaparece de la lista

**Given** un Libro quitado de la Biblioteca
**When** el Lector lo vuelve a agregar
**Then** se usa la op `restore` sobre la misma fila (mismo id), nunca un insert nuevo

**Given** la Ficha
**When** se revisa su estructura
**Then** tiene espacios para las secciones que agregan épicas posteriores (Listas, Dónde comprarlo, progreso, notas) sin que una feature importe de otra

### Story 2.9: Crear un Libro a mano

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

### Story 2.10: Escanear el ISBN con la cámara (solo móvil)

Como Lector en una librería,
quiero escanear el código de barras de un Libro,
para guardarlo en menos de 10 segundos (FR-4, UJ-1).

Solo iPhone y Android.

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
**Then** la app ofrece crear el Libro a mano con el ISBN ya llenado (Historia 2.9)
**And** se registra el evento de escaneo no resuelto (SM-5)

**Given** permiso de cámara denegado
**When** el Lector toca "+"
**Then** ve cómo activarlo en Ajustes y la opción de escribir el ISBN a mano

**Given** sin conexión
**When** el Lector escanea
**Then** ve un aviso claro y la opción de crear el Libro a mano

**Given** la web
**When** el Lector toca "+"
**Then** se abre la entrada de ISBN escrito y la búsqueda

### Story 2.11: Buscar Libros por título o autor

Como Lector,
quiero buscar por título, autor o ISBN,
para agregar Libros que no tengo a la mano (FR-5).

**Criterios de aceptación:**

**Given** la pantalla "Agregar"
**When** el Lector escribe un texto y busca
**Then** `catalog-lookup` en modo texto devuelve resultados de fuentes externas y de Libros comunitarios aprobados, sin duplicados por ISBN

**Given** los resultados
**When** el Lector toca uno
**Then** ve el detalle y puede guardarlo con un Estado como en la Historia 2.3; si ya está en su Biblioteca, se indica

**Given** una búsqueda sin resultados
**When** termina
**Then** ve un mensaje claro y la opción de crear el Libro a mano con el texto prellenado en el título

**Given** el Lector escribe rápido
**When** cambia el texto varias veces
**Then** la app espera a que deje de escribir antes de consultar y descarta respuestas viejas

## Epic 3: Organizar mi Biblioteca con Listas y Prestados

El Lector agrupa Libros en Listas propias y marca los que prestó. Completa UJ-3. Todo pasa por la cola de escritura y el sync de la Épica 2; nada es visible para otros Lectores (NFR-5).

### Story 3.1: Marcar un Libro como Prestado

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

### Story 3.2: Crear, renombrar y borrar Listas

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

### Story 3.3: Agregar y quitar Libros de Listas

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

**Given** un Libro quitado de la Biblioteca (Historia 2.8)
**When** se borra
**Then** sus `list_books` se borran en la misma transacción y ya no aparece en ninguna Lista

**Given** la Ficha
**When** el Lector la abre
**Then** ve en qué Listas está el Libro

### Story 3.4: Ver una Lista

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

## Epic 4: Dónde comprarlo

El Lector abre en un toque la búsqueda del Libro en las Librerías de su país, con enlaces de afiliado medidos (AD-10). Completa UJ-1 y habilita la métrica principal SM-1. Antes de activar los parámetros de afiliado de Buscalibre conviene haber resuelto P-1 (si sus términos permiten enlaces desde una app).

### Story 4.1: Ver "Dónde comprarlo" en la Ficha

Como Lector,
quiero ver en la Ficha las Librerías de mi país donde buscar el Libro,
para decidir dónde comprarlo sin abrir cinco webs (FR-14).

**Criterios de aceptación:**

**Given** la tabla `stores` (`id`, `country`, `name`, `search_url_template`, `affiliate_params`, `sort_order`, `active`) creada por migración, de solo lectura para clientes
**When** un cliente intenta escribirla
**Then** RLS lo impide (prueba SQL)

**Given** `stores` con columnas de sincronización (`server_seq` asignado por trigger y `deleted_at`) para que el motor de sync la baje
**When** se revisa la migración
**Then** la bajada de `stores` usa el mismo cursor `server_seq` que las demás tablas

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

### Story 4.2: Abrir el Enlace de librería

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

### Story 4.3: Cambiar las Librerías sin publicar la app

Como fundador,
quiero activar, desactivar, reordenar o agregar Librerías y códigos de afiliado desde el panel de Supabase,
para ajustar la lista sin pasar por App Store ni Google Play (FR-14).

**Criterios de aceptación:**

**Given** la tabla `stores` sincronizable de la Historia 4.1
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

### Story 4.4: Cambiar mi país desde Perfil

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

## Epic 5: Catálogo comunitario confiable

El fundador aprueba o rechaza Libros creados a mano y los Lectores reportan Libros problemáticos (FR-7, FR-8; guía 1.2 de App Store). La moderación se hace en el panel de Supabase, sin pantalla interna (Deferred de la arquitectura). Cierra el hito H1.

### Story 5.1: Aprobar o rechazar Libros comunitarios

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

### Story 5.2: Reportar un Libro comunitario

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

### Story 5.3: Resolver reportes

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

## Epic 6: Registrar mi lectura

El Lector cronometra Sesiones de lectura, actualiza su progreso, guarda notas y citas, y califica y reseña (FR-15 a FR-18). Primera épica del hito H2. Gobernada por AD-7 y AD-8.

### Story 6.1: Iniciar y terminar una Sesión de lectura

Como Lector,
quiero tocar "Empezar" en el libro que estoy leyendo y "Terminar" cuando acabo,
para registrar cuánto leí (FR-15, UJ-2).

**Criterios de aceptación:**

**Given** la tabla `reading_sessions` (columnas comunes + `user_book_id`, `started_at`, `ended_at`, `paused_ranges`, `local_date`, `tz`, `end_page`, `end_percent`) en Postgres y SQLite, con id UUID v7
**When** se revisan las migraciones
**Then** ambas cambiaron en el mismo commit y RLS limita la lectura a su dueño

**Given** la pestaña Leyendo
**When** el Lector la abre
**Then** ve sus Libros en Estado Leyendo, el más reciente primero, con botón "Empezar"

**Given** un Libro en Leyendo y ninguna sesión activa
**When** el Lector toca "Empezar"
**Then** se crea una sesión con `started_at`, `ended_at` nulo, `local_date` y `tz` del dispositivo, y se ve el temporizador

**Given** una sesión activa
**When** el Lector cierra la app o reinicia el teléfono y vuelve
**Then** encuentra la sesión activa con el tiempo correcto, calculado siempre desde las marcas de tiempo (AD-8)

**Given** una sesión activa
**When** el Lector intenta empezar otra en otro Libro
**Then** la app le pide terminar primero la actual; nunca hay dos activas

**Given** una sesión activa
**When** el Lector toca "Terminar"
**Then** la app pide página final (si el Libro tiene páginas) o porcentaje
**And** en una sola transacción guarda `ended_at` y `end_page`/`end_percent` en la sesión y actualiza `current_page`/`progress_percent` en `user_books` (AD-7)

**Given** el teléfono sin conexión
**When** el Lector empieza y termina una sesión
**Then** todo funciona y se sincroniza después

**Given** un Libro que no está en Leyendo
**When** el Lector abre su Ficha
**Then** no ve "Empezar", sino la opción de pasarlo a Leyendo

### Story 6.2: Pausar y reanudar la Sesión

Como Lector,
quiero pausar la sesión si me interrumpen,
para que el tiempo registrado sea solo el que leí (FR-15).

**Criterios de aceptación:**

**Given** una sesión activa
**When** el Lector toca "Pausar" y luego "Seguir"
**Then** se agrega un rango a `paused_ranges` y el temporizador excluye ese tiempo

**Given** una sesión pausada
**When** el Lector cierra y abre la app
**Then** la sesión sigue pausada con el mismo tiempo

**Given** una función pura en `src/domain` que calcula la duración activa
**When** se ejecutan las pruebas
**Then** cubre sin pausas, varias pausas, pausa abierta y cambio de zona horaria

**Given** dos sesiones activas que aparecen al sincronizar dos teléfonos
**When** se aplica la bajada
**Then** `src/domain` cierra la más antigua en el momento de su última actividad (AD-8)

### Story 6.3: Progreso del Libro

Como Lector,
quiero ver y ajustar a mano en qué parte del libro voy,
para que el progreso sea correcto aunque no use el temporizador (FR-16).

**Criterios de aceptación:**

**Given** la Ficha de un Libro en Leyendo
**When** el Lector la abre
**Then** ve el progreso en páginas (si el Libro tiene número de páginas) o en porcentaje, leído solo de `user_books`

**Given** la Ficha
**When** el Lector actualiza la página o el porcentaje a mano
**Then** se guarda en `user_books` por la cola de escritura

**Given** un Libro sin número de páginas
**When** el Lector actualiza el progreso
**Then** solo puede usar porcentaje y puede agregar el número de páginas a su `user_book`

**Given** el progreso llega al 100%
**When** se guarda
**Then** la app sugiere cambiar el Estado a Leído y calificar; si acepta, se guarda la fecha de fin de lectura

### Story 6.4: Historial de Sesiones del Libro

Como Lector,
quiero ver las Sesiones de un Libro y borrar una equivocada,
para corregir errores sin afectar mi registro.

**Criterios de aceptación:**

**Given** la Ficha de un Libro
**When** el Lector abre "Sesiones"
**Then** ve cada sesión terminada con fecha, duración activa y páginas leídas

**Given** una sesión terminada
**When** el Lector la borra y confirma
**Then** se pone `deleted_at`; el progreso de `user_books` no cambia

**Given** una sesión terminada
**When** el Lector intenta editarla
**Then** no hay opción de editar; solo borrar (AD-8)

### Story 6.5: Notas del Libro

Como Lector,
quiero escribir notas sobre un Libro,
para guardar lo que pienso mientras lo leo (FR-17).

**Criterios de aceptación:**

**Given** la tabla `notes` (columnas comunes + `user_book_id`, `body`) con id UUID v7 en Postgres y SQLite
**When** el Lector crea, edita o borra una nota desde la Ficha
**Then** el cambio pasa por la cola de escritura, con o sin conexión

**Given** la Ficha
**When** el Lector la abre
**Then** ve sus notas, la más reciente primero

**Given** cualquier evento de analítica o error
**When** se envía
**Then** nunca incluye el texto de la nota (AD-14)

### Story 6.6: Citas con página

Como Lector,
quiero guardar citas del Libro con su página,
para encontrarlas después (FR-17).

**Criterios de aceptación:**

**Given** la tabla `quotes` (columnas comunes + `user_book_id`, `text`, `page` opcional) con id UUID v7 en Postgres y SQLite
**When** el Lector crea, edita o borra una cita desde la Ficha
**Then** el cambio pasa por la cola de escritura, con o sin conexión

**Given** la Ficha
**When** el Lector abre "Citas"
**Then** las ve ordenadas por página, y las sin página al final

**Given** una página mayor que el número de páginas del Libro
**When** intenta guardar
**Then** ve un mensaje claro

### Story 6.7: Calificar y reseñar

Como Lector,
quiero darle estrellas y escribir una reseña privada a un Libro que terminé o abandoné,
para recordar qué me pareció (FR-18).

**Criterios de aceptación:**

**Given** las columnas `rating` (1 a 5) y `review` en `user_books`
**When** el Lector califica o reseña un Libro en Leído o Abandonado desde la Ficha
**Then** se guarda por la cola de escritura

**Given** un Libro en otro Estado
**When** el Lector abre la Ficha
**Then** no ve la opción de calificar

**Given** la reseña
**When** se guarda
**Then** no existe ninguna forma de publicarla y nunca sale en analítica (NFR-5)

**Given** VoiceOver o TalkBack
**When** el Lector llega a las estrellas
**Then** puede ajustar la calificación como control accesible con su valor anunciado

## Epic 7: Metas, estadísticas y Racha

El Lector define Metas y ve su Racha y estadísticas (FR-19, FR-20). Completa UJ-2. Todo se calcula en `src/domain/stats.ts`; nada se guarda (AD-9).

### Story 7.1: Racha y resumen de la Sesión

Como Lector,
quiero ver al terminar una sesión cuánto leí y cuántos días seguidos llevo,
para sentir que mantengo el hábito (FR-20, UJ-2).

**Criterios de aceptación:**

**Given** `src/domain/stats.ts`
**When** se calcula la Racha
**Then** cuenta días consecutivos según `local_date` con al menos una sesión de 60 segundos o más de duración activa (AD-9)

**Given** las pruebas unitarias de la Racha
**When** se ejecutan
**Then** cubren: sesión de 59 s (no cuenta), varias sesiones el mismo día, día sin lectura que corta la Racha, Racha que sigue viva hoy aunque aún no se haya leído, y un cambio de zona horaria que no altera días pasados

**Given** el Lector termina una sesión
**When** guarda la página final
**Then** ve el resumen: minutos, páginas leídas, progreso del Libro y Racha actualizada

**Given** la pestaña Leyendo
**When** el Lector la abre
**Then** ve su Racha actual

**Given** cualquier pantalla
**When** se muestra la Racha
**Then** no hay mensajes que premien leer más minutos (SM-C2)

### Story 7.2: Metas anual y diaria

Como Lector,
quiero ponerme una meta de libros al año y de minutos al día,
para tener un objetivo propio (FR-19).

**Criterios de aceptación:**

**Given** la tabla `goals` (columnas comunes + `kind` (`yearly_books`, `daily_minutes`), `period`, `target`) con id UUID v5 de `user_id` + `kind` + `period`
**When** el mismo Lector define la misma Meta en dos teléfonos
**Then** queda una sola fila

**Given** Perfil o la pestaña Leyendo
**When** el Lector define, cambia o quita una Meta
**Then** se guarda por la cola de escritura; ambas Metas son opcionales

**Given** Metas definidas
**When** el Lector abre Leyendo
**Then** ve el avance: Libros Leídos este año contra la Meta anual y minutos de hoy contra la Meta diaria, calculados en `src/domain/stats.ts`

### Story 7.3: Estadísticas de lectura

Como Lector,
quiero ver mi tiempo leído, páginas, ritmo y Libros terminados por semana, mes y año,
para entender cómo leo (FR-20).

**Criterios de aceptación:**

**Given** la sección Estadísticas en Leyendo, debajo de la Racha
**When** el Lector elige semana, mes o año
**Then** ve tiempo leído, páginas, ritmo (páginas por hora), Racha más larga y Libros terminados del periodo

**Given** `src/domain/stats.ts`
**When** se ejecutan las pruebas
**Then** cubren periodos vacíos, sesiones sin página final y sesiones borradas (no cuentan)

**Given** gráficos en la pantalla
**When** se usan con VoiceOver o TalkBack
**Then** cada valor tiene una alternativa en texto (NFR-7)

## Epic 8: Extras del teléfono

Live Activity (iPhone), widget y captura de citas con la cámara (FR-21 a FR-23). Hito H3. Antes de empezar se confirman la madurez de `expo-widgets` y la compatibilidad de la librería de OCR con el SDK en uso (Deferred de la arquitectura).

### Story 8.1: Widget de inicio (solo móvil)

Como Lector,
quiero un widget con el libro que estoy leyendo y el avance de mi Meta,
para verlo sin abrir la app (FR-22).

**Criterios de aceptación:**

**Given** el inicio de la historia
**When** se evalúa `expo-widgets` con el SDK en uso
**Then** se documenta en la arquitectura cómo comparten datos app y widget (App Group en iOS, almacenamiento compartido en Android) y si Android queda soportado

**Given** la app
**When** cambia el Libro en Leyendo más reciente o el avance de la Meta
**Then** escribe una instantánea de solo lectura para el widget; el widget nunca escribe en la base (AD-8)

**Given** el widget en la pantalla de inicio
**When** el Lector lo ve
**Then** muestra portada, título y avance de la Meta

**Given** el widget
**When** el Lector lo toca
**Then** se abre la pestaña Leyendo

### Story 8.2: Live Activity de la Sesión (iPhone) (solo móvil)

Como Lector con iPhone,
quiero ver la sesión activa en la pantalla bloqueada y la Dynamic Island,
para controlar el tiempo sin desbloquear el teléfono (FR-21).

**Criterios de aceptación:**

**Given** un iPhone y una sesión que empieza
**When** el Lector toca "Empezar"
**Then** aparece una Live Activity con el Libro y el tiempo transcurrido, calculado desde `started_at` y `paused_ranges`

**Given** la Live Activity
**When** el Lector toca "Pausar"
**Then** se envía una intención que la app ejecuta en la cola de escritura; la Live Activity no escribe en la base (AD-8)

**Given** iOS termina la Live Activity por límite de tiempo
**When** el Lector abre la app
**Then** la sesión sigue registrada y activa

**Given** un teléfono Android
**When** el Lector empieza una sesión
**Then** no se intenta crear Live Activity

### Story 8.3: Capturar una cita con la cámara (solo móvil)

Como Lector,
quiero fotografiar una página y convertir el texto en cita,
para no copiarla a mano (FR-23).

**Criterios de aceptación:**

**Given** el inicio de la historia
**When** se evalúa la librería de OCR (candidata: `expo-text-extractor`)
**Then** se confirma que corre en el dispositivo, en iOS y Android, con el SDK en uso, y se registra en la arquitectura

**Given** la pantalla de nueva cita
**When** el Lector toca "Desde la cámara" y toma la foto
**Then** el texto reconocido aparece en el campo de la cita, editable antes de guardar

**Given** una foto sin texto legible
**When** termina el reconocimiento
**Then** ve un mensaje claro y puede escribir la cita a mano

**Given** la foto
**When** se guarda la cita
**Then** la foto no se sube ni se conserva

## Epic 9: Seguir autores

El Lector sigue autores, ve su bibliografía y recibe avisos de Libros nuevos (FR-24, FR-25). Hito H3. FR-25 depende de P-3.

### Story 9.1: Ver la bibliografía de un autor

Como Lector,
quiero tocar un autor y ver sus Libros,
para descubrir qué más ha escrito (FR-24).

**Criterios de aceptación:**

**Given** `catalog-lookup` con un modo por autor
**When** la app lo llama
**Then** devuelve los Libros del autor de las fuentes externas y los guarda en `books` como en la Historia 2.2

**Given** la Ficha de un Libro
**When** el Lector toca el nombre del autor
**Then** ve su bibliografía, marcando los Libros que ya están en su Biblioteca

**Given** la bibliografía
**When** el Lector selecciona uno o varios Libros y toca "Agregar a Quiero"
**Then** se crean sus `user_books` en Estado `want`; los que ya tenía no cambian

### Story 9.2: Seguir autores

Como Lector,
quiero seguir a un autor,
para tener a mano a los que me interesan (FR-24).

**Criterios de aceptación:**

**Given** la tabla `author_follows` con id UUID v5 de `user_id` + `author_id`
**When** el Lector toca "Seguir" en la bibliografía
**Then** se guarda por la cola de escritura; dejar de seguir pone `deleted_at` y volver a seguir usa `restore`

**Given** Perfil
**When** el Lector abre "Autores seguidos"
**Then** ve la lista y puede abrir la bibliografía de cada uno

### Story 9.3: Aviso de Libro nuevo de un autor seguido (solo móvil)

Como Lector,
quiero una notificación cuando un autor que sigo publica un Libro nuevo,
para enterarme a tiempo (FR-25).

**Criterios de aceptación:**

**Given** el inicio de la historia
**When** se responde P-3 (fuente fiable de Libros nuevos)
**Then** si no hay fuente fiable, la historia se cancela, FR-25 se retira del PRD y se registra la decisión

**Given** una fuente fiable
**When** corre una tarea programada en el backend
**Then** compara la bibliografía de cada autor seguido con lo ya conocido y detecta Libros nuevos

**Given** un Libro nuevo detectado
**When** el Lector aceptó notificaciones
**Then** recibe una notificación con autor y título que abre la bibliografía
**And** las notificaciones nunca empujan a comprar (SM-C1)

**Given** el Lector
**When** entra a Perfil
**Then** puede desactivar estos avisos

## Epic 10: Mis datos y lanzamiento

El Lector borra su cuenta, importa desde Goodreads o CSV y exporta su Biblioteca (FR-2, FR-26 a FR-28). Incluye la preparación del lanzamiento público. Hito H4.

### Story 10.1: Borrar mi cuenta

Como Lector,
quiero borrar mi cuenta y todos mis datos desde Perfil,
para ejercer mi derecho de supresión (FR-2, Ley 1581, App Store y Google Play).

**Criterios de aceptación:**

**Given** Perfil
**When** el Lector toca "Borrar cuenta"
**Then** ve qué se borrará y debe confirmar de forma explícita

**Given** la confirmación
**When** la app procede
**Then** detiene el sync, intenta vaciar el outbox y llama a la Edge Function `delete-account`

**Given** `delete-account`
**When** se ejecuta
**Then** revoca el token de Apple si existe (si el revoke falla, el borrado sigue), pone `created_by = null` en sus Libros comunitarios y elimina el usuario de Auth; las tablas del Lector se borran en cascada (prueba SQL)

**Given** el borrado terminó
**When** la app recibe la respuesta
**Then** borra el archivo SQLite y la sesión del teléfono y vuelve a la pantalla de entrada

**Given** otro teléfono con la misma cuenta
**When** intenta sincronizar
**Then** recibe `account_deleted` y borra su base local (AD-11)

### Story 10.2: Exportar mi Biblioteca

Como Lector,
quiero exportar mi Biblioteca a CSV,
para llevarme mis datos (FR-28).

**Criterios de aceptación:**

**Given** Perfil
**When** el Lector toca "Exportar"
**Then** la app genera desde SQLite un CSV UTF-8 con título, autores, ISBN, Estado, Listas, calificación, reseña, fechas de lectura y progreso de cada Libro

**Given** el archivo generado
**When** está listo
**Then** se abre la hoja de compartir del sistema

**Given** textos con comas, comillas, saltos de línea o tildes
**When** se exportan
**Then** el CSV se abre bien en Excel y Google Sheets (pruebas unitarias del generador)

**Given** la web
**When** el archivo está listo
**Then** se descarga con el nombre `biblioteca-<fecha>.csv`

### Story 10.3: Importar un CSV genérico

Como Lector,
quiero importar un CSV con título y autor (ISBN y Estado opcionales),
para traer mi lista desde otra app o una hoja de cálculo (FR-27).

**Criterios de aceptación:**

**Given** un CSV con columnas reconocibles
**When** el Lector lo elige
**Then** la app muestra una vista previa con el mapeo de columnas antes de importar

**Given** la importación
**When** corre
**Then** agrupa los ISBN en lotes de hasta 50 hacia `catalog-lookup` y crea filas con ids deterministas (AD-4, AD-15)

**Given** el mismo archivo importado dos veces
**When** termina la segunda
**Then** no hay duplicados

**Given** filas sin coincidencia en el Catálogo
**When** se importan
**Then** se crean Libros con `source = 'import'` y `moderation_status = 'private'`, sin entrar a la cola de moderación

**Given** la importación terminó
**When** el Lector ve el resumen
**Then** ve importados, duplicados y fallidos, con la lista de fallidos y el motivo

### Story 10.4: Importar desde Goodreads

Como Lector que viene de Goodreads,
quiero importar su exportación CSV,
para no empezar de cero (FR-26).

**Criterios de aceptación:**

**Given** el inicio de la historia
**When** se responde P-5
**Then** se confirma el formato actual del CSV de Goodreads con un archivo real de ejemplo guardado en las pruebas

**Given** un CSV de Goodreads
**When** el Lector lo importa
**Then** los estantes se mapean a Estados (`to-read` → `want`, `currently-reading` → `reading`, `read` → `read`; otros estantes se ofrecen como Listas) y se conservan calificaciones y fechas de lectura en `user_books`

**Given** la importación
**When** termina
**Then** usa el mismo motor y resumen de la Historia 10.3 y nunca crea `reading_sessions` (AD-15)

### Story 10.5: Preparar el lanzamiento público

Como fundador,
quiero el entorno de producción, los respaldos y las fichas de las tiendas listos,
para publicar la app en App Store y Google Play.

**Criterios de aceptación:**

**Given** el proyecto Supabase `prod` en la cuenta personal del fundador
**When** se configura
**Then** tiene todas las migraciones aplicadas con `supabase db push`, los secretos de Edge Functions, los proveedores Apple y Google, y los datos semilla de `stores` y `app_config`

**Given** `prod` en plan gratuito
**When** pasa una semana
**Then** un workflow de GitHub Actions ejecuta `pg_dump` hacia almacenamiento privado del fundador

**Given** las fichas de App Store y Google Play
**When** se envían a revisión
**Then** incluyen etiquetas de privacidad y de seguridad de datos coherentes con AD-14, política de privacidad publicada y capturas en español

**Given** la revisión legal de la política (Ley 1581, datos alojados fuera de Colombia)
**When** el abogado la aprueba
**Then** su versión se usa en `accept-consent` y se publica

**Given** el proyecto de Cloudflare Pages `prod` con dominio propio
**When** se publica
**Then** sirve la versión de producción con los encabezados COOP/COEP
**And** su URL está en las Redirect URLs de Supabase y del Services ID de Apple

## Epic 11: Descubrir

(H3) El Lector encuentra qué leer después en la pestaña Descubrir: novedades de sus Autores seguidos, Listas de Readi, lo más guardado en Colombia y novedades y eventos de Librerías (FR-25, FR-29 a FR-32). Se construye junto a la Épica 9. Todo se lee en línea vía `src/data` y no baja a SQLite (AD-1, AD-16); el fundador administra el contenido desde el panel de Supabase, sin pantalla de administración. Sin precios ni recomendaciones con IA.

### Story 11.1: Pestaña Descubrir con novedades de autores

Como Lector,
quiero abrir Descubrir y ver los Libros nuevos de los autores que sigo,
para saber qué leer después sin buscarlo (FR-29, FR-25).

**Criterios de aceptación:**

**Given** H3 activo
**When** el Lector abre la pestaña Descubrir
**Then** ve la pantalla de Descubrir en lugar del estado "Pronto" de la Historia 2.1, con la sección de novedades de Autores seguidos según DESIGN.md y EXPERIENCE.md

**Given** Autores seguidos con Libros nuevos detectados (datos de la Épica 9)
**When** el Lector ve la sección
**Then** cada Libro aparece como Fila de libro con acción; el "+" lo agrega a Quiero por la cola de escritura con Toast y "Deshacer", y si ya está en la Biblioteca muestra su Chip de Estado

**Given** el Lector sin Autores seguidos o sin novedades
**When** abre Descubrir
**Then** la sección muestra su estado vacío, que invita a seguir autores desde la Ficha, y las demás secciones se muestran igual

**Given** el Lector sin conexión
**When** abre Descubrir
**Then** ve un Aviso en línea con "Reintentar" en lugar del contenido; nada de Descubrir se guarda en SQLite (AD-16)

**Given** la primera carga con conexión
**When** la espera supera 300 ms
**Then** se muestra un Esqueleto con la forma final; con VoiceOver o TalkBack cada sección tiene encabezado y cada fila se lee como un solo elemento (NFR-7)

### Story 11.2: Listas de Readi

Como Lector,
quiero ver listas de Libros armadas por el equipo de Readi y agregar los que me gusten a Quiero,
para encontrar buenas lecturas elegidas por personas (FR-30).

**Criterios de aceptación:**

**Given** las tablas `curated_lists` y `curated_list_books` creadas por migración (con `country`, `published_at`, `active`)
**When** un cliente intenta escribir en ellas con la clave publishable
**Then** RLS lo impide; los clientes solo leen las listas publicadas y activas (pruebas SQL en `supabase/tests/`, AD-5, AD-16)

**Given** el fundador en el panel de Supabase
**When** crea, ordena y publica una lista con sus Libros
**Then** la lista aparece en Descubrir en ese orden; una lista no publicada o inactiva no se ve
**And** `docs/` tiene una guía corta del panel para crear, ordenar, publicar y retirar listas

**Given** la sección Listas de Readi
**When** el Lector toca una lista
**Then** abre el detalle de la lista con sus Libros como Filas de libro con acción

**Given** un Libro de una lista que no está en su Biblioteca
**When** el Lector toca "+ Quiero"
**Then** se crea su `user_book` en Estado `want` por la cola de escritura, con Toast y "Deshacer"; un Libro que ya tenía no cambia y muestra su Chip de Estado

**Given** ninguna lista publicada
**When** el Lector abre Descubrir
**Then** la sección muestra su estado vacío propio

### Story 11.3: Lo más guardado en Colombia

Como Lector,
quiero ver los Libros que más Lectores de Colombia quieren o están leyendo,
para descubrir lo que se está leyendo en mi país sin exponer a nadie (FR-31).

**Criterios de aceptación:**

**Given** `popular_books` (vista materializada o tabla) por `country`, con `book_id` y `range_label`
**When** corre la tarea programada diaria sobre `user_books` en Estado `want` o `reading`
**Then** solo incluye Libros con 10 o más Lectores distintos y guarda un rango, nunca el conteo exacto (AD-16)

**Given** las pruebas SQL en `supabase/tests/`
**When** se ejecutan
**Then** demuestran que un cliente con la clave publishable no puede obtener `user_id` ni números exactos desde `popular_books`, que un Libro con 9 Lectores no aparece y que la tabla es solo lectura para clientes

**Given** la sección "Lo más guardado en Colombia"
**When** el Lector la ve
**Then** cada Libro muestra su rango redondeado ("Más de 50 Lectores"), nunca un número exacto, un puesto ni quién lo guardó, y el "+" lo agrega a Quiero

**Given** ningún Libro alcanza el umbral, o el país del Lector no es Colombia
**When** el Lector abre Descubrir
**Then** la sección muestra su estado vacío propio

**Given** la política de privacidad
**When** se publica la versión con esta sección
**Then** informa el uso de conteos agregados y anónimos en Descubrir (PRD §6, NFR-5)

### Story 11.4: Librerías y eventos

Como Lector,
quiero ver novedades y eventos de las Librerías de mi país,
para enterarme de lanzamientos, clubes y ferias cerca de mí (FR-32).

**Criterios de aceptación:**

**Given** la tabla `store_news` creada por migración (con `country`, `published_at`, `active` y la Librería relacionada)
**When** un cliente intenta escribir en ella con la clave publishable
**Then** RLS lo impide; los clientes solo leen las novedades publicadas y activas de su país (pruebas SQL, AD-5, AD-16)

**Given** el fundador en el panel de Supabase
**When** publica una novedad o un evento
**Then** aparece en la sección "Librerías y eventos" del país correspondiente, sin precios ni descuentos

**Given** una novedad o evento en la sección
**When** el Lector la toca
**Then** se abre la página de la Librería en el navegador del sistema; la fila se lee como "Librería, ciudad: evento, fecha, abre en el navegador"

**Given** una novedad publicada
**When** se publica
**Then** no genera ninguna notificación ni banner (SM-C1)

**Given** ninguna novedad publicada para el país del Lector
**When** abre Descubrir
**Then** la sección muestra su estado vacío propio
