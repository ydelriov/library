---
name: 'App de biblioteca y lectura'
type: architecture-spine
purpose: build-substrate
altitude: feature
paradigm: 'local-first con outbox + módulos por feature (feature-sliced) sobre capas app → features → data → domain'
scope: 'MVP completo (hitos H1–H4) de la app móvil iOS + Android y su backend Supabase'
status: draft
created: '2026-12-15'
updated: '2026-12-15'
binds: [FR-1..FR-28, NFR-1..NFR-8, UJ-1, UJ-2, UJ-3]
sources:
  - _bmad-output/planning-artifacts/prds/prd-library-2026-10-22/prd.md
  - _bmad-output/planning-artifacts/prds/prd-library-2026-10-22/addendum.md
companions: []
---

# Architecture Spine — App de biblioteca y lectura

## Design Paradigm

**Local-first con outbox.** La base SQLite del teléfono es la fuente de lectura de toda la UI; cada escritura del Lector se guarda localmente y se encola en un outbox; un único motor de sincronización sube y baja cambios con Supabase.

**Módulos por feature** sobre cuatro capas con dependencia en un solo sentido:

| Capa | Directorio | Contiene |
| --- | --- | --- |
| app | `app/` | Rutas de Expo Router: solo composición de pantallas y navegación |
| features | `src/features/<feature>/` | Componentes, hooks y lógica de presentación de una feature |
| data | `src/data/` | SQLite, repositorios, motor de sync, cliente Supabase, clientes de Edge Functions, analítica |
| domain | `src/domain/` | Tipos y reglas puras en TypeScript (Estados, Racha, ISBN, estadísticas). Sin dependencias de React, Expo ni Supabase |

```mermaid
flowchart LR
  app[app/ rutas] --> features[src/features/*]
  features --> data[src/data]
  features --> domain[src/domain]
  data --> domain
  ui[src/ui componentes compartidos] --> domain
  features --> ui
  app --> ui
```

Una feature no importa de otra feature; lo compartido sube a `src/ui` (visual) o `src/domain` (reglas).

## Invariants & Rules

### AD-1 — La UI lee solo de la base local

- **Binds:** todas las FR con datos del Lector; NFR-2
- **Prevents:** pantallas que leen de Supabase y otras de SQLite, mostrando datos distintos o rompiéndose sin conexión.
- **Rule:** las features leen Biblioteca, Listas, Sesiones, notas, citas, Metas y perfil exclusivamente mediante repositorios de `src/data` que consultan SQLite. Solo tres caminos tocan la red desde una feature, siempre a través de `src/data`: autenticación, búsqueda/escaneo de Catálogo (AD-6) y borrado de cuenta (AD-11).

### AD-2 — Toda escritura del Lector pasa por el outbox

- **Binds:** FR-6, FR-9 a FR-11, FR-15 a FR-19, FR-24, FR-26, FR-27; NFR-2
- **Prevents:** escrituras directas a Supabase que se pierden sin conexión o que el motor de sync luego sobrescribe.
- **Rule:** cada escritura es una transacción SQLite que modifica la fila y agrega una entrada al outbox (`table`, `row_id`, `op`, `payload`, `queued_at`). Solo el motor de sync (`src/data/sync`) llama a Supabase para datos del Lector. Las features nunca escriben en Supabase.

### AD-3 — Reglas de conflicto y borrado

- **Binds:** NFR-2, FR-1, FR-15
- **Prevents:** dos dispositivos o dos módulos que resuelven conflictos distinto y pierden datos.
- **Rule:**
  - Gana la escritura con `updated_at` más reciente, por fila completa (last-write-wins).
  - `reading_sessions` es solo de agregar: una sesión terminada no se edita; corregirla crea otra o la borra.
  - Los borrados son lógicos: `deleted_at` no nulo; nadie borra físicamente filas del Lector salvo AD-11.
  - Bajada: por tabla, filas con `updated_at` mayor al último cursor guardado.
  - Cerrar sesión: el motor intenta vaciar el outbox; si quedan entradas, la UI exige confirmación explícita antes de borrar la base local.

### AD-4 — Identificadores generados en el cliente

- **Binds:** todas las tablas del Lector
- **Prevents:** choques de id entre filas creadas sin conexión y filas del servidor.
- **Rule:** toda fila del Lector se crea con un UUID v7 generado en el cliente, que es su clave primaria en SQLite y en Postgres. Postgres no genera ids para esas tablas.

