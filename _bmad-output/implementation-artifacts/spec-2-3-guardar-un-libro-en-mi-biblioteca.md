---
title: 'Historia 2.3: Guardar un Libro en mi Biblioteca con un Estado'
type: feature
created: '2026-12-31'
status: done
baseline_revision: 09bb8734394f844aa11d58fa424886f5c5e54990
review_loop_iteration: 0
followup_review_recommended: false
context:
- '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
- '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-library-2026-12-29/EXPERIENCE.md'
warnings:
- oversized
deferred:
- summary: Biblioteca con LEFT JOIN o marcador cuando llegue un user_books sin su copia de books (bajada, 2.5).
  evidence: listLibrary usa JOIN interno; hoy la copia se escribe en la misma transacción.
  location: src/data/repositories/user-book-repository.ts
  severity: medium
- summary: Cambiar Estado desde la Fila (deslizar / «…») y desde la Ficha; Toast con Deshacer.
  evidence: EXPERIENCE lo ubica en la Ficha y la Fila (2.7, 2.8).
  location: src/features/library
  severity: medium
- summary: Selector de Estado como lista de botones con aria-pressed en la Hoja de Estado.
  evidence: En Agregar es un grupo de radios con Guardar explícito (decisión de la spec); la Hoja de la Ficha sigue EXPERIENCE.
  location: src/ui/StatusSelector.tsx
  severity: low
- summary: Prueba del estado de error de lectura de Biblioteca y su Reintentar.
  evidence: use-library.test.tsx no provoca fallos de lectura.
  location: src/data/hooks
  severity: low
- summary: Verificar la cola exclusiva en iPhone y Android reales.
  evidence: Solo probada con el adaptador node:sqlite.
  location: src/data/db/write-queue.ts
  severity: medium
---

<intent-contract>

## Intent

**Problem:** El Lector ve el Libro que encontró (Historia 2.2) pero no puede guardarlo: no existen `user_books`, la cola de escritura ni el outbox, y Biblioteca es un estado vacío fijo.

**Approach:** Crear en la base local por Lector (Historia 1.7) las tablas `books`, `authors`, `book_authors`, `user_books`, `outbox` y `outbox_dead`; una cola de escritura serializada en `src/data/db` (nativo: `withExclusiveTransactionAsync`; web: cola en memoria + `withTransactionAsync`) que en una sola transacción escribe la fila, su `field_clock` y una entrada de outbox; un repositorio `UserBookRepository`; en Agregar el Selector de Estado y "Guardar"; y en Biblioteca la lista viva leída desde SQLite con el bus de cambios.

## Boundaries & Constraints

**Always:** AD-2 y AD-3 tal cual (una sola cola; `field_clock` columna → `client_updated_at` ISO; outbox con `seq`, `table`, `row_id`, `op` `upsert`/`delete`/`restore`, `columns` cambiadas y congeladas en JSON); id de `user_books` = UUID v5 de `user_id` + `book_id` (nuevo `userBookId` en `src/domain/ids.ts` y su gemela `_shared/ids.ts`, con casos compartidos y namespace fijo documentado); columnas comunes (`id`, `user_id`, `created_at`, `client_updated_at`, `field_clock`, `server_seq`, `deleted_at`); Estados solo como códigos `want`/`own`/`reading`/`read`/`abandoned` (`src/domain`), etiquetas por i18n; migración SQLite nueva (`0002`) por `PRAGMA user_version`; las features usan hooks de `src/data`, nunca SQL; UI con componentes y tokens de DESIGN y textos de EXPERIENCE (Selector de Estado, Chip de Estado, Fila de libro, Toast «Guardado en Tengo.»); sin red funciona igual (NFR-2).

**Modo solo con conexión** (Safari/WebKit y GitHub Pages, `use-database-mode` = online): no hay SQLite; guardar necesita `user_books` en Postgres y `sync_push`, que llegan en la Historia 2.4. En 2.3 ese modo muestra el resultado de la 2.2 con "Guardar" deshabilitado (`aria-disabled`) y el motivo «Pronto podrás guardar libros en este navegador.»; Biblioteca mantiene su estado vacío con ese mismo aviso. La 2.4 completa la variante online.

