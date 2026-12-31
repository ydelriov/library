---
title: 'Historia 2.5: Ver mi Biblioteca en otro teléfono'
type: feature
created: '2026-12-31'
status: done
baseline_revision: 51488299b7e83599875222d14669d4006d98398c
review_loop_iteration: 0
followup_review_recommended: false
context:
- '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
- '{project-root}/_bmad-output/implementation-artifacts/spec-2-4-subir-mis-cambios-al-servidor.md'
deferred:
- summary: Bajada de cambios del Catálogo para Libros que ya están en el teléfono (cursor de books).
  evidence: Solo se piden Libros faltantes; ediciones del Catálogo no llegan.
  location: src/data/sync/pull.ts
  severity: low
- summary: Bajada periódica o Realtime mientras la app sigue en primer plano.
  evidence: Hoy baja al escribir, al abrir la base, al volver al primer plano o al recuperar red.
  location: src/data/sync/runtime.ts
  severity: low
- summary: 'Primera bajada parcial: si la app se cierra a mitad, el siguiente inicio no muestra «Trayendo…».'
  evidence: «Hecho» se marca cuando existe el cursor.
  location: src/data/sync/status.ts
  severity: low
- summary: Probar la bajada contra PostgREST real y en dispositivo.
  evidence: Solo Jest con servidor simulado y Chromium con rutas simuladas.
  location: src/data/sync
  severity: medium
---

<intent-contract>

## Intent

**Problem:** La subida existe (Historia 2.4) pero nada baja del servidor: un teléfono nuevo, o el mismo tras reinstalar, ve su Biblioteca vacía aunque el servidor tenga sus `user_books`.

**Approach:** Agregar la bajada al motor de `src/data/sync`: por tabla, pedir con RLS las filas con `server_seq` mayor que el cursor guardado (paginado, en orden de `server_seq`), fusionarlas en SQLite sin pisar columnas con entradas pendientes en el outbox, bajar los `books`/`authors`/`book_authors` que esas filas referencian, avanzar el cursor y avisar por el bus de cambios. Correr subida y luego bajada en cada ciclo del motor.

## Boundaries & Constraints

**Always:** AD-3 tal cual: cursor por tabla por `server_seq` (nunca `client_updated_at`); una columna con outbox pendiente no se sobrescribe; borrado lógico pegajoso (`deleted_at` del servidor se aplica salvo que haya un `restore` pendiente); cursor y filas en la misma transacción de la cola de escritura (si falla, el cursor no avanza); la bajada no genera entradas de outbox; la copia local del Catálogo se escribe como en la 2.3; el `field_clock` local de cada columna aplicada toma el del servidor; primer inicio en un teléfono: la Biblioteca aparece completa tras la primera bajada (estado de carga visible en Biblioteca mientras no termina la primera); reintentos y errores por el mismo camino de la 2.4 (`sync_failed` una vez por racha, `sync_session`, `account_deleted`); migración SQLite nueva para la tabla de cursores; sin cambios en Postgres (RLS de la 2.4 ya da `user_books` propios y `books` de la propia Biblioteca).

**Never:** bajar el Catálogo completo (solo los Libros referenciados por los `user_books` del Lector); usar `client_updated_at` como cursor; tocar el modo solo con conexión (ya lee del servidor); cerrar sesión con cambios sin subir (2.6); realtime/suscripciones.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Teléfono nuevo | Servidor con N `user_books`, base local vacía | Tras entrar, la primera bajada trae todas las filas por páginas y sus Libros con autores; Biblioteca completa; cursor = mayor `server_seq` | Fallo a mitad → lo ya confirmado queda; la siguiente corrida sigue desde el cursor |
| Columna pendiente | `status` con entrada en outbox; llega `status` más nuevo del servidor | `status` local se mantiene; `deleted_at` y demás sí se actualizan | — |
| Dos teléfonos, columnas distintas | A cambia `status`, B borra (`deleted_at`) sin red | Tras sincronizar ambos, cada uno tiene los dos cambios (prueba unitaria del motor con dos bases y servidor simulado LWW) | — |
| Borrado remoto | Fila con `deleted_at` en el servidor | Se aplica localmente; desaparece de la Biblioteca | Si hay `restore` pendiente local, no se aplica |
| Libro ya local | `book_id` con copia local | No se vuelve a pedir salvo que falten sus autores | — |
| Ciclo | Escritura, primer plano, red recuperada, base abierta | Subir y luego bajar; la UI se refresca por el bus | — |
| Página grande | Más filas que el tamaño de página | Se piden páginas sucesivas hasta vaciar | — |

</intent-contract>

## Code Map

- `src/data/sync/{engine,push,runtime,status,entry}.ts` -- motor de subida de la 2.4 (lotes, reintento, un solo motor, disparadores); aquí entra `pull.ts` y el ciclo subir→bajar.
- `src/data/db/outbox.ts` -- lectura del outbox; consultar columnas pendientes por fila.
- `src/data/db/write-queue-core.ts` + variantes -- transacción para escribir filas bajadas, catálogo y cursor sin outbox (agregar un modo "remoto" si hace falta, sin entrada de outbox).
- `src/data/db/migrations/{0002-library,index}.ts` -- agregar `0003-sync-cursors.ts`.
- `src/data/repositories/user-book-repository.ts` -- copia local del Catálogo (`copyCatalogBook`) a reutilizar; `user-book-repository.online.ts` -- forma del select embebido de `books(... book_authors(... authors(name)))`.
- `src/data/db/change-bus.ts` -- avisar `user_books` y `books`.
- `src/data/hooks/use-library.ts`, `src/features/library/LibraryScreen.tsx` -- estado de primera bajada.
- `tests/web/web-smoke.test.mjs` -- simula PostgREST con `page.route`.

