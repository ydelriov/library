---
name: 'App de biblioteca y lectura'
type: architecture-spine
purpose: build-substrate
altitude: feature
paradigm: 'local-first con outbox + módulos por feature sobre capas app → features → data → domain'
scope: 'MVP completo (hitos H1–H4) de la app móvil iOS + Android y su backend Supabase'
status: final
created: '2026-12-15'
updated: '2026-12-30'
binds: [FR-1..FR-32, NFR-1..NFR-8, UJ-1, UJ-2, UJ-3]
sources:
  - _bmad-output/planning-artifacts/prds/prd-library-2026-10-22/prd.md
  - _bmad-output/planning-artifacts/prds/prd-library-2026-10-22/addendum.md
companions: []
---

# Architecture Spine — App de biblioteca y lectura

## Design Paradigm

**Local-first con outbox.** La base SQLite del teléfono es la fuente de lectura de toda la UI. Cada escritura del Lector se guarda localmente y se encola en un outbox. Un único motor de sincronización sube y baja cambios con Supabase.

**Módulos por feature** sobre cuatro capas con dependencia en un solo sentido:

| Capa | Directorio | Contiene |
| --- | --- | --- |
| app | `app/` | Rutas de Expo Router: composición de pantallas y navegación |
| features | `src/features/<feature>/` | Componentes, hooks y presentación de una feature |
| data | `src/data/` | SQLite, repositorios, motor de sync, cliente Supabase, Edge Functions, analítica |
| domain | `src/domain/` | Tipos y reglas puras en TypeScript (Estados, ISBN, ids, Racha, estadísticas). Sin React, Expo ni Supabase |

```mermaid
flowchart LR
  app[app/ rutas] --> features[src/features/*]
  app --> ui[src/ui]
  features --> ui
  features --> data[src/data]
  features --> domain[src/domain]
  ui --> domain
  data --> domain
```

Una feature no importa de otra feature. Una pantalla que combina varias features (p. ej. la Ficha del libro) se compone en `app/`. Lo compartido sube a `src/ui` (visual) o `src/domain` (reglas). Una regla de lint de límites de importación lo hace cumplir.

## Invariants & Rules

### AD-1 — La UI lee solo de la base local

- **Binds:** todas las FR con datos del Lector; NFR-2
- **Prevents:** pantallas que leen de Supabase y otras de SQLite, con datos distintos o que fallan sin conexión.
- **Rule:**
  - Las features leen todo (Biblioteca, Listas, Sesiones, notas, citas, Metas, perfil, Libros, Librerías) solo mediante hooks de `src/data` que consultan SQLite.
  - Solo cinco caminos tocan la red desde una feature, siempre vía `src/data`: autenticación, consentimiento (AD-11), Catálogo (AD-6), borrado de cuenta (AD-11) y Descubrir (AD-16).
  - Datos compartidos que bajan a SQLite: los `books`, `authors` y `book_authors` referenciados por las filas del Lector, y la tabla `stores` completa del país del Lector.

### AD-2 — Toda escritura del Lector pasa por el outbox

- **Binds:** FR-6, FR-9 a FR-11, FR-15 a FR-19, FR-24, FR-26, FR-27; NFR-2
- **Prevents:** escrituras directas a Supabase que se pierden sin conexión o que el sync luego sobrescribe.
- **Rule:**
  - Hay una sola cola de escritura serializada en `src/data/db`. En iPhone y Android usa `withExclusiveTransactionAsync`; en web, que no lo tiene, una cola en memoria serializa las escrituras y cada una corre en `withTransactionAsync`. Las features no ven la diferencia. Cada escritura es una transacción que modifica la fila, actualiza su reloj por columna (AD-3) y agrega una entrada al outbox.
  - Entrada del outbox: `seq` autoincremental, `table`, `row_id`, `op` (`upsert`, `delete`, `restore`), `columns` (solo las columnas cambiadas, congeladas al encolar).
  - Solo el motor de sync (`src/data/sync`) sube cambios, en orden de `seq`, por lotes, a la RPC `sync_push`. Las features nunca escriben en Supabase.
  - `sync_push` es idempotente. Un error permanente mueve la entrada a `outbox_dead` y la UI muestra un aviso; nunca bloquea el resto de la cola.

### AD-3 — Relojes, conflictos y borrado