**Never:** subir al servidor ni tablas Postgres (2.4); bajada (2.5); filtros, buscador y Listas de Biblioteca (2.7, Épica 3); Ficha del libro (2.8); Toast con Deshacer (llega con la Ficha); duplicar SQL fuera de `src/data/db` y `src/data/repositories`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Guardar nuevo | Resultado de la 2.2, Estado elegido, "Guardar" | Una transacción: `books`/`authors`/`book_authors` locales (copia del Catálogo), `user_books` (id v5, `status`), `field_clock` de cada columna, una entrada de outbox `upsert` con columnas congeladas; Toast «Guardado en {Estado}.»; Agregar se cierra y vuelve a la pestaña de origen | Fallo de la transacción → nada escrito, aviso en línea con Reintentar |
| Ya en la Biblioteca | Libro que el Lector ya guardó | El Selector muestra su Estado actual; "Guardar" actualiza solo `status` (outbox con `columns: ["status"]`) | — |
| Cambiar Estado sin red | Modo avión, Libro guardado | Cambio visible al instante; entrada en outbox | — |
| Borrado lógico previo | `user_books` con `deleted_at` | Guardar de nuevo hace `restore` (op `restore`, `deleted_at` null) | — |
| Biblioteca | Libros guardados | Lista de Filas de libro (portada, título, autores, Chip de Estado), más recientes primero; se refresca sola por el bus de cambios de `user_books` | Vacía → estado vacío actual |
| Web con OPFS | `crossOriginIsolated` | Misma conducta con la variante web de la cola | — |
| Solo con conexión | Safari / GitHub Pages | "Guardar" deshabilitado con motivo; Biblioteca vacía con aviso | — |
| Escrituras concurrentes | Dos guardados seguidos rápidos | La cola las serializa; `seq` estrictamente creciente | — |

</intent-contract>

## Code Map

- `src/data/db/{database.ts,open-database.ts,open-database.web.ts,migrate.ts,case.ts,change-bus.ts,session-database.ts}` -- base local por Lector, migraciones por `user_version`, conversión snake/camel, bus de cambios por tabla y guarda de generación de sesión; aquí va la cola de escritura (`write-queue.ts` + variante `.web.ts`).
- `src/data/db/migrations/{index,types,0001-profiles}.ts` -- agregar `0002-library.ts`.
- `src/data/repositories/profile-repository.ts` -- patrón de repositorio local/online y emisión al bus.
- `src/data/hooks/{use-profile,use-database-mode}.ts` -- patrón de hook que lee y se suscribe al bus; modo local/online.
- `src/data/db/__tests__/` y el adaptador `node:sqlite` de las pruebas -- correr el motor con ambas variantes de cola.
- `src/domain/ids.ts` + `supabase/functions/_shared/ids.ts` + `tests/fixtures/ids-cases.json` + `tests/shared-twins.test.ts` -- `userBookId`.
- `src/data/catalog/catalog.ts` -- tipo del Libro devuelto por `catalog-lookup` (lo que se copia a SQLite).
- `src/features/add-book/{IsbnLookup,BookResult}.tsx` y `app/agregar.tsx` -- resultado donde va el Selector de Estado y "Guardar".
- `app/(tabs)/biblioteca.tsx` -- hoy estado vacío; pasa a la lista.
- `src/ui/` -- `Cover`, `Button`, `NoticeBanner`, `EmptyState`, tokens de Estado (`status-*` en `tokens.ts`); crear `StatusChip`, `StatusSelector`, `BookRow`, `Toast` según DESIGN/EXPERIENCE.

## Tasks & Acceptance

**Execution:**
- [x] `src/domain/reading-status.ts` + prueba -- los cinco códigos y su guarda de tipo -- AC de Estados
- [x] `src/domain/ids.ts` + gemela + fixtures -- `userBookId(userId, bookId)` (UUID v5, namespace fijo nuevo) -- id determinista
- [x] `src/data/db/migrations/0002-library.ts` -- tablas locales `books`, `authors`, `book_authors` (copia de lectura del Catálogo), `user_books` (columnas comunes + `book_id`, `status` con check), `outbox` (`seq` autoincremental, `table`, `row_id`, `op`, `columns` JSON, `created_at`), `outbox_dead`; índices `user_books(user_id, deleted_at)` -- esquema local
- [x] `src/data/db/write-queue.ts` + `write-queue.web.ts` + pruebas para ambas -- `enqueueWrite(db, mutation)` serializado: fila + `field_clock` + outbox en una transacción; emite al bus tras confirmar -- AD-2
- [x] `src/data/repositories/user-book-repository.ts` + pruebas -- `saveBook(catalogBook, status)` (upsert/restore/cambio de Estado), `setStatus`, `listLibrary()`; copia del Libro y autores en la misma transacción -- filas de la matriz
- [x] `src/data/hooks/use-library.ts`, `use-user-book.ts` + pruebas -- lectura viva por bus; en modo online devuelven `unavailable` -- Biblioteca y Selector
- [x] `src/ui/{StatusChip,StatusSelector,BookRow,Toast}.tsx` -- según DESIGN/EXPERIENCE (Selector como grupo de radios accesible; Toast `role="status"`, 4 s) -- componentes
- [x] `src/features/add-book/` + `app/agregar.tsx` -- Selector de Estado y "Guardar" bajo el resultado; al guardar Toast y cierre a la pestaña de origen; modo online con "Guardar" deshabilitado y motivo -- UI de guardar
- [x] `app/(tabs)/biblioteca.tsx` + `src/features/library/` -- lista de Filas de libro desde el hook; vacía → estado vacío; online → aviso -- UI de Biblioteca
- [x] `src/i18n/locales/es-CO.json` -- etiquetas de Estado, "Guardar", Toast, avisos -- i18n
- [x] `tests/web/web-smoke.test.mjs` -- en el servidor de pruebas con COOP/COEP (OPFS): buscar ISBN simulado, elegir Tengo, Guardar → Toast y el Libro en Biblioteca con Chip «Tengo»; cambiar a Leído; recargar y sigue ahí; sin headers (online): "Guardar" deshabilitado con motivo -- matriz en navegador