## Tasks & Acceptance

**Execution:**
- [x] `src/data/db/migrations/0003-sync-cursors.ts` -- tabla `sync_cursors(table_name primary key, cursor integer not null)` -- cursor por tabla
- [x] `src/data/sync/pull.ts` + pruebas -- `pullUserBooks`: página de `user_books` (`server_seq > cursor`, orden asc, límite), Libros faltantes con autores por ids, fusión columna a columna respetando outbox pendiente, cursor en la misma transacción; repetir hasta vaciar -- AC de bajada y de columna pendiente
- [x] `src/data/sync/engine.ts` + `runtime.ts` -- ciclo subir → bajar; bajada también cuando el outbox está vacío; mismos códigos y reintentos -- AC de ciclo
- [x] prueba del motor con dos bases (A y B) y servidor simulado con LWW por columna -- dos teléfonos con columnas distintas conservan ambos cambios
- [x] `src/data/sync/status.ts`, `use-library.ts`, `LibraryScreen.tsx` -- `initialPullDone`; Biblioteca muestra carga hasta la primera bajada del Lector en ese teléfono (no estado vacío falso) -- teléfono nuevo
- [x] `tests/web/web-smoke.test.mjs` -- con OPFS: servidor simulado con dos `user_books`, al entrar la Biblioteca los muestra; un cambio remoto posterior aparece tras volver a la pestaña -- navegador

**Acceptance Criteria:**
- Given `npm run lint`, `npm test`, `npm run typecheck`, `npm run test:functions`, `npm run test:web`, when se ejecutan, then pasan.
- Given `EXPO_OFFLINE=1 npx expo export --platform android`, `--platform ios` y `npm run web:build`, when se ejecutan, then compilan.

## Spec Change Log

## Review Triage Log

### 2026-12-31 — Review pass
- verdicts: 30 findings — high 2, medium 9, low 8, false 1, descriptive 10 (+4 deferred)
- findings:
  - `[high]` `[patch]` Filas ilegibles saltadas para siempre (BH) — el cursor guarda schema_version y se reinicia al cambiar.
  - `[high]` `[patch]` user_books sin su Libro quedaba invisible (BH, EC) — se piden en cada bajada los Libros faltantes (IN por lotes).
  - `[medium]` `[patch]` Bajada se detenía con una página corta (EC) — hasta página vacía; página sin avance → sync_unknown.
  - `[medium]` `[patch]` Choque UNIQUE(user_id, book_id) al insertar o al cambiar book_id (EC) — se omite o se conserva el local.
  - `[medium]` `[patch]` «Trayendo…» sin fin si fallaba la subida o el motor paraba (BH, EC) — onRunEnd marca failed; retrySync solo si corre.
  - `[medium]` `[patch]` Biblioteca parcial sin aviso; estado fallido sin Agregar; sesión vencida (BH, EC) — aviso siempre visible y Agregar conservado.
  - `[medium]` `[patch]` Bandera de primera bajada para un Lector que ya salió; sin reinicio al borrar la base (BH, VG) — solo destino vigente y forgetInitialPull.
  - `[medium]` `[patch]` onCursorRead y contrato PostgREST sin probar (VG) — pruebas de runtime y supabasePullSource; mocks honran select y user_id.
  - `[medium]` `[patch]` Lecturas dentro de la cola de escritura y una consulta por Libro (BH) — lecturas simples e IN.
  - `[low]` `[patch]` Mapeo muerto db_write_failed; texto que siempre culpaba a la red; fake-remote con source nulo; pendingColumns sin prueba (BH, VG) — corregidos.
  - `[low]` `[defer]` Catálogo ya local no se actualiza; bajada periódica; primera bajada parcial; PostgREST real (BH, IA).
  - `[low]` `[reject]` Reinicio de la secuencia server_seq del servidor (EC) — no ocurre en operación normal.
  - descriptivos de alineación (IA, 10): sin acción adicional.

## Design Notes

Fusión de una fila bajada: para cada columna (`status`, `deleted_at`, `book_id`, `created_at`) si no hay entrada de outbox pendiente para esa fila que la incluya, se toma el valor del servidor y su reloj; si la hay, se conserva el local (la subida la resolverá por LWW). `server_seq` local = el del servidor. Una fila nueva se inserta con todo lo del servidor.

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: verdes, con pruebas de bajada y de dos teléfonos
- `npm run typecheck` -- expected: 0 errores
- `npm run test:functions` -- expected: verdes
- `npm run test:web` -- expected: verdes
- `EXPO_OFFLINE=1 npx expo export --platform android` y `--platform ios`, y `npm run web:build` -- expected: compilan

## Auto Run Result

- **Cambio:** bajada por `server_seq` con cursor por tabla y versión, Libros referenciados con autores, fusión por columna que respeta el outbox, ciclo subir→bajar, estado de primera bajada en Biblioteca.
- **Revisión:** 2 high, 9 medium y 8 low corregidos; 4 diferidos.
- **Verificación:** lint, typecheck, `npm test` (762), `test:functions` (144), `test:web` (64), export Android, iOS y web: verdes.
- **Riesgo residual:** PostgREST real y dispositivo sin probar.