- **Binds:** NFR-2, FR-1, FR-9 a FR-11
- **Prevents:** ediciones tardías que nunca bajan, relojes adelantados que ganan siempre, cambios concurrentes de columnas distintas que se pisan, y filas borradas que reviven.
- **Rule:**
  - **LWW por columna.** Cada fila del Lector tiene `field_clock` (jsonb: columna → `client_updated_at`). `sync_push` aplica cada columna solo si su reloj es más nuevo que el guardado.
  - **Cursor de bajada.** Un trigger asigna `server_seq` (secuencia global) en cada cambio aplicado. La bajada pide, por tabla, filas con `server_seq` mayor que el último cursor guardado. `client_updated_at` nunca se usa como cursor.
  - **Fusión al bajar.** Una columna con entrada pendiente en el outbox local no se sobrescribe al bajar.
  - **Borrado lógico pegajoso.** Borrar pone `deleted_at`. Solo la op `restore` lo vuelve a nulo. Borrar un `user_book` borra en la misma transacción sus `list_books`, `reading_sessions`, `notes` y `quotes`; las consultas filtran por `deleted_at` del hijo y del padre.
  - **Cerrar sesión.** El motor intenta vaciar el outbox; si quedan entradas, la UI exige confirmación explícita antes de borrar la base local.

### AD-4 — Identificadores

- **Binds:** todas las tablas
- **Prevents:** dos dispositivos que crean la misma entidad con ids distintos, y choques con índices únicos.
- **Rule:** los ids se generan en `src/domain/ids.ts` (y su gemelo en `supabase/functions/_shared/ids.ts`), con un namespace UUID fijo del proyecto:

| Tabla | Id |
| --- | --- |
| `profiles` | `auth.uid()` |
| `books` con ISBN | UUID v5 de `isbn13` |
| `books` sin ISBN, `lists`, `reading_sessions`, `notes`, `quotes`, `reports` | UUID v7 |
| `user_books` | UUID v5 de `user_id` + `book_id` |
| `list_books` | UUID v5 de `list_id` + `user_book_id` |
| `author_follows` | UUID v5 de `user_id` + `author_id` |
| `goals` | UUID v5 de `user_id` + `kind` + `period` |

  Volver a agregar algo borrado es `restore` de la misma fila, nunca un insert nuevo. La aleatoriedad para UUID v7 viene de `expo-crypto`.

### AD-5 — Propiedad de los datos y seguridad por fila

- **Binds:** NFR-5, FR-6, FR-7, FR-8, FR-14
- **Prevents:** un Lector que lee o modifica datos ajenos, o que aprueba su propio Libro comunitario.
- **Rule:**
  - Toda tabla del Lector tiene `user_id` con FK a `auth.users` `on delete cascade`, y RLS `user_id = auth.uid()` para leer. Las escrituras de clientes entran solo por `sync_push`, que fija `user_id = auth.uid()`.
  - `books`: los clientes solo leen filas `approved`, las propias (`created_by = auth.uid()`) o las referenciadas por sus `user_books`. Los clientes nunca escriben `books` (AD-6).
  - `stores`, `authors`, `book_authors`, `app_config`: solo lectura para clientes.
  - `curated_lists`, `curated_list_books`, `store_news` y `popular_books` (Descubrir, AD-16): solo lectura para clientes; se escriben con la clave secret (panel de Supabase o tarea programada).
  - `reports`: el cliente solo inserta.
  - `apple_tokens`, `consents`: sin acceso de clientes; solo Edge Functions.
  - Cambiar `moderation_status` solo es posible con la clave secreta (panel de Supabase).

### AD-6 — El Catálogo lo escriben solo las Edge Functions

