---
title: 'Historia 1.7: Base local por Lector'
type: feature
created: '2026-12-29'
status: done
baseline_revision: d20b1dd240167dc4ed001dfc06722677b96b021a
review_loop_iteration: 0
followup_review_recommended: false
context:
- '{project-root}/_bmad-output/implementation-artifacts/epic-1-context.md'
warnings:
- oversized
deferred:
- summary: Refrescar el perfil local desde Supabase (borrado o país cambiado en otro dispositivo).
  evidence: Con fila local, la app no vuelve a preguntar a Supabase; lo resuelve la bajada del sync de la Épica 2.
  location: src/data/db/session-database.ts
  severity: medium
- summary: Verificar la base local en iPhone, Android, Firefox y Safari reales.
  evidence: Solo se probó con node:sqlite en Jest y Chromium; los teléfonos necesitan un development build nuevo por expo-sqlite.
  location: src/data/db/open-database.ts
  severity: medium
- summary: Pruebas directas de open-database.web.ts (espera del bloqueo, ausencia de Web Locks).
  evidence: Cubierto solo indirectamente por la prueba de humo en Chromium.
  location: src/data/db/open-database.web.ts
  severity: low
---

<intent-contract>

## Intent

**Problem:** La app no tiene base local: Perfil y el estado del onboarding dependen de la red (con una marca por `uid` como parche), y no existe la base SQLite por Lector sobre la que la Épica 2 construye la Biblioteca sin conexión.

**Approach:** Abrir una base SQLite por `uid` (archivo en el teléfono; OPFS en navegadores aislados), aplicarle migraciones numeradas con `PRAGMA user_version`, guardar ahí el perfil del Lector traído de Supabase y que Perfil lo lea con un hook de `src/data/hooks`. En navegadores sin `crossOriginIsolated` (Safari/WebKit y la web en GitHub Pages) no se abre SQLite: la misma interfaz lee el perfil directo de Supabase y se muestra un aviso discreto "sin modo sin conexión en este navegador". En web aislada, una sola pestaña puede usar la base.

## Boundaries & Constraints

**Always:** las features no ven la diferencia entre base local y modo solo en línea (misma interfaz en `src/data`); todo devuelve `Result<T, AppError>` y nunca lanza a las features; conversión `snake_case` ↔ `camelCase` solo en `src/data`; un archivo por `uid` y nunca se abre el de otro Lector; migraciones SQLite solo en `src/data/db/migrations/`, numeradas; hooks de lectura que se refrescan con un bus de cambios por tabla; iPhone, Android y web.

**Decisiones del fundador:** navegadores sin `crossOriginIsolated` funcionan solo con conexión (AD-11, 2026-12-29). El proyecto Supabase `dev` existe; esta historia no cambia Postgres.

**Never:** outbox, cola de escritura ni sync (Épica 2); borrar la base local al cerrar sesión (Historia 2.5); escribir en Supabase desde el cliente; ORM; usar la organización Supabase institucional.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Primera apertura | Lector A termina el onboarding (nativo o web aislada) | Se crea `library-<uidA>.db`, `user_version` llega a la última migración, se guarda el perfil traído de Supabase | Falla al abrir o migrar → `db_unavailable`; la app sigue en modo en línea y lo registra sin PII |
| Reapertura | Base ya migrada | No reaplica migraciones; aplica solo las nuevas | — |
| Perfil | Abre Perfil | País leído de SQLite con el hook; se actualiza al cambiar la tabla | Sin fila local → lo trae de Supabase y lo guarda |
| Arranque sin red | Sesión guardada, perfil en SQLite | Onboarding `done` desde la base local (reemplaza la marca por `uid` de la 1.6); Perfil muestra el país | Sin perfil local y sin red → estado `unverified` de la 1.6 |
| Cambio de cuenta | A cierra sesión, entra B | Se cierra la base de A y se abre la de B; B solo ve sus datos | — |
| Web sin aislamiento | Safari o GitHub Pages | No se abre SQLite; Perfil lee de Supabase; aviso discreto | Sin red → `consent_network`/estado `unverified` como en la 1.6 |
| Segunda pestaña | Web aislada con otra pestaña usando la base | La nueva pestaña muestra "La app ya está abierta en otra pestaña" y no abre la base | Al cerrarse la primera, recargar la segunda funciona |
| Conversión | Fila `snake_case` ↔ objeto `camelCase` | Ida y vuelta sin pérdida para el perfil | — |

</intent-contract>

## Code Map