**Acceptance Criteria:**
- Given `npm run lint`, `npm test`, `npm run typecheck`, `npm run test:functions`, `npm run test:web`, when se ejecutan, then pasan.
- Given `EXPO_OFFLINE=1 npx expo export --platform android`, `--platform ios` y `npm run web:build`, when se ejecutan, then compilan.

## Spec Change Log

## Review Triage Log

### 2026-12-31 — Review pass
- verdicts: 38 findings — high 1, medium 10, low 13, false 3, descriptive 7 (+4 deferred)
- findings:
  - `[high]` `[patch]` Error de lectura dejaba Guardar activo con Quiero y sobrescribía el Estado (BH, EC) — aviso con Reintentar y Guardar deshabilitado.
  - `[medium]` `[patch]` Selector mostraba Quiero mientras cargaba (BH) — sin selección y deshabilitado.
  - `[medium]` `[patch]` Doble toque guardaba dos veces; actualización tras desmontar (EC) — ref en vuelo y guarda de montaje.
  - `[medium]` `[patch]` Cierre de sesión con escritura pendiente (EC) — drenar la cola antes de cerrar, con prueba.
  - `[medium]` `[patch]` Escritura de perfil intercalada en la transacción web (EC) — pasa por la cola.
  - `[medium]` `[patch]` Adaptador de prueba no distinguía txn de db (VG, BH) — txn distinto y db bloqueada durante la transacción.
  - `[medium]` `[patch]` Guardia de columnas y coherencia op/deleted_at (BH) — reforzadas con pruebas.
  - `[medium]` `[patch]` Reloj con empates de milisegundos (BH) — reloj monótono; sin esperas en pruebas.
  - `[medium]` `[patch]` Toast no anunciado en iOS; Toast viejo al desbloquear; sin prueba de ocultar (BH, EC, VG) — announceForAccessibility, pausa, expiración y pruebas.
  - `[medium]` `[patch]` Fallo de guardado sin prueba de aviso (VG) — prueba de componente.
  - `[medium]` `[patch]` ids sin normalizar en columnas (BH, EC) — normalizados.
  - `[low]` `[patch]` Guardar sin cambios decía «Guardado» y reescribía (BH, EC) — «Ya estaba en …» sin escrituras.
  - `[low]` `[patch]` Interfaz Database con método exclusivo obligatorio (BH); use-local-query sin repositorio (EC); Home/End, nombre doble e ids fijos del Selector (BH); texto i18n duplicado y caso gemelo Deno (BH) — corregidos.
  - `[medium]` `[defer]` user_books sin copia de books (BH) — 2.5.
  - `[medium]` `[defer]` Cambiar Estado desde Fila/Ficha y Deshacer (IA) — 2.7/2.8.
  - `[low]` `[defer]` Prueba de error de Biblioteca (VG).
  - `[low]` `[reject]` created_at al restaurar (EC) — columna común inmutable; el orden por fecha de alta original es aceptable.
  - `[low]` `[reject]` Claves foráneas locales (BH) — la copia del Catálogo y la bajada llegan en orden independiente.
  - `[false]` `[reject]` Radios vs botones en Agregar (IA) — decisión explícita de la spec; diferido para la Hoja de la Ficha.
  - descriptivos de alineación (IA, 7): sin acción adicional.

## Design Notes

`field_clock` es un objeto JSON columna → `client_updated_at` (ISO, reloj del teléfono) de la última escritura local de esa columna; la 2.4 lo envía en `sync_push` para LWW por columna. Las `columns` del outbox se congelan al encolar (valores, no referencias), así un cambio posterior no altera una entrada pendiente. La copia local de `books` no entra al outbox: es Catálogo de solo lectura (lo baja la 2.5).

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: verdes, con el motor de la cola en ambas variantes
- `npm run typecheck` -- expected: 0 errores
- `npm run test:functions` -- expected: verdes (gemela de ids)
- `npm run test:web` -- expected: verdes
- `EXPO_OFFLINE=1 npx expo export --platform android` y `--platform ios`, y `npm run web:build` -- expected: compilan

## Auto Run Result

- **Cambio:** base local con Catálogo, `user_books`, outbox y `outbox_dead`; cola de escritura serializada (nativo exclusiva, web en memoria) con `field_clock` y outbox en una transacción; repositorio y hooks vivos; Selector de Estado, Guardar y Toast en Agregar; Biblioteca con Filas de libro. Modo solo con conexión: Guardar deshabilitado con motivo hasta la 2.4.
- **Revisión:** 1 high, 10 medium y 13 low corregidos; 4 diferidos.
- **Verificación:** lint, typecheck, `npm test` (590), `test:functions` (144), `test:web` (57), export Android, iOS y web: verdes.
- **Riesgo residual:** cola exclusiva sin probar en dispositivo real.