- **Binds:** FR-4 a FR-8, FR-24, FR-25, FR-26, FR-27; NFR-3
- **Prevents:** claves de Google Books en la app, cuotas agotadas por clientes, dos dueños de `books` y el mismo ISBN duplicado.
- **Rule:**
  - La identidad de un Libro con ISBN es su ISBN-13 normalizado (ISBN-10 convertido, sin guiones), con índice único parcial en `books.isbn13`. La normalización vive en `src/domain/isbn.ts` y su gemela en `supabase/functions/_shared/isbn.ts`, con los mismos casos de prueba.
  - `catalog-lookup` (por ISBN, por texto, o por lote de hasta 50 ISBN para importar) consulta `books` y luego Google Books y Open Library. Guarda los externos con `source = 'external'` y `moderation_status = 'approved'`.
  - `book-submit` registra un Libro creado a mano: `source = 'community'`, `moderation_status = 'pending'`. Si ya existe un Libro con ese ISBN, devuelve el existente sin modificarlo.
  - Libros importados sin coincidencia: `source = 'import'`, `moderation_status = 'private'`; solo los ve su creador y no entran a la cola de moderación.
  - Un Libro creado sin conexión vive en SQLite con su id final (AD-4) y su llamada a `book-submit` se encola en el outbox antes que las filas que lo referencian.
  - "Ya está en mi Biblioteca" se comprueba por `book_id`, que para Libros con ISBN equivale a comprobar por `isbn13`.

### AD-7 — Forma de la Biblioteca y dueño del progreso

- **Binds:** FR-9 a FR-11, FR-15, FR-16, FR-18, FR-26 a FR-28
- **Prevents:** un Libro duplicado en la Biblioteca, un Estado expresado de dos maneras, o el progreso con dos dueños.
- **Rule:**
  - `user_books`: una fila por (`user_id`, `book_id`), con id determinista (AD-4).
  - El Estado es un texto de esta lista exacta: `want`, `own`, `reading`, `read`, `abandoned`. Las etiquetas en español viven solo en i18n.
  - Prestado, calificación, reseña, fechas de lectura y progreso (`current_page`, `progress_percent`) son columnas de `user_books`. Es el único lugar del progreso.
  - Terminar una Sesión de lectura actualiza el progreso de `user_books` en la misma transacción. La sesión guarda `end_page` solo como registro.
  - Listas: `lists` + `list_books` (`list_id`, `user_book_id`). Pertenecer a una Lista no cambia el Estado.

### AD-8 — La Sesión de lectura activa se guarda como marcas de tiempo

- **Binds:** FR-15, FR-16, FR-21, FR-22, UJ-2
- **Prevents:** temporizadores que se reinician al cerrar la app, y app, widget y Live Activity contando distinto.
- **Rule:**
  - Una sesión activa es una fila de `reading_sessions` con `started_at` y `ended_at` nulo; las pausas se guardan en `paused_ranges`. La fila es editable hasta que se termina; después solo se puede borrar.
  - El tiempo transcurrido siempre se calcula desde esas marcas, nunca se acumula en memoria.
  - Máximo una sesión activa por Lector. Si al sincronizar aparecen dos, `src/domain` cierra la más antigua en el momento de su última actividad.
  - Al iniciar se guardan `local_date` y `tz` (zona horaria del dispositivo en ese momento).
  - Widget y Live Activity no escriben en la base: envían intenciones (pausar, terminar) que la app ejecuta.

### AD-9 — Estadísticas y Racha se calculan, no se guardan

- **Binds:** FR-19, FR-20, FR-22
- **Prevents:** dos cálculos de Racha distintos, o una Racha que cambia hacia atrás al cambiar de zona horaria.
- **Rule:**
  - Racha, ritmo, totales y avance de Metas se calculan con funciones puras de `src/domain/stats.ts` desde `reading_sessions` y `user_books`. Ninguna tabla guarda estos valores.
  - Una sesión cuenta para la Racha en su `local_date` si su duración activa (sin pausas) es de 60 segundos o más.

### AD-10 — Enlaces de librería desde datos, sin precios

- **Binds:** FR-13, FR-14; SM-1
- **Prevents:** URLs de librerías escritas a mano en la app y clics medidos de formas distintas.
- **Rule:** los Enlaces se construyen desde `stores` (`country`, `search_url_template` con las variables `{isbn}` o `{query}`, `affiliate_params`, `sort_order`, `active`). Cada toque registra el evento `store_link_tapped` con `store_id` y `book_id`. La app no muestra precios ni disponibilidad.

### AD-11 — Autenticación, consentimiento y borrado de cuenta