- `src/data/db/`, `src/data/repositories/` -- solo tienen `README.md`; aquí viven el cliente, migraciones, bus y repositorios.
- `src/data/auth/consent.ts` -- `fetchOnboardingStatus(uid)` lee `profiles` propio (`deleted_at is null`) y guarda la marca `library-onboarded.<uid>`; `forgetOnboardedForStoredUser()` la borra al cerrar sesión. Reemplazar la marca por la fila local del perfil.
- `src/data/hooks/use-onboarding.ts` -- almacén compartido con estados `loading`/`required`/`unverified`/`done` y `recheckOnboarding()`; integrar la apertura de la base cuando el estado pasa a `done`.
- `src/data/auth/google.ts`, `google.web.ts` (`signOut`) -- cierran sesión y borran la marca; deben cerrar la base abierta.
- `src/features/profile/ProfileScreen.tsx` -- muestra política, contacto y "Cerrar sesión"; agregar el país leído con el hook y el aviso de modo en línea cuando aplique.
- `src/domain/result.ts` -- `AppErrorCode`; agregar `db_unavailable`, `db_locked`.
- `src/domain/countries.ts` -- nombres por `t('countries.<code>')`.
- `metro.config.js` -- ya empaqueta `.wasm` y envía COOP/COEP en desarrollo; `public/_headers` los envía en Cloudflare; GitHub Pages no.
- `scripts/serve-web.mjs`, `tests/web/web-smoke.test.mjs` -- servidor local con `_headers` y prueba Chromium con Supabase simulado; permitir servir sin encabezados para simular GitHub Pages/Safari.
- Node 22 tiene `node:sqlite`: sirve para probar migraciones y repositorios en Jest con un adaptador que implemente la parte de la API de `expo-sqlite` que se use.

## Tasks & Acceptance

**Execution:**
- [x] dependencias -- `EXPO_OFFLINE=1 npx expo install expo-sqlite` -- stack (`expo-sqlite ~58.0`)
- [x] `src/data/db/database.ts` (interfaz mínima), `open-database.ts` (nativo: archivo `library-<uid>.db`) y `open-database.web.ts` (OPFS solo si `crossOriginIsolated`; si no, devuelve modo en línea; bloqueo de pestaña con Web Locks) -- apertura por `uid`
- [x] `src/data/db/migrations/index.ts` + `0001-profiles.ts` + `migrate.ts` + pruebas con `node:sqlite` -- tabla local `profiles` con las columnas comunes; migraciones en una transacción, idempotentes, según `PRAGMA user_version`
- [x] `src/data/db/case.ts` + prueba -- conversión `snake_case` ↔ `camelCase` del perfil
- [x] `src/data/db/change-bus.ts` + prueba -- emitir y suscribirse por tabla
- [x] `src/data/repositories/profile-repository.ts` + prueba -- leer y guardar el perfil local (emite en el bus); variante en línea que lee de Supabase -- misma interfaz para las features
- [x] `src/data/db/session-database.ts` -- abre la base del Lector con sesión y onboarding hecho, la cierra al cambiar o cerrar sesión, baja el perfil de Supabase si falta; expone el modo (`local`, `online`, `locked`) -- ciclo de vida
- [x] `src/data/auth/consent.ts`, `src/data/hooks/use-onboarding.ts` -- `done` sin red desde el perfil local; quitar la marca por `uid` y su borrado -- reemplazo de la 1.6
- [x] `src/data/hooks/use-profile.ts` -- hook de lectura del perfil refrescado por el bus -- AD-1
- [x] `src/features/profile/ProfileScreen.tsx`, `src/i18n/locales/es-CO.json`, `app/_layout.tsx` -- país en Perfil, aviso "sin modo sin conexión en este navegador", pantalla "La app ya está abierta en otra pestaña" -- UI
- [x] `src/domain/result.ts` -- `db_unavailable`, `db_locked` con textos -- errores
- [x] `tests/web/web-smoke.test.mjs` (y `scripts/serve-web.mjs` con opción sin encabezados) -- con aislamiento: perfil guardado en OPFS y leído al recargar sin red; segunda pestaña ve el aviso; sin aislamiento: no hay OPFS, Perfil muestra el país desde Supabase simulado y el aviso; cambio de Lector A → B muestra el país de B -- matriz en Chromium
- [x] `docs/web-deploy.md` -- qué cambia entre GitHub Pages (solo en línea) y Cloudflare (base local) -- operación

**Acceptance Criteria:**
- Given `npm run lint`, `npm test`, `npm run typecheck`, `npm run test:functions`, `npm run test:web`, when se ejecutan, then pasan.
- Given `EXPO_OFFLINE=1 npx expo export --platform android`, `--platform ios` y `-p web`, when se ejecutan, then compilan (el web incluye el `.wasm` de SQLite).

## Spec Change Log

## Review Triage Log