### AD-5 — Propiedad de los datos y seguridad por fila

- **Binds:** NFR-5, FR-6, FR-7, FR-8, FR-14
- **Prevents:** un Lector que lee o modifica datos ajenos, o que aprueba su propio Libro comunitario.
- **Rule:**
  - Toda tabla del Lector tiene `user_id` y política RLS `user_id = auth.uid()` para leer y escribir.
  - `books`: lectura de filas `moderation_status = 'approved'` o con `created_by = auth.uid()`. El cliente solo puede insertar con `moderation_status = 'pending'`. Cambiar `moderation_status` solo es posible con la service role (panel de Supabase o Edge Function de admin).
  - `stores`: solo lectura para clientes.
  - `reports`: el cliente solo inserta; nunca lee reportes ajenos.

### AD-6 — Acceso al Catálogo por una sola Edge Function

- **Binds:** FR-4, FR-5, FR-24, FR-25; NFR-3
- **Prevents:** claves de Google Books dentro de la app, cuotas agotadas por clientes y Libros duplicados con formatos de ISBN distintos.
- **Rule:**
  - La app nunca llama a Google Books ni a Open Library: llama a la Edge Function `catalog-lookup` (por ISBN o texto).
  - La función consulta `books`, luego las fuentes externas, y guarda los resultados en `books` antes de responder.
  - La identidad de un Libro es su ISBN-13 normalizado (ISBN-10 convertido, sin guiones). La normalización vive en `src/domain/isbn.ts` y su gemela en `supabase/functions/_shared/isbn.ts`, con los mismos casos de prueba.

### AD-7 — Forma de la Biblioteca

- **Binds:** FR-9, FR-10, FR-11, FR-18, FR-26 a FR-28
- **Prevents:** un Libro duplicado en la Biblioteca o un Estado expresado de dos maneras.
- **Rule:**
  - `user_books` tiene una fila por (`user_id`, `book_id`), con índice único.
  - El Estado es un texto de esta lista exacta: `want`, `own`, `reading`, `read`, `abandoned`. Las etiquetas en español viven solo en i18n.
  - Prestado, calificación y reseña son columnas de `user_books`.
  - Las Listas son `lists` + `list_books` (`list_id`, `user_book_id`). Pertenecer a una Lista no cambia el Estado.

### AD-8 — La Sesión de lectura activa se guarda como marcas de tiempo

- **Binds:** FR-15, FR-16, FR-21, UJ-2
- **Prevents:** temporizadores que se reinician al cerrar la app o que la Live Activity y la app cuentan distinto.
- **Rule:** una sesión activa es una fila de `reading_sessions` con `started_at` y `ended_at` nulo; las pausas se guardan como intervalos (`paused_ranges`). El tiempo transcurrido siempre se calcula desde esas marcas, nunca se acumula en memoria. Máximo una sesión activa por Lector (índice único parcial).

### AD-9 — Estadísticas y Racha se calculan, no se guardan

- **Binds:** FR-19, FR-20, FR-22
- **Prevents:** dos cálculos de Racha distintos (servidor y cliente, o app y widget).
- **Rule:** Racha, ritmo, totales y avance de Metas se calculan con funciones puras de `src/domain/stats.ts` a partir de `reading_sessions` y `user_books`, usando la zona horaria guardada en `profiles.timezone`. Ninguna tabla guarda estos valores derivados.

### AD-10 — Enlaces de librería desde datos, sin precios

- **Binds:** FR-13, FR-14; SM-1
- **Prevents:** URLs de librerías escritas a mano en la app y clics que no se miden igual.
- **Rule:** los Enlaces se construyen desde `stores` (`country`, `search_url_template` con `{isbn}` o `{query}`, `affiliate_params`, `sort_order`, `active`). Cada toque registra el evento `store_link_tapped` con `store_id` y `book_id`. La app no muestra precios ni disponibilidad.

### AD-11 — Autenticación, consentimiento y borrado de cuenta