- **Binds:** FR-1, FR-2, FR-3; NFR-5
- **Prevents:** cuentas sin consentimiento demostrable, borrados parciales y datos que reviven tras borrar la cuenta.
- **Rule:**
  - Supabase Auth con Apple (nativo en iOS; OAuth web en Android) y Google (SDK nativo) en ambas plataformas.
  - En iOS, al iniciar sesión con Apple, la app envía el `authorizationCode` a la Edge Function `apple-token-exchange`, que guarda el refresh token en `apple_tokens`.
  - El consentimiento se registra en línea con la Edge Function `accept-consent`, que crea `consents` y `profiles` (ambos con FK a `auth.users`). Sin consentimiento registrado, la app no pasa del onboarding.
  - Borrar la cuenta: la app detiene el sync, intenta vaciar el outbox y llama a `delete-account`. La función revoca el token de Apple si existe (la falla del revoke no detiene el borrado), pone `created_by = null` en sus Libros comunitarios y elimina el usuario de Auth (las tablas del Lector se borran en cascada).
  - Si `sync_push` recibe un usuario inexistente, responde `account_deleted` y la app borra su base local.
  - Cada usuario tiene su propio archivo SQLite (nombrado por `uid`). La sesión de Supabase se guarda en `expo-secure-store`, separada de SQLite.
  - En web, Google y Apple usan el flujo OAuth de Supabase con PKCE y redirección a la misma URL web; no hay SDK nativo ni `apple-token-exchange` (solo aplica a iPhone). La sesión de Supabase se guarda en `localStorage` del navegador. La base local de cada usuario vive en OPFS, nombrada por `uid`.
  - Web usa una sola pestaña activa: si otra pestaña ya tiene la base abierta, la nueva muestra un aviso y no escribe.
  - Navegadores sin `crossOriginIsolated` (Safari/WebKit, que incluye todos los de iPad y iPhone): la web funciona **solo con conexión**. `src/data` usa una variante de repositorios que lee y escribe directo en Supabase (escrituras por `sync_push`, lecturas con RLS) y no abre SQLite; la UI muestra un aviso discreto de "sin modo sin conexión en este navegador". Las features no ven la diferencia. Decisión del fundador del 2026-12-29.

### AD-12 — Esquema, versiones y release

- **Binds:** todas las tablas; NFR-1
- **Prevents:** esquemas distintos entre dev, prod y SQLite, y apps instaladas que se rompen con una migración nueva.
- **Rule:**
  - Postgres cambia solo con `supabase/migrations/`. SQLite cambia solo con migraciones numeradas en `src/data/db/migrations/` (`PRAGMA user_version`). Un cambio en una tabla sincronizada toca ambos en el mismo commit.
  - Migraciones de Postgres solo aditivas (expand/contract): una columna o tabla se elimina solo cuando `app_config.min_supported_version` ya excluye a las apps que la usan.
  - `sync_push` recibe `schema_version`. Una app por debajo de `min_supported_version` muestra una pantalla de actualización obligatoria.
  - Actualizaciones OTA con EAS Update; `runtimeVersion` = versión de la app `[ASSUMPTION]`.
  - La web se publica como sitio estático (`expo export -p web`, `web.output: "static"`) en Cloudflare Pages, con los encabezados `Cross-Origin-Embedder-Policy: credentialless` y `Cross-Origin-Opener-Policy: same-origin`. La web siempre sirve la última versión; `min_supported_version` aplica solo a iPhone y Android.
  - Publicación actual (decisión del fundador, 2026-12-29): GitHub Pages en `https://ydelriov.github.io/library/` mediante `.github/workflows/deploy-web.yml`, con la subruta en `EXPO_PUBLIC_BASE_URL`. GitHub Pages no admite encabezados propios, así que ahí ningún navegador queda aislado y la web funciona solo con conexión (ver AD-11). Cloudflare Pages queda como opción para tener modo sin conexión en Chrome, Edge y Firefox.

### AD-13 — Claves y secretos

- **Binds:** todas las capas
- **Prevents:** claves secretas en la app y uso de claves de Supabase que dejan de funcionar.
- **Rule:**
  - La app usa solo la clave **publishable** de Supabase (`sb_publishable_…`), la URL del proyecto y la clave pública de PostHog, vía `EXPO_PUBLIC_*`.
  - La clave **secret** de Supabase, la clave de Google Books y la clave `.p8` de Apple viven solo como secretos de Edge Functions (`supabase secrets set`). Nunca en el repositorio.
  - Las Edge Functions validan el JWT del usuario en código.
  - No se usan las claves heredadas `anon` / `service_role`.

### AD-14 — Analítica y errores sin datos personales

