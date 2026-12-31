---
title: 'Historia 3.1: Marcar un Libro como Prestado'
type: 'feature'
created: '2026-12-31'
status: 'in-review'
baseline_revision: '3dcea15fc1cea59a982ea35fb19fe5f8e3b963c7'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-library-2026-12-29/EXPERIENCE.md'
deferred: []
---

<intent-contract>

## Intent

**Problem:** El Lector no puede anotar a quién le prestó un Libro ni desde cuándo, y no hay forma de ver juntos los Libros prestados.

**Approach:** Agregar `loaned_to` y `loaned_since` a `user_books` (Postgres y SQLite en el mismo commit, aditivo) con reloj por columna en `sync_push` y en la bajada; la Fila Prestado en la Ficha (solo Tengo, Leyendo, Leído) que abre una Hoja «Prestado» (¿A quién? obligatorio, Desde con hoy por defecto, Guardar; con marca existente, «Ya me lo devolvieron» con Toast y Deshacer); al pasar a Quiero o Abandonado la marca se quita con Toast y Deshacer (decisión de la historia sobre el [ASSUMPTION] de UX); filtro «Prestados» en la Biblioteca con a quién y desde cuándo; nunca el nombre en analítica ni errores.

## Boundaries & Constraints

**Always:** escrituras por la cola (local) o `sync_push` (online), una entrada con `columns` {loaned_to, loaned_since} y su `field_clock`; quitar la marca = ambas columnas a null en una sola escritura; al cambiar a Quiero/Abandonado, la misma escritura del Estado incluye limpiar la marca (una transacción, una entrada de outbox con las tres columnas), y el Deshacer restaura Estado y marca; `loaned_to` 1–100 caracteres tras limpiar; `loaned_since` fecha (YYYY-MM-DD) no futura; validación en servidor (`sync_apply_user_book` acepta las columnas nuevas con checks; ambas null o ambas con valor); la bajada (`pull.ts`) trae y fusiona las dos columnas con la regla de outbox pendiente; modo online igual; el bloque de la Ficha es una feature propia (`src/features/loan/`) montada en `asideSlots` desde `app/`; la fecha se muestra en es-CO («desde el 3 de enero»; con año si no es el actual); privacidad: el nombre nunca va a `track`, logs ni errores (prueba que lo verifique); filtro «Prestados» como chip adicional con conteo, combinable solo como filtro único (no se cruza con Estado) y recordado como los demás; Fila de la Biblioteca muestra «Prestado a Ana» en los resultados del filtro; accesibilidad: la Fila Prestado es un botón con etiqueta «Prestado a Ana desde el 3 de enero» o «Prestado: no».

**Never:** recordatorios o notificaciones de devolución; historial de préstamos; compartir con la otra persona; mostrar la marca en Quiero/Abandonado.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Marcar | Leído → Fila Prestado → «Ana», hoy → Guardar | Ficha: «Prestado a Ana desde el 31 de diciembre»; filtro Prestados lo incluye | Nombre vacío → error en el campo |
| Editar | Con marca → cambiar a «Ana María» | Se actualiza | — |
| Devuelto | «Ya me lo devolvieron» | Marca borrada; Toast con Deshacer | — |
| Quiero/Abandonado | Libro Prestado cambia de Estado | Estado + marca quitada en una escritura; Toast «Guardado en Quiero. Se quitó el préstamo.» con Deshacer que restaura ambos | — |
| Estado no válido | Quiero o Abandonado | Sin Fila Prestado | — |
| Fecha futura | Elige mañana | Rechazada en el campo | — |
| Sin conexión | Modo avión | Funciona y se sube luego | Online sin red → deshabilitado con motivo |
| Otro teléfono | Marca en A | B la recibe en la bajada | — |
| Analítica | Cualquier evento | Sin `loaned_to` | — |

</intent-contract>

## Code Map

- `supabase/migrations/20261231120000_user_books_sync.sql` (`sync_apply_user_book`, `sync_entry_status`, `writable`) -- nueva migración aditiva que redefine esas funciones con las columnas nuevas.
- `src/data/db/migrations/` -- `0005-loans.ts` (columnas en SQLite).
- `src/data/db/write-queue-core.ts` -- columnas permitidas de `user_books`.
- `src/data/repositories/user-book-repository.ts` (+ `.online.ts`) -- `setLoan`, `clearLoan`, `setStatus` que limpia la marca; `listLibrary` con las columnas.
- `src/data/sync/pull.ts` -- columnas en la bajada y la fusión.
- `src/domain/` -- tipo `Loan` y validación.
- `src/features/library/{use-change-status,library-filter,LibraryScreen}.ts(x)` -- Deshacer de Estado con marca; filtro Prestados.
- `app/(tabs)/libro/[id].tsx` -- `asideSlots`.
- `src/ui/{Sheet,TextField,Button,Toast}.tsx`; selector de fecha: `@react-native-community/datetimepicker` si hace falta (instalar con `EXPO_OFFLINE=1 npx expo install`), en web `<input type="date">`.
- `tests/sql/user-books-sync.test.ts`, `supabase/tests/user_books_sync.test.sql`, `tests/web/web-smoke.test.mjs`.

## Tasks & Acceptance

**Execution:**
- [x] migración Postgres `<ts>_loans.sql` (columnas con checks, `sync_apply_user_book`/`sync_entry_status` con `loaned_to`/`loaned_since`) + PGlite/pgTAP -- servidor
- [x] migración SQLite `0005-loans.ts` + prueba -- base local
- [x] repositorio local y online + hooks (`useSetLoan`, `useClearLoan`; `useLoan` no hizo falta: la marca viene en `UserBook.loan`, que la Ficha ya lee); `setStatus` a Quiero/Abandonado limpia la marca en la misma escritura -- datos
- [x] bajada con las columnas y fusión -- sync
- [x] `src/features/loan/` -- `LoanRow` y `LoanSheet` (nombre, fecha, Guardar, «Ya me lo devolvieron»), montados en la Ficha -- UI
- [x] Toast con Deshacer al quitar la marca o al cambiar a Quiero/Abandonado -- UI
- [x] filtro «Prestados» y fila con «Prestado a …» -- Biblioteca
- [x] i18n; prueba de privacidad (eventos de analítica y logs sin el nombre) -- privacidad
- [x] `tests/web/web-smoke.test.mjs` (OPFS y online): marcar, ver en la Ficha y en el filtro, devolver con Deshacer, cambiar a Quiero quita la marca con Deshacer que la restaura, entrada en `sync_push` con las columnas -- navegador

**Acceptance Criteria:**
- Given `npm run lint`, `npm test`, `npm run typecheck`, `npm run test:functions`, `npm run test:web`, when se ejecutan, then pasan.
- Given `EXPO_OFFLINE=1 npx expo export --platform android`, `--platform ios` y `npm run web:build`, when se ejecutan, then compilan.

## Spec Change Log

## Review Triage Log

## Design Notes

Decisión: la historia manda sobre el [ASSUMPTION] de UX — al pasar a Quiero o Abandonado la marca se quita (no se oculta), con Deshacer. La línea «Prestado oculto» de EXPERIENCE no se implementa.

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: verdes
- `npm run typecheck` -- expected: 0 errores
- `npm run test:functions` -- expected: verdes
- `npm run test:web` -- expected: verdes
- `EXPO_OFFLINE=1 npx expo export --platform android` y `--platform ios`, y `npm run web:build` -- expected: compilan
