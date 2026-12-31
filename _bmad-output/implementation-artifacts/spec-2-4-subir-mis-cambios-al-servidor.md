---
title: 'Historia 2.4: Subir mis cambios al servidor'
type: feature
created: '2026-12-31'
status: done
baseline_revision: cd20d29c269fbb900148a1f3e947f405c61a67a4
review_loop_iteration: 0
followup_review_recommended: false
context:
- '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
- '{project-root}/_bmad-output/implementation-artifacts/spec-2-3-guardar-un-libro-en-mi-biblioteca.md'
warnings:
- oversized
deferred:
- summary: 'Cambios rechazados: revertir localmente o descartar desde el aviso; vaciar outbox_dead.'
  evidence: El aviso no tiene acción y la fila local conserva el valor rechazado.
  location: src/data/sync
  severity: medium
- summary: Disparo por red recuperada en iPhone/Android (expo-network).
  evidence: Hoy se recupera por el temporizador (máx. 60 s) o al volver al primer plano.
  location: src/data/sync/connectivity.ts
  severity: low
- summary: Botón a la tienda en la pantalla de actualización en el teléfono.
  evidence: Aún no hay fichas en App Store / Play Store.
  location: src/features/session/UpdateRequiredScreen.tsx
  severity: low
- summary: Releer la Biblioteca online al volver la red (prueba de navegador) y entrada de outbox con columns corruptas.
  evidence: Sin prueba; Reintentar recupera.
  location: src/data/hooks/use-local-query.ts
  severity: low
- summary: Reintento automático y sync_failed en el modo solo con conexión.
  evidence: El modo online muestra error con Reintentar manual (no hay outbox).
  location: src/data/repositories/user-book-repository.online.ts
  severity: low
---

<intent-contract>

## Intent

**Problem:** Lo que el Lector guarda queda solo en el teléfono (outbox de la Historia 2.3): no existe `user_books` en Postgres, ni `sync_push`, ni motor de subida; y en el modo solo con conexión (Safari/iPad y GitHub Pages) no se puede guardar.

**Approach:** Crear `user_books` y `app_config` en Postgres; la RPC idempotente `sync_push` con LWW por columna; el motor de `src/data/sync` que sube el outbox en orden, por lotes, con reintento creciente, `outbox_dead` y los avisos; y la variante online del repositorio de la Biblioteca que lee `user_books` con RLS y escribe por `sync_push`, para que en el iPad se pueda guardar y ver la Biblioteca.

## Boundaries & Constraints

**Always:** AD-2/AD-3: subida solo desde `src/data/sync`, en orden de `seq`, por lotes; `sync_push` fija `user_id = auth.uid()` (ignora el que mande el cliente), aplica cada columna solo si su `field_clock` es más nuevo que el guardado, es idempotente (mismo lote dos veces = mismo resultado), devuelve por entrada `applied` / `stale` / error permanente con código estable; `deleted_at` pegajoso (solo `restore` lo revierte); `server_seq` por el trigger `assign_server_seq` existente; RLS: el Lector solo lee sus `user_books` y no escribe directo (solo por la RPC, `security definer` con `set search_path = ''`). La migración SQLite equivalente cambia en el mismo commit si hace falta (AD-12). `app_config` de solo lectura para clientes con `min_supported_version`; `schema_version` en `src/data/sync` y en la RPC. La regla RLS de `books` agrega "referenciados por sus `user_books`" (deferida de la 2.2). Analítica sin PII: `sync_failed` (código), `outbox_dead_added` (tabla y código). Textos por i18n con la voz de EXPERIENCE.

**Decisiones del fundador:** la build no aplica la migración ni despliega (lo hace el coordinador tras la revisión); verificar con PGlite, pgTAP en Postgres local desechable, Jest y Chromium.

**Never:** bajada desde el servidor y cursor por tabla (2.5); cerrar sesión con cambios sin subir (2.6); Listas, Prestado ni otras tablas del Lector; tocar la organización Supabase institucional.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Subida normal | Outbox con entradas y red | Lotes en orden de `seq` a `sync_push`; aplicadas o `stale` se borran del outbox | — |
| Mismo lote dos veces | Reintento tras corte | Resultado idéntico (prueba SQL de idempotencia) | — |
| Reloj más viejo | Columna con `field_clock` anterior al guardado | No se aplica esa columna; las demás sí | — |
| `user_id` ajeno | Cliente manda otro `user_id` | Se usa `auth.uid()` | — |
| Error permanente | Fila inválida (p. ej. Estado desconocido, `book_id` inexistente) | Entrada a `outbox_dead`, aviso en UI (Perfil y Biblioteca), `outbox_dead_added`; el resto sigue | — |
| Versión vieja | `schema_version` < `min_supported_version` | Código estable `app_outdated` → pantalla de actualización obligatoria | — |
| Cuenta borrada | `sync_push` responde `account_deleted` | La app borra la base local y vuelve a Entrada | — |
| Sin red o 5xx | Fallo transitorio | Reintento con espera creciente (con tope), `sync_failed`; el outbox queda intacto | — |
| Disparo | Escritura nueva, volver a la app, recuperar red | El motor corre (con anti-rebote); un solo motor a la vez | — |
| Solo con conexión | Safari / GitHub Pages | Guardar y cambiar Estado llaman a `sync_push` directo (misma forma de entrada, reloj del cliente) y Biblioteca lee `user_books` + `books` con RLS; sin red, Guardar `aria-disabled` con motivo «Sin conexión…» | Error → aviso con Reintentar |