- **Binds:** SM-1 a SM-6; NFR-5
- **Prevents:** eventos con nombres inconsistentes o con datos personales.
- **Rule:**
  - Todos los eventos se declaran en `src/data/analytics/events.ts` (nombre `snake_case` + propiedades tipadas) y se envían solo por ese módulo.
  - Errores y salud del sync (`sync_failed`, `outbox_dead_added`) se reportan por la captura de excepciones de PostHog.
  - Nunca se envían títulos, notas, reseñas, nombres de Prestado ni correos; solo ids y códigos.

### AD-15 — Importación por lotes

- **Binds:** FR-26, FR-27
- **Prevents:** miles de llamadas al Catálogo, un outbox gigante y la cola de moderación inundada.
- **Rule:**
  - La importación agrupa ISBN en lotes de hasta 50 hacia `catalog-lookup`.
  - Las filas se crean con ids deterministas (AD-4); importar dos veces el mismo archivo no duplica.
  - Las fechas de lectura van a `user_books`; la importación nunca crea `reading_sessions`.
  - Sin coincidencia, el Libro se crea como `private` (AD-6).

### AD-16 — Contenido de Descubrir

- **Binds:** FR-25, FR-29 a FR-32; NFR-5
- **Prevents:** una pantalla de administración construida sin necesidad, conteos que revelan quién guardó un Libro, y contenido de Descubrir guardado a medias en SQLite.
- **Rule:**
  - Tablas `curated_lists`, `curated_list_books` y `store_news` (con `country`, `published_at`, `active`): solo lectura para clientes (AD-5); las escribe el fundador desde el panel de Supabase con la clave secret. Una lista o noticia sin `published_at` o con `active = false` no se ve.
  - `popular_books` (vista materializada o tabla) por `country`, con `book_id` y `range_label`, calculada por una tarea programada diaria desde `user_books` (Estados `want` y `reading`) con umbral de 10 Lectores distintos. Nunca expone `user_id` ni conteos exactos; solo la etiqueta de rango.
  - Descubrir se lee **en línea** vía `src/data` (no baja a SQLite), igual que el Catálogo; sin conexión muestra el aviso.
  - `store_news` no muestra precios ni descuentos y no genera notificaciones (SM-C1).

## Consistency Conventions

| Concern | Convention |
| --- | --- |
| Nombres | Tablas y columnas `snake_case` plural en Postgres y SQLite; tipos TS `PascalCase`; campos TS `camelCase`. La conversión ocurre solo en `src/data`. Componentes `PascalCase.tsx`, el resto `kebab-case.ts` |
| Vocabulario | Glosario del PRD. En código, inglés: `Reader`, `Book`, `UserBook`, `List`, `ReadingSession`, `Store`, `Goal` |
| Fechas | `timestamptz` en Postgres; ISO 8601 UTC en SQLite y TS. El día de Racha es `local_date` de la sesión |
| Columnas comunes | Toda tabla del Lector: `id`, `user_id`, `created_at`, `client_updated_at`, `field_clock`, `server_seq`, `deleted_at` |
| Acceso a SQLite | SQL directo con `expo-sqlite`, sin ORM. Repositorios tipados en `src/data/repositories`. Hooks de lectura en `src/data/hooks` que se refrescan con un bus de cambios por tabla, emitido tras cada escritura y cada bajada. Ninguna otra librería de caché en las features |
| Errores | `src/data` devuelve `Result<T, AppError>` y no lanza excepciones a las features. `AppError.code` es estable y la UI lo traduce con i18n |
| Textos | Toda cadena visible pasa por i18n (`es-CO` por defecto) |
| Accesibilidad | Todo control interactivo tiene etiqueta accesible; los textos respetan el tamaño de letra del sistema (NFR-7) |
| Diferencias por plataforma | Solo en archivos `*.web.ts`/`*.native.ts` dentro de `src/data` (y `src/ui` si es visual); nunca `Platform.OS` repartido por las features |
| Pruebas | `src/domain` y el motor de sync con pruebas unitarias obligatorias; RLS y `sync_push` con pruebas SQL en `supabase/tests/` |

## Stack

Verificado en npm el 2026-12-15. Instalar con `npx expo install` para respetar las versiones de SDK 58.

