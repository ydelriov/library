---
title: 'Historia 2.8: Ficha del libro'
type: feature
created: '2026-12-31'
status: done
baseline_revision: 89e9cb39d2321b42c77ac55365bdb95ac0afee62
review_loop_iteration: 0
followup_review_recommended: false
context:
- '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
- '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-library-2026-12-29/DESIGN.md'
- '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-library-2026-12-29/EXPERIENCE.md'
deferred:
- summary: Autor como Enlace a la pantalla de Autor y «Reportar» en el Menú «…».
  evidence: Épica 9 y Libros comunitarios (2.9/Épica 5).
  location: src/features/book-detail
  severity: low
- summary: Cuadrícula de Tarjetas desde 1024 px que abran la Ficha.
  evidence: La Biblioteca sigue en lista.
  location: src/features/library
  severity: low
- summary: ISBN con guiones por rangos oficiales.
  evidence: Solo se separa el prefijo 978/979.
  location: src/domain/isbn.ts
  severity: low
- summary: Probar la Ficha en dispositivos reales.
  evidence: Solo Jest y Chromium.
  location: app/(tabs)/libro/[id].tsx
  severity: medium
---

<intent-contract>

## Intent

**Problem:** Un Libro de la Biblioteca solo se ve como Fila; no hay pantalla de detalle ni forma de quitarlo de la Biblioteca, y las épicas siguientes (Listas, Prestado, Dónde comprarlo, progreso, notas) necesitan un lugar donde montarse.

**Approach:** Crear la Ficha del libro como ruta en `app/` (`app/libro/[id].tsx`) compuesta por bloques independientes según EXPERIENCE § Ficha del libro: cabecera con atrás y Menú «…», portada, título, autores, editorial, año, páginas, ISBN, Chip de Estado que abre la Hoja de Estado de la 2.7, y huecos (slots) para secciones futuras; «Quitar de mi Biblioteca» con confirmación explícita que pone `deleted_at` (op `delete`) por la cola; volver a agregar usa `restore` sobre la misma fila.

## Boundaries & Constraints

**Always:** la Ficha se compone en `app/` a partir de bloques de `src/features/*`; ninguna feature importa de otra (el slot es una lista de componentes que `app/` arma; secciones futuras se agregan ahí); dos columnas desde 1024 px (izquierda 320: portada, Estado y acciones; derecha hasta 600: datos) según DESIGN; cambiar Estado reutiliza la Hoja y el Toast con Deshacer de la 2.7 (mismo hook, mismas guardas); «Quitar de mi Biblioteca» en el Menú «…» (Hoja en teléfono con el título del Libro como título; menú anclado en web), confirmación explícita con consecuencia («Se quitará "Título" de tu Biblioteca. Puedes volver a agregarlo cuando quieras.»), al confirmar vuelve a la pantalla anterior con Toast; quitar = op `delete` con `deleted_at` en la misma transacción para `user_books` y sus hijos (hoy no hay hijos; la función de borrado acepta una lista de tablas hijas por `user_book_id` para Listas/Prestado/Sesiones futuras); volver a agregar desde Agregar usa `restore` sobre el mismo id (ya existe en `saveBook`; verificar y probar); modo solo con conexión: mismas acciones por `sync_push`; Fila de la Biblioteca y la Tarjeta abren la Ficha (tocar la fila, no el «…»); la ruta acepta `id` = `book_id`; Libro que no está en la Biblioteca (link directo o quitado) → la Ficha muestra los datos del Catálogo local si existen con «Agregar a mi Biblioteca», o «No encontramos este Libro.» con volver; accesibilidad: título como h1, Estado anunciado, Menú «…» con etiqueta «Más opciones de {título}».

**Never:** Prestado (3.x), Listas (3.x), Dónde comprarlo (4.x), progreso/Empezar a leer (5.x), notas, calificación (posteriores): solo slots vacíos; «Reportar» (2.9/comunitarios); autor como enlace a pantalla de Autor (Épica 9: texto plano por ahora).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Abrir | Toca una Fila | Ficha con portada (o portada de texto), título, autores, editorial, año, páginas, ISBN con guiones, Chip de Estado | Datos faltantes → se omite la línea |
| Cambiar Estado | Chip → Hoja → Leído | Igual que 2.7 (Toast con Deshacer) | — |
| Quitar | «…» → «Quitar de mi Biblioteca» → confirmar | `deleted_at` por la cola (op `delete`), vuelve a Biblioteca con Toast «Quitado de tu Biblioteca.»; desaparece de la lista y de los conteos | Error → Aviso en línea, la Ficha sigue |
| Cancelar | En la confirmación | Nada cambia | — |
| Volver a agregar | Agregar → mismo ISBN → Guardar | `restore` (op `restore`) sobre el mismo id; vuelve a la Biblioteca | — |
| Link directo / quitado | `/libro/<id>` sin fila activa | Datos del Catálogo + «Agregar a mi Biblioteca» (abre Agregar con el Libro) o «No encontramos este Libro.» | — |
| Ancho ≥ 1024 | Web/iPad | Dos columnas | — |
| Online sin red | Solo con conexión | Acciones deshabilitadas con motivo | — |

</intent-contract>

## Code Map