- **Binds:** FR-1, FR-2, FR-3
- **Prevents:** cuentas sin consentimiento registrado o borrados parciales.
- **Rule:**
  - Supabase Auth con dos proveedores en ambas plataformas: Apple (nativo en iOS, OAuth web en Android) y Google (SDK nativo).
  - La fila en `consents` (versión de política, fecha) se crea antes que `profiles`; sin ella, la app no pasa del onboarding.
  - El borrado de cuenta lo hace solo la Edge Function `delete-account` con service role: borra todas las filas del Lector, desvincula sus Libros comunitarios (`created_by = null`), revoca el token de Apple y elimina el usuario de Auth. La app luego borra su SQLite.

### AD-12 — Esquema solo por migraciones

- **Binds:** todas las tablas
- **Prevents:** diferencias entre el esquema de desarrollo, producción y la base local.
- **Rule:** el esquema de Postgres cambia solo con archivos en `supabase/migrations/`. El esquema SQLite local cambia solo con migraciones numeradas en `src/data/db/migrations/`. Cada cambio de una tabla sincronizada toca ambos en el mismo commit.

### AD-13 — Analítica sin datos personales

- **Binds:** SM-1 a SM-6
- **Prevents:** eventos con nombres inconsistentes o con datos personales.
- **Rule:** todos los eventos se declaran en `src/data/analytics/events.ts` (nombre en `snake_case` + propiedades tipadas) y se envían solo por ese módulo. Nunca se envían títulos, notas, reseñas, nombres de Prestado ni correos; solo ids.

## Consistency Conventions

| Concern | Convention |
| --- | --- |
| Nombres | Tablas y columnas `snake_case` plural en Postgres y SQLite; tipos TS `PascalCase`; campos TS `camelCase`. La conversión snake↔camel ocurre solo en `src/data`. Archivos de componentes `PascalCase.tsx`, el resto `kebab-case.ts` |
| Vocabulario | Términos del Glosario del PRD. En código, inglés: `Reader`, `Book`, `UserBook`, `List`, `ReadingSession`, `Store`, `Goal` |
| Fechas | `timestamptz` en Postgres; ISO 8601 UTC en SQLite y TS. "Día" de Racha y Metas siempre en `profiles.timezone` |
| Columnas comunes | Toda tabla del Lector: `id`, `user_id`, `created_at`, `updated_at`, `deleted_at` |
| Errores | Los repositorios y clientes de `src/data` devuelven `Result<T, AppError>`; no lanzan excepciones a las features. `AppError` tiene `code` estable y la UI traduce el código con i18n |
| Textos | Toda cadena visible pasa por i18n (`es-CO` por defecto); ningún texto escrito directamente en componentes |
| Configuración | `app.config.ts` + variables `EXPO_PUBLIC_*` solo para valores públicos (URL y anon key de Supabase, clave pública de PostHog). Ninguna otra clave en la app |
| Pruebas | `src/domain` con pruebas unitarias obligatorias; políticas RLS con pruebas SQL en `supabase/tests/` |

## Stack

Verificado en npm el 2026-12-15.

| Name | Version |
| --- | --- |
| Expo SDK (`expo`) | 58.1.x |
| React Native | 0.88.2 |
| React | 19.3.0 |
| TypeScript | ~6.0 |
| Expo Router | ~58.1 |
| expo-sqlite | 58.0.x |
| expo-camera (escáner EAN-13) | 58.0.x |
| expo-apple-authentication | 58.0.x |
| @react-native-google-signin/google-signin | 17.0.x |
| @supabase/supabase-js | 2.x `[ASSUMPTION: fijar versión al crear el proyecto]` |
| expo-text-extractor (OCR, H3) | 2.0.x |
| expo-widgets (widget y Live Activity, H3) | 58.0.x |
| posthog-react-native | 5.2.x |
| Supabase (Postgres, Auth, Edge Functions, Storage) | plataforma gestionada; dos proyectos: `dev` y `prod` |
| EAS Build / Submit | plan gratuito hasta abrir a probadores |

Todo módulo nativo exige development build; Expo Go no es un objetivo soportado.

## Structural Seed