| Name | Version |
| --- | --- |
| Expo SDK (`expo`) | 58.1.x |
| React Native | 0.88.2 |
| React | 19.3.0 |
| TypeScript | ~6.0.3 |
| Expo Router | ~58.1 |
| expo-sqlite | ~58.0 |
| expo-camera (escáner EAN-13) | ~58.0 |
| expo-apple-authentication | ~58.0.3 |
| expo-crypto | ~58.0.9 |
| expo-secure-store | ~58.0 |
| uuid (v5 y v7) | 14.0.3 |
| @react-native-google-signin/google-signin | 17.0.0 |
| @supabase/supabase-js | 2.120.0 |
| @supabase/server (Edge Functions) | 1.10.0 |
| expo-text-extractor (OCR, H3) | 2.0.x — compatibilidad con SDK 58 por confirmar en H3 |
| expo-widgets (widget y Live Activity, H3) | ~58.0 — madurez por confirmar en H3 |
| posthog-react-native | 5.2.x |
| Supabase (Postgres 17, Auth, Edge Functions, Storage) | plataforma gestionada |
| EAS Build / Submit / Update | plan gratuito hasta abrir a probadores |
| react-native-web, react-dom | ya instalados (vienen con la plantilla) |
| GitHub Pages (hosting web actual) y Cloudflare Pages (opción con COOP/COEP) | plan gratuito |

Todo módulo nativo exige development build; Expo Go no es un objetivo soportado. SDK 59 se evalúa después de H1.

## Structural Seed

```mermaid
flowchart LR
  subgraph Telefono[Teléfono iOS / Android]
    UI[app/ + src/features] --> Hooks[src/data hooks]
    Hooks --> SQLite[(SQLite por usuario)]
    UI --> Repo[src/data repositorios]
    Repo --> SQLite
    Repo --> Outbox[(outbox)]
    Sync[src/data/sync] --> Outbox
    Sync --> SQLite
  end
  Sync -->|RPC sync_push / pull por server_seq| PG[(Supabase Postgres + RLS)]
  Repo -->|login| Auth[Supabase Auth]
  Repo --> EF[Edge Functions: catalog-lookup, book-submit, accept-consent, apple-token-exchange, delete-account]
  EF --> PG
  EF --> GB[Google Books API]
  EF --> OL[Open Library]
  EF --> Apple[Apple token / revoke]
  UI -->|abrir enlace| Lib[Web de Librerías]
  UI --> PH[PostHog]
  Admin[Fundador: panel Supabase] -->|clave secret| PG
```

```mermaid
erDiagram
  auth_users ||--|| profiles : tiene
  auth_users ||--o{ consents : acepta
  auth_users ||--o| apple_tokens : guarda
  profiles ||--o{ user_books : tiene
  books ||--o{ user_books : referenciado
  profiles ||--o{ lists : crea
  lists ||--o{ list_books : contiene
  user_books ||--o{ list_books : aparece
  user_books ||--o{ reading_sessions : registra
  user_books ||--o{ notes : tiene
  user_books ||--o{ quotes : tiene
  profiles ||--o{ goals : define
  profiles ||--o{ author_follows : sigue
  authors ||--o{ author_follows : seguido
  books ||--o{ book_authors : escrito_por
  authors ||--o{ book_authors : escribe
  books ||--o{ reports : reportado
```

```text
library/
  app/                     # rutas Expo Router y composición de pantallas
  src/
    features/              # library, add-book, book-detail, lists, reading, stats, stores, auth, onboarding, profile, import-export, authors
    ui/                    # componentes visuales compartidos, tema
    domain/                # ids, isbn, status, stats, tipos
    data/
      db/                  # cliente SQLite, cola de escritura, migrations/
      repositories/
      hooks/
      sync/                # outbox, sync_push, pull por server_seq
      supabase/            # cliente y llamadas a Edge Functions
      analytics/           # events.ts + cliente PostHog
    i18n/
  supabase/
    migrations/
    functions/             # catalog-lookup, book-submit, accept-consent, apple-token-exchange, delete-account, _shared/
    tests/
  _bmad-output/            # PRD, arquitectura, historias
```

## Operación