- `app/(tabs)/biblioteca.tsx`, `app/_layout.tsx`, `app/agregar.tsx` -- rutas y guards; la Ficha va en `app/libro/[id].tsx` dentro del guard de sesión.
- `src/features/library/LibraryScreen.tsx` -- Fila con acción «Cambiar Estado», Hoja de Estado, Toast con Deshacer y guardas de 2.7 (extraer a un hook reutilizable, p. ej. `useChangeStatus`, para la Ficha).
- `src/ui/{BookRow,Cover,StatusChip,StatusSheet,Sheet,IconButton,Button,Text,Toast,Screen}.tsx`, `tokens.ts` (`ficha-aside-width` 320, `ficha-main-max` 600).
- `src/data/hooks/{use-user-book,use-library}.ts`, `src/data/repositories/user-book-repository.ts` (+ `.online.ts`) -- `getByBookId`, `setStatus`, `saveBook` (restore); agregar `removeFromLibrary`.
- `src/data/db/write-queue-core.ts` -- op `delete` con `deleted_at`.
- `src/domain/isbn.ts` -- formatear ISBN con guiones (simple: 978-xx-...; si no hay regla de rangos, mostrar los 13 dígitos agrupados 3-10).
- `tests/web/web-smoke.test.mjs`.

## Tasks & Acceptance

**Execution:**
- [x] `src/data/repositories/*` + hook `useRemoveFromLibrary` -- `removeFromLibrary(bookId)` = op `delete` (`deleted_at`) en una transacción con tablas hijas registradas (lista vacía hoy); local y online; pruebas -- quitar
- [x] prueba de `restore` sobre el mismo id al volver a agregar (local y online) -- restore
- [x] `src/features/library/use-change-status.ts` -- extraer de LibraryScreen la lógica de 2.7 (Hoja, Toast, guardas) para reutilizarla -- reutilización
- [x] `src/features/book-detail/` -- bloques: `BookHeader`, `BookFacts`, `BookStatusBlock`, `BookMoreMenu` + confirmación -- Ficha
- [x] `app/libro/[id].tsx` -- compone los bloques y los slots en dos columnas desde 1024 px; estados no encontrado / fuera de la Biblioteca -- ruta
- [x] `src/features/library/LibraryScreen.tsx` / `BookRow` -- tocar la fila abre la Ficha -- navegación
- [x] i18n y pruebas Jest (bloques, hook de quitar); `tests/web/web-smoke.test.mjs` (OPFS y online): abrir Ficha, ver datos, cambiar Estado, quitar con confirmación y verlo desaparecer, volver a agregar (restore, mismo id en `sync_push`), dos columnas a 1280 px, link directo a un Libro quitado -- verificación

**Acceptance Criteria:**
- Given `npm run lint`, `npm test`, `npm run typecheck`, `npm run test:functions`, `npm run test:web`, when se ejecutan, then pasan.
- Given `EXPO_OFFLINE=1 npx expo export --platform android`, `--platform ios` y `npm run web:build`, when se ejecutan, then compilan.

## Spec Change Log

## Review Triage Log

### 2026-12-31 — Review pass
- verdicts: 33 findings — high 1, medium 12, low 9, false 0, descriptive 11 (+4 deferred)
- findings:
  - `[high]` `[patch]` Fila viva sin copia del Catálogo mostraba «No encontramos» sin poder quitarla (EC) — Ficha mínima con «…».
  - `[medium]` `[patch]` Sin barra de navegación en la Ficha (coordinador) — ruta oculta dentro de las pestañas, Biblioteca marcada.
  - `[medium]` `[patch]` ids inválidos daban error con Reintentar inútil (EC) — «No encontramos» sin consultar.
  - `[medium]` `[patch]` Quitar sin guarda de doble toque, sin progreso, sin Deshacer, fallo sin prueba (BH, EC, VG) — corregido con pruebas.
  - `[medium]` `[patch]` /agregar?libro= sobrescribía el Estado de un Libro ya guardado (EC) — «Ya está en tu Biblioteca».
  - `[medium]` `[patch]` Pantallas en blanco mientras cargan (BH) — LoadingIndicator.
  - `[medium]` `[patch]` Deshacer tras desmontar con datos congelados (EC) — relee la fila.
  - `[medium]` `[patch]` Cascada a tablas hijas sin prueba; aviso solo de user_books (VG, BH) — pruebas local y online; aviso por tabla.
  - `[medium]` `[patch]` RLS de Libros quitados sin prueba (BH) — aserción PGlite.
  - `[medium]` `[patch]` OverflowMenu: flecha arriba, foco de vuelta, aria-expanded (BH) — corregidos con prueba.
  - `[low]` `[patch]` Pista de la fila, rol sin href, activate con fila abierta; helpers duplicados; gemelo formatIsbn13 sin prueba (BH, EC) — corregidos.
  - `[low]` `[defer]` Autor como enlace y Reportar; cuadrícula; ISBN por rangos; dispositivos reales.
  - descriptivos de alineación (IA, 11): sin acción adicional.

## Design Notes

Slots: `app/libro/[id].tsx` arma `sections = [<BookStatusBlock/>, /* Prestado 3.x */, /* Progreso 5.x */, /* Listas 3.x */, /* Dónde comprarlo 4.x */, /* Notas */]`; cada épica agrega su bloque desde su propia feature sin que `book-detail` la importe.

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: verdes
- `npm run typecheck` -- expected: 0 errores
- `npm run test:functions` -- expected: verdes
- `npm run test:web` -- expected: verdes
- `EXPO_OFFLINE=1 npx expo export --platform android` y `--platform ios`, y `npm run web:build` -- expected: compilan

## Auto Run Result

- **Cambio:** Ficha del libro en `app/(tabs)/libro/[id].tsx` compuesta por bloques independientes y slots; datos del Libro, Chip de Estado con Hoja y Deshacer, «Quitar de mi Biblioteca» con confirmación y Deshacer (op delete con cascada a hijos), volver a agregar por restore; dos columnas desde 1024 px con barra/riel visibles.
- **Revisión:** 1 high, 12 medium y 9 low corregidos; 4 diferidos.
- **Verificación:** lint, typecheck, `npm test` (874), `test:functions` (148), `test:web` (73), export Android, iOS y web: verdes.
- **Riesgo residual:** sin prueba en dispositivo real.