</intent-contract>

## Code Map

- `supabase/migrations/20261229000000_profiles_consents.sql` -- `assign_server_seq` y su trigger; patrón de función `security definer` solo para roles concretos.
- `supabase/migrations/20261231000000_catalog.sql` -- `books` y su política de lectura (agregar la regla por `user_books`).
- `tests/sql/*.test.ts` (PGlite) y `supabase/tests/*.test.sql` (pgTAP) -- patrón de pruebas SQL; `supabase/tests` corre con pgTAP local desechable.
- `src/data/db/{write-queue-core,write-queue,write-queue.web}.ts`, `migrations/0002-library.ts` -- outbox (`seq`, `table`, `row_id`, `op`, `columns`), `outbox_dead`, `field_clock`.
- `src/data/repositories/user-book-repository.ts` + `src/data/db/session-database.ts` -- repositorio local; `getLibraryRepository` devuelve null en modo online (crear variante online).
- `src/data/hooks/{use-library,use-user-book,use-database-mode,use-local-query}.ts` -- hooks que las features usan; deben funcionar igual en online.
- `src/data/supabase/{client,network}.ts` -- cliente y clasificación de errores de red.
- `src/data/analytics/events.ts` -- catálogo de eventos (`sync_failed`, `outbox_dead_added`).
- `src/data/sync/README.md` -- módulo vacío; aquí va el motor.
- `src/features/add-book/SaveToLibrary.tsx`, `src/features/library/LibraryScreen.tsx` -- hoy deshabilitan el modo online.
- `app/_layout.tsx` -- guards; aquí entra la pantalla de actualización obligatoria y el arranque del motor.
- `tests/web/web-smoke.test.mjs` -- simula Supabase con `page.route`; agregar `rest/v1/rpc/sync_push` y lecturas de `user_books`.

## Tasks & Acceptance

**Execution:**
- [x] `supabase/migrations/<ts>_user_books_sync.sql` -- `user_books` (columnas comunes + `book_id` FK a `books`, `status` con check, único `(user_id, book_id)`), RLS de lectura propia sin escritura directa; `app_config` (una fila, `min_supported_version`), lectura para `authenticated`; `sync_push(p_schema_version int, p_entries jsonb)` con LWW por columna, idempotencia, `deleted_at` pegajoso, resultados por entrada y códigos `app_outdated` / `account_deleted`; política de `books` ampliada a los referenciados por sus `user_books` -- servidor
- [x] `tests/sql/user-books-sync.test.ts` (PGlite) + `supabase/tests/user_books_sync.test.sql` (pgTAP) -- LWW, idempotencia (mismo lote dos veces), `user_id` forzado, RLS, borrado pegajoso, versión vieja, errores permanentes -- AC SQL
- [x] `src/data/sync/{engine,push,backoff,schema-version}.ts` + pruebas -- motor: lee outbox en orden, lotes (p. ej. 50), llama a la RPC, borra aplicadas/stale, mueve permanentes a `outbox_dead` (en la cola de escritura), reintento exponencial con tope y jitter, un solo motor, disparadores (escritura, foco de la app, red recuperada), `sync_failed`/`outbox_dead_added` -- motor
- [x] `src/data/hooks/use-sync-status.ts` -- pendientes, muertas, `app_outdated`; aviso en Perfil y Biblioteca cuando hay `outbox_dead` -- avisos
- [x] `app/update-required.tsx` + guard en `app/_layout.tsx` -- pantalla de actualización obligatoria -- `app_outdated`
- [x] `account_deleted` -- borrar la base local del Lector (`session-database`) y cerrar sesión -- cuenta borrada
- [x] `src/data/repositories/user-book-repository.online.ts` (o variante en el mismo módulo) + `session-database.ts` -- modo online: `saveBook`/`setStatus` arman la misma entrada y llaman a `sync_push`; `listLibrary`/`getByBookId` leen `user_books` con `books` y autores por RLS; hooks sin cambios para las features -- iPad
- [x] `src/features/add-book/SaveToLibrary.tsx`, `src/features/library/LibraryScreen.tsx` -- quitar el bloqueo online; sin red, motivo «Sin conexión…» -- UI
- [x] `src/i18n/locales/es-CO.json`, `src/domain/result.ts` -- códigos (`sync_*`, `app_outdated`, `account_deleted`) y textos -- i18n
- [x] `tests/web/web-smoke.test.mjs` -- online (sin headers): guardar llama a `sync_push` simulado y el Libro aparece en Biblioteca leída del servidor simulado; con OPFS: tras guardar, el outbox se sube a `sync_push` simulado; `app_outdated` muestra la pantalla de actualización -- navegador
- [x] `docs/setup-google-supabase.md` -- aplicar la migración y fijar `min_supported_version` -- configuración