### 2026-12-29 — Review pass
- verdicts: 32 findings — high 0, medium 8, low 16, false 3, descriptive 5
- findings:
  - `[medium]` `[patch]` Llamadas tardías reabren la base tras cerrar sesión (BH, EC) — Lector actual y generación; open/store/load para otro uid no hacen nada; prueba.
  - `[medium]` `[patch]` Una apertura fallida no se reintenta (BH, EC, VG) — `db_unavailable` y `locked` no se guardan; prueba de reintento.
  - `[medium]` `[patch]` El bloqueo de pestaña no se libera al cerrar sesión (EC) — `releaseTabLock()` al cerrar; prueba web.
  - `[medium]` `[patch]` Fila remota ilegible deja al Lector atascado en el onboarding (EC) — fila propia existente cuenta como `done`.
  - `[low]` `[patch]` `user_version` faltante o no numérico (EC) — se trata como 0 o error; prueba.
  - `[low]` `[reject]` La base se crea antes de terminar el onboarding (BH, EC, IA) — se necesita para comprobar sin red; el archivo vacío no guarda datos.
  - `[low]` `[reject]` Cierre y reapertura por tareas en curso (EC, claim) — mismo arreglo que la fila 1.
  - `[low]` `[patch]` `db_locked` sin uso (BH, EC, VG) — eliminado.
  - `[low]` `[patch]` `db_unavailable` invisible (BH) — aviso en Perfil.
  - `[medium]` `[defer]` El perfil local nunca se refresca (BH) — lo resuelve el sync de la Épica 2.
  - `[false]` `[reject]` Marcas de la 1.6 sin limpiar al actualizar (BH) — la 1.6 nunca llegó a usuarios; la web publicada era la 1.5.
  - `[low]` `[patch]` `save` puede pisar datos nuevos con viejos (BH) — upsert solo si `server_seq` no retrocede; prueba.
  - `[low]` `[patch]` El repositorio en línea emite cambios sin cambios (BH) — ya no emite.
  - `[low]` `[patch]` Lecturas de perfil usan códigos de consentimiento (BH) — `profile_network` y `profile_unknown`.
  - `[low]` `[patch]` Perfil sin forma de recuperarse de un error (BH) — botón "Reintentar"; prueba web.
  - `[low]` `[defer]` Módulos sin pruebas directas (BH) — `use-profile` ya probado; `open-database.web.ts` diferido.
  - `[low]` `[patch]` Temporizador sin limpiar y anuncios de accesibilidad (BH) — corregidos.
  - `[low]` `[reject]` `databaseFileName` colapsa ids no UUID (BH) — los uid de Supabase son UUID.
  - `[medium]` `[patch]` Estado "no pudimos cargar tu país" sin prueba (VG) — prueba web con reintento.
  - `[medium]` `[patch]` Relectura por el bus sin prueba (VG) — `use-profile.test.tsx` sobre SQLite real.
  - `[medium]` `[patch]` Guardar el perfil tras aceptar solo probado con dobles (VG) — prueba web con recarga sin red.
  - `[low]` `[patch]` Aserción de cierre de sesión trivial; `closeSessionDatabase` sin fijar (VG) — reemplazadas por pruebas del bloqueo y de `signOut`.
  - `[false]` `[reject]` La variante en línea no escribe (IA) — en la 1.7 no hay escrituras del cliente; llegan con el sync.
  - `[false]` `[reject]` El aviso solo en Perfil (IA) — la spec lo ubica en Perfil.
  - descriptivos de alineación (IA, 5): superficies nativas, WebKit real y subruta de GitHub Pages aproximadas; base nativa y navegadores reales diferidos.

## Design Notes

Interfaz única: `ProfileRepository` con `get(uid)` y `save(profile)`; `session-database` decide si las features reciben la implementación SQLite o la en línea. Así la Épica 2 agrega tablas y repositorios sin tocar las features. En web, `navigator.locks.request('library-db', { ifAvailable: true })` decide la pestaña dueña de la base: la que no obtiene el bloqueo no abre OPFS (el VFS de expo-sqlite admite una sola conexión).

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: verdes, incluidas migraciones y repositorio con `node:sqlite`
- `npm run typecheck` -- expected: 0 errores
- `npm run test:functions` -- expected: verdes
- `npm run test:web` -- expected: verdes con y sin aislamiento
- `EXPO_OFFLINE=1 npx expo export --platform android`, `--platform ios`, `-p web` -- expected: compilan

## Auto Run Result

- **Cambio:** base SQLite por `uid` (archivo en el teléfono, OPFS en navegadores aislados) con migraciones por `PRAGMA user_version`; perfil guardado y leído con `useProfile`; modo solo en línea en Safari/GitHub Pages con aviso; bloqueo de una pestaña; el onboarding sin red se decide por el perfil local (reemplaza la marca de la 1.6).
- **Revisión:** 18 parches (8 medium, 10 low), 3 diferidos, resto rechazados con motivo.
- **Revisión de seguimiento:** no recomendada; cada parche medium tiene prueba (Jest con SQLite real o Chromium).
- **Verificación:** lint, typecheck, `npm test` (305), `test:functions` (54), `test:web` (35), export Android, iOS y web: verdes.
- **Riesgo residual:** base nativa y navegadores reales sin probar en dispositivos.