```mermaid
flowchart LR
  subgraph Telefono[Teléfono iOS / Android]
    UI[app/ + src/features] --> Repo[src/data repositorios]
    Repo --> SQLite[(SQLite local)]
    Repo --> Outbox[(outbox)]
    Sync[src/data/sync] --> Outbox
    Sync --> SQLite
  end
  Sync -->|REST + JWT| PG[(Supabase Postgres + RLS)]
  UI -->|login| Auth[Supabase Auth]
  Repo -->|buscar / escanear| Cat[Edge Fn catalog-lookup]
  Repo -->|borrar cuenta| Del[Edge Fn delete-account]
  Cat --> PG
  Cat --> GB[Google Books API]
  Cat --> OL[Open Library]
  Del --> PG
  Del --> Apple[Apple revoke]
  UI -->|abrir enlace| Lib[Web de Librerías]
  UI --> PH[PostHog]
  Admin[Fundador: panel Supabase] -->|service role| PG
```

```mermaid
erDiagram
  profiles ||--o{ consents : acepta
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
  books }o--o{ authors : escrito_por
  books ||--o{ reports : reportado
```

```text
library/
  app/                     # rutas Expo Router (tabs: biblioteca, leyendo, perfil)
  src/
    features/              # library, add-book, book-detail, lists, reading, stats, stores, auth, onboarding, profile, import-export
    ui/                    # componentes visuales compartidos, tema
    domain/                # isbn, status, stats, streak, tipos
    data/
      db/                  # cliente SQLite + migrations/
      repositories/
      sync/                # motor outbox + pull
      supabase/            # cliente y llamadas a Edge Functions
      analytics/           # events.ts + cliente PostHog
    i18n/
  supabase/
    migrations/
    functions/             # catalog-lookup, delete-account, _shared/
    tests/                 # pruebas de RLS
  _bmad-output/            # PRD, arquitectura, historias
```

**Entornos:** `dev` (proyecto Supabase gratis, builds de desarrollo) y `prod` (proyecto Supabase gratis, pasa a Pro antes del lanzamiento para evitar la pausa por inactividad). Builds con EAS; perfiles `development`, `preview` (APK interno / TestFlight) y `production`.

## Capability → Architecture Map

| Capability / Area | Lives in | Governed by |
| --- | --- | --- |
| FR-1 a FR-3 cuenta y consentimiento | `features/auth`, `features/onboarding`, Edge Fn `delete-account` | AD-11, AD-3 |
| FR-4, FR-5 escanear y buscar | `features/add-book`, Edge Fn `catalog-lookup` | AD-6 |
| FR-6 a FR-8 Libros comunitarios y moderación | `features/add-book`, tablas `books`, `reports`, panel Supabase | AD-5, AD-2 |
| FR-9 a FR-12 Biblioteca, Listas, Ficha | `features/library`, `features/lists`, `features/book-detail` | AD-1, AD-2, AD-7 |
| FR-13, FR-14 Dónde comprarlo | `features/stores`, tabla `stores` | AD-10, AD-13 |
| FR-15 a FR-20 registro de lectura | `features/reading`, `features/stats`, `domain/stats` | AD-8, AD-9, AD-3 |
| FR-21, FR-22 Live Activity y widget | `expo-widgets` (H3) | AD-8, AD-9 |
| FR-23 cita con cámara | `features/reading` + `expo-text-extractor` (H3) | AD-2 |
| FR-24, FR-25 autores y avisos | `features/authors`, `catalog-lookup` (H3) | AD-6 |
| FR-26 a FR-28 importar y exportar | `features/import-export` | AD-2, AD-6, AD-7 |
| NFR-2 sin conexión | `data/sync` | AD-1 a AD-4 |
| NFR-5 privacidad | RLS + analítica | AD-5, AD-13 |

## Deferred

- **Cómo comparte datos el widget y la Live Activity con la app** (App Group / almacenamiento compartido): se decide en H3; AD-8 y AD-9 ya fijan qué datos y cómo se calculan.
- **Servicio de notificaciones push para FR-25:** H3, y depende de la pregunta abierta P-3 del PRD.
- **Librería de OCR definitiva:** `expo-text-extractor` es la semilla; se confirma en H3.
- **Pantalla interna de moderación:** el MVP usa el panel de Supabase; una pantalla propia solo si el volumen lo pide.
- **Caché de Catálogo cuando Google Books no cubre ISBN colombianos:** depende de P-2; `catalog-lookup` aísla el cambio.
- **CI/CD más allá de EAS:** se decide al abrir a probadores.
- **Sistema de diseño y navegación detallada:** lo define `bmad-ux`.
- **Inglés:** i18n queda preparado; la traducción es posterior al MVP.