**Acceptance Criteria:**
- Given `npm run lint`, `npm test`, `npm run typecheck`, `npm run test:functions`, `npm run test:web`, when se ejecutan, then pasan.
- Given `EXPO_OFFLINE=1 npx expo export --platform android`, `--platform ios` y `npm run web:build`, when se ejecutan, then compilan.

## Spec Change Log

## Review Triage Log

### 2026-12-31 — Review pass
- verdicts: 32 findings — high 2, medium 9, low 9, false 2, descriptive 10 (+5 deferred)
- findings:
  - `[high]` `[patch]` El servidor aceptaba cualquier row_id: un Lector podía bloquear el Libro de otro (BH) — row_id = UUID v5(user:book) con uuid-ossp, pruebas con las fixtures.
  - `[high]` `[patch]` Reloj futuro ganaba siempre (BH) — tope now() + 5 min.
  - `[medium]` `[patch]` Dos temporizadores de reintento sin espera (BH, EC) — uno solo; pruebas.
  - `[medium]` `[patch]` account_deleted tardío cerraba la base de otro Lector (EC) — verificación de destino y borrado acotado.
  - `[medium]` `[patch]` Fallo al leer/asentar outbox dejaba el motor parado (BH, EC) — fail('db_unavailable').
  - `[medium]` `[patch]` signOut no corría si fallaba el borrado (EC) — try/finally.
  - `[medium]` `[patch]` Empate de reloj reportaba applied con valor distinto (EC) — stale; online relee.
  - `[medium]` `[patch]` Sesión vencida reintentaba para siempre (BH) — sync_session con «Volver a entrar».
  - `[medium]` `[patch]` Respuesta parcial, disparadores y respaldo online sin pruebas (VG) — pruebas nuevas.
  - `[low]` `[patch]` sync_failed en cada reintento y error_code sin tipo (BH) — una vez por racha, AppErrorCode.
  - `[low]` `[patch]` Pendientes calculados pero no mostrados (BH) — «N cambios por subir» en Perfil.
  - `[medium]` `[defer]` Cambio rechazado sin revertir ni acción (BH).
  - `[low]` `[defer]` Red recuperada en nativo, botón de tienda, relectura online, columns corruptas, reintento online (BH, VG, IA).
  - `[low]` `[reject]` flushSync sin uso (BH) — se usa en la 2.6.
  - `[low]` `[reject]` Dos pestañas online con upsert simultáneo (BH) — el servidor resuelve por LWW; created_at solo al insertar.
  - descriptivos de alineación (IA, 10): pruebas en Chromium con Supabase simulado; WebKit y /library reales se verifican tras aplicar la migración.

## Design Notes

Forma de entrada de `sync_push`: `{seq, table: 'user_books', row_id, op, columns: {col: valor}, field_clock: {col: iso}}`. El servidor guarda por fila su `field_clock`; aplica cada columna si su reloj entrante es mayor que el guardado (empate → no aplica, así reenviar es idempotente). Una fila nueva toma `created_at` del cliente. El resultado por `seq` permite al motor borrar exactamente lo confirmado. En modo online la misma entrada se arma en memoria y se envía de inmediato (no hay outbox), así el servidor solo conoce una forma de escribir.

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: verdes, con PGlite de `sync_push` y el motor
- `npm run typecheck` -- expected: 0 errores
- `npm run test:functions` -- expected: verdes
- `npm run test:web` -- expected: verdes
- `EXPO_OFFLINE=1 npx expo export --platform android` y `--platform ios`, y `npm run web:build` -- expected: compilan

## Auto Run Result

- **Cambio:** `user_books`, `app_config` y `sync_push` (LWW por columna, idempotente, `user_id = auth.uid()`, id verificado, reloj acotado); motor de subida en `src/data/sync` con lotes, reintento creciente, `outbox_dead`, `app_outdated`, `account_deleted` y sesión vencida; variante online del repositorio para Safari/iPad y GitHub Pages; avisos en Perfil y Biblioteca.
- **Revisión:** 2 high, 9 medium y 9 low corregidos; 5 diferidos.
- **Verificación:** lint, typecheck, `npm test` (699), `test:functions` (144), pgTAP (47 + previos), `test:web` (62), export Android, iOS y web: verdes.
- **Riesgo residual:** WebKit real y PostgREST real se comprueban tras aplicar la migración en dev.