| Tema | Decisión |
| --- | --- |
| Entornos | `dev` y `prod` en proyectos Supabase separados, ambos en plan gratuito. `prod` pasa a Pro solo cuando superar límites o la pausa por inactividad lo exija |
| Builds | EAS con perfiles `development`, `preview` (APK interno / TestFlight) y `production` |
| Migraciones | Se aplican primero a `dev`, luego a `prod` con `supabase db push`, siempre antes de publicar la versión de la app que las usa |
| Secretos | Edge Functions: `supabase secrets set`. Local: `.env.local` fuera de git |
| Backups | Mientras `prod` esté en plan gratuito: `pg_dump` semanal programado (GitHub Actions) a almacenamiento privado del fundador. Con Pro: backups diarios incluidos |
| Monitoreo | Captura de errores y eventos de salud del sync en PostHog (AD-14); alertas de uso de cuota en Supabase |
| Tareas periódicas | Rotar el client secret de Apple para OAuth cada 6 meses (Android). Revisar la cola de moderación semanalmente |
| Configuración de Apple | Services ID primero en los Client IDs del proveedor Apple, en `dev` y `prod`; URL de redirección del deep link registrada |
| Web | Proyectos de Cloudflare Pages `dev` (vista previa por rama) y `prod`; URLs web registradas en las Redirect URLs de Supabase y en el Services ID de Apple |

**Costo:** USD 0 al mes en infraestructura; Supabase, EAS, PostHog y Google Books en plan gratuito. Riesgo aceptado: un proyecto gratuito de Supabase se pausa tras 7 días de baja actividad; con Lectores activos no ocurre, y si ocurre se restaura desde el panel.

## Capability → Architecture Map

| Capability / Area | Lives in | Governed by |
| --- | --- | --- |
| FR-1 a FR-3 cuenta y consentimiento | `features/auth`, `features/onboarding`, Edge Fns `accept-consent`, `apple-token-exchange`, `delete-account` | AD-11, AD-13 |
| FR-4, FR-5 escanear y buscar | `features/add-book`, Edge Fn `catalog-lookup` | AD-6, AD-4 |
| FR-6 a FR-8 Libros comunitarios y moderación | `features/add-book`, Edge Fn `book-submit`, tablas `books`, `reports`, panel Supabase | AD-5, AD-6 |
| FR-9 a FR-12 Biblioteca, Listas, Ficha | `features/library`, `features/lists`, `app/` (Ficha compuesta) | AD-1 a AD-4, AD-7 |
| FR-13, FR-14 Dónde comprarlo | `features/stores`, tabla `stores` | AD-10, AD-14 |
| FR-15 a FR-20 registro de lectura | `features/reading`, `features/stats`, `domain/stats` | AD-7, AD-8, AD-9 |
| FR-21, FR-22 Live Activity y widget | `expo-widgets` (H3) | AD-8, AD-9 |
| FR-23 cita con cámara | `features/reading` + OCR (H3) | AD-2 |
| FR-24, FR-25 autores y avisos | `features/authors`, `catalog-lookup` (H3) | AD-6 |
| FR-26 a FR-28 importar y exportar | `features/import-export` | AD-6, AD-15 |
| FR-29 a FR-32 Descubrir | `features/discover`, tablas `curated_lists`, `curated_list_books`, `store_news`, `popular_books`, tarea programada diaria, panel Supabase (H3) | AD-1, AD-5, AD-16 |
| NFR-2 sin conexión | `data/sync`, `data/db` | AD-1 a AD-4 |
| NFR-5 privacidad | RLS, Edge Functions, analítica | AD-5, AD-13, AD-14 |

## Deferred

- **Cómo comparten datos el widget y la Live Activity con la app** (App Group / almacenamiento compartido): H3. AD-8 y AD-9 ya fijan qué datos y quién escribe. En Android no hay Live Activity; FR-21 aplica solo a iOS.
- **Notificaciones push para FR-25:** H3; depende de la pregunta abierta P-3 del PRD.
- **Librería de OCR definitiva:** se confirma en H3.
- **Vincular cuentas Apple y Google del mismo Lector:** después del MVP; hasta entonces son cuentas distintas.
- **Portadas subidas por Lectores (Storage):** ruta, tamaño y moderación se fijan en la historia de FR-6.
- **Cobertura del Catálogo para ISBN colombianos:** depende de P-2; `catalog-lookup` aísla el cambio de fuentes.
- **Pantalla interna de moderación:** el MVP usa el panel de Supabase.
- **CI más allá de EAS:** al abrir a probadores.
- **Sistema de diseño y navegación detallada:** `bmad-ux`.
- **Inglés:** i18n preparado; traducción posterior al MVP.
- **Notificaciones web (push) y PWA instalable:** después del MVP.
