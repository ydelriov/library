---
title: 'Historia 3.2: Crear, renombrar y borrar Listas'
type: 'feature'
created: '2026-12-31'
status: 'in-progress'
baseline_revision: 'f8388c6e647f337265ccfeb9df6feb52d05f0ef3'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-3-1-marcar-un-libro-como-prestado.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-library-2026-12-29/EXPERIENCE.md'
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Problem:** El Lector no puede agrupar Libros por motivo («Para regalar», «Club de lectura»): no existen Listas.

**Approach:** Crear la tabla `lists` (columnas comunes + `name`) en Postgres y SQLite con RLS por `user_id`; extender la cola, `sync_push` (enrutando por `table`) y la bajada (cursor propio) a `lists`; y en la Biblioteca la fila agrupada «Mis Listas» que abre la pantalla Mis Listas, donde el Lector crea («Crear una Lista»), renombra y borra (con confirmación explícita) sus Listas, con o sin conexión.

## Boundaries & Constraints

**Always:** id de Lista = UUID v7 (`newBookId`-like: crear `newListId()` en `src/domain/ids.ts` + gemela); `name` 1–60 caracteres tras limpiar espacios (colapsados), único entre las Listas vivas del Lector sin distinguir mayúsculas ni acentos (rechazo con mensaje claro, decisión de la historia sobre el [ASSUMPTION] de UX); validación en la app y en el servidor (`sync_apply_list` con `invalid_value` / `duplicate_name` como rechazo permanente → `outbox_dead` con aviso); borrar = op `delete` con `deleted_at` (los Libros siguen en la Biblioteca con su Estado; `list_books` llega en 3.3 y su cascada se registra ahí); renombrar = upsert de `name` con LWW; `sync_push` acepta entradas con `table` `user_books` o `lists` y despacha a su función (`sync_apply_user_book` / `sync_apply_list`), `sync_entry_status` igual por tabla; RLS: el Lector solo lee sus `lists`, nunca escribe directo; bajada de `lists` por `server_seq` con su cursor en `sync_cursors` y fusión con outbox pendiente; modo online: lee `lists` con RLS y escribe por `sync_push`; protocolo: si cambia la forma, subir `SYNC_SCHEMA_VERSION` (mantener `min_supported_version` 1); UI según EXPERIENCE: fila «Mis Listas» en la Biblioteca con los nombres en texto, pantalla Mis Listas (ruta en la pestaña Biblioteca, con barra visible) con «Crear una Lista», cada Lista con menú «…» (Renombrar, Borrar); Hoja con Campo de texto y «Guardar»; confirmación de borrado «Se borrará la Lista "Para regalar". Tus Libros siguen en tu Biblioteca.»; accesibilidad (nombres, anuncios); conteo de Libros por Lista y abrir una Lista quedan para 3.4 (en 3.2 la Lista no se abre aún, o abre una pantalla vacía provisional — elegir no abrir).

**Never:** agregar Libros a Listas (3.3); detalle de Lista (3.4); orden personalizado; compartir Listas.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Crear | «Para regalar» | Lista con id v7, aparece al instante en Mis Listas y en la fila de la Biblioteca | — |
| Vacío | «   » | Error en el campo; no se crea | — |
| Duplicado | «para regalar» con «Para Regalar» existente | «Ya tienes una Lista con ese nombre.»; no se crea | Servidor: duplicate_name (dos teléfonos) → outbox_dead y aviso |
| Renombrar | «Regalos» | Se ve en todas partes | Duplicado → error |
| Borrar | Confirma | `deleted_at`; desaparece; Libros intactos | Cancelar → nada |
| Sin conexión | Modo avión | Todo funciona y se sube luego | Online sin red → deshabilitado con motivo |
| Otro Lector | Consulta directa | RLS lo impide (prueba SQL) | — |
| Otro teléfono | Lista creada en A | B la recibe en la bajada | — |

</intent-contract>

## Code Map

- `supabase/migrations/20261231120000_user_books_sync.sql`, `20270103000000_loans.sql` -- `sync_push`, `sync_apply_user_book`, `sync_entry_status`, `assign_server_seq`; nueva migración `<ts>_lists.sql`.
- `src/data/db/{write-queue-core,outbox}.ts`, `migrations/` -- `SYNCED_TABLES`, columnas permitidas e inmutables; `0006-lists.ts`.
- `src/data/sync/{pull,engine,push,schema-version}.ts` -- bajada por tabla; `sync_cursors`.
- `src/data/repositories/` -- nuevo `list-repository.ts` (+ `.online.ts`); `session-database.ts`.
- `src/data/hooks/` -- `use-lists.ts`.
- `src/domain/{ids,list}.ts` -- `newListId`, validación y normalización de nombre.
- `src/features/library/LibraryScreen.tsx` -- fila «Mis Listas»; `src/features/lists/` nueva; ruta `app/(tabs)/listas/index.tsx` (oculta, Biblioteca activa como la Ficha).
- `src/ui/{Sheet,TextField,OverflowMenu,Button,EmptyState}.tsx`.
- `tests/sql/*`, `supabase/tests/*`, `tests/web/web-smoke.test.mjs`.

## Tasks & Acceptance

**Execution:**
- [ ] migración Postgres `lists` (+ RLS, trigger `server_seq`, índice único parcial de nombre plegado por usuario vivo), `sync_apply_list`, `sync_push`/`sync_entry_status` por tabla + PGlite/pgTAP (RLS ajena, duplicado, LWW, borrado) -- servidor
- [ ] SQLite `0006-lists.ts`, cola y outbox con `lists` -- base local
- [ ] repositorio + hooks (crear, renombrar, borrar, listar) local y online -- datos
- [ ] bajada de `lists` con cursor y fusión -- sync
- [ ] UI: fila «Mis Listas» en Biblioteca, pantalla Mis Listas con crear / renombrar / borrar -- UI
- [ ] i18n; pruebas Jest; `tests/web/web-smoke.test.mjs` (OPFS y online): crear, duplicado rechazado, renombrar, borrar con confirmación, sin conexión, `sync_push` con `table: 'lists'` -- verificación

**Acceptance Criteria:**
- Given `npm run lint`, `npm test`, `npm run typecheck`, `npm run test:functions`, `npm run test:web`, when se ejecutan, then pasan.
- Given `EXPO_OFFLINE=1 npx expo export --platform android`, `--platform ios` y `npm run web:build`, when se ejecutan, then compilan.

## Spec Change Log

## Review Triage Log

## Design Notes

Nombres únicos: la app compara con la misma función de plegado que el servidor (minúsculas, sin acentos, espacios colapsados). Si dos teléfonos sin red crean el mismo nombre, el segundo queda rechazado en el servidor y se avisa (el Lector lo renombra).

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: verdes
- `npm run typecheck` -- expected: 0 errores
- `npm run test:functions` -- expected: verdes
- `npm run test:web` -- expected: verdes
- `EXPO_OFFLINE=1 npx expo export --platform android` y `--platform ios`, y `npm run web:build` -- expected: compilan
