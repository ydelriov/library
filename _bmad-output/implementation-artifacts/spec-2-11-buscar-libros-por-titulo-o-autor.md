---
title: 'Historia 2.11: Buscar Libros por título o autor'
type: 'feature'
created: '2026-12-31'
status: 'in-progress'
baseline_revision: 'a457abfa32e9b0aa8346023d594f55ecdfed0f3b'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-2-2-consultar-un-libro-por-isbn.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-library-2026-12-29/EXPERIENCE.md'
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Problem:** Agregar solo busca por ISBN; el Lector que no tiene el Libro a la mano (o cuyo ISBN no aparece) no puede encontrarlo por título o autor.

**Approach:** Convertir el campo de Agregar en un Buscador único (título, autor o ISBN): si el texto es un ISBN válido usa la consulta por ISBN de la 2.2; si no, llama a `catalog-lookup` en modo texto, que combina Google Books, Open Library y Libros comunitarios aprobados del Catálogo, sin duplicados por ISBN. Los resultados se muestran como Filas de libro; tocar uno abre su detalle con Estado y Guardar (2.3), o indica que ya está en la Biblioteca. Sin resultados: mensaje claro y «Crearlo a mano» con el texto prellenado en el título (2.9). Espera de 300 ms tras dejar de escribir y descarte de respuestas viejas. El Escáner suma el acceso «Buscar» (deferido de 2.10).

## Boundaries & Constraints

**Always:** `catalog-lookup` acepta `{ query }` además de `{ isbn }` (mismo JWT en código, mismos códigos de error; `query` de 2 a 200 caracteres tras limpiar, si no → 400 `invalid_query`); en modo texto la función NO guarda nada en `books`: devuelve candidatos `{ isbn13, title, subtitle, authors, publisher, publishedYear, pageCount, coverUrl, language, source: 'google'|'openlibrary'|'catalog', bookId? }` (máx. 20), dedupe por ISBN-13 con preferencia catalog > google > openlibrary y relleno de huecos como `mergeBooks`; resultados externos sin ISBN válido se descartan (no se pueden identificar); Libros del Catálogo: solo aprobados y no borrados (o propios Pendientes del Lector), por `title`/autores con `ilike` normalizado (sin acentos con `unaccent` si está disponible, si no `lower`), vía función SQL `security definer` solo para `service_role` con límite; Google con `GOOGLE_BOOKS_API_KEY` y `country=CO`, `maxResults=20`; Open Library `search.json` con `fields` mínimos y `limit=20`; cada fuente con tiempo límite (4 s); si todas fallan → 502 `sources_unavailable`; si ninguna encuentra → 200 `{ results: [] }`; al elegir un resultado externo, la app consulta por ISBN (2.2, que guarda en el Catálogo) y continúa con el flujo de guardar; un resultado del Catálogo usa su `bookId`; «ya en tu Biblioteca» se marca en la fila (Chip de Estado) y al tocarlo abre su Ficha; Buscador según EXPERIENCE (nombre accesible explícito, «Borrar búsqueda», número de resultados anunciado «8 resultados para "García"», espera 300 ms, < 2 s en 4G); analítica sin PII: `catalog_search_completed` con `result_count`, `duration_ms`, `sources` (sin texto buscado); modo solo con conexión y sin red → Aviso con Reintentar; textos en i18n.

**Never:** guardar candidatos de texto en `books` sin que el Lector elija uno; scraping; búsqueda dentro de la Biblioteca propia (otra historia); paginación (20 bastan en MVP).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Texto | «Cien años» | Tras 300 ms, lista combinada sin duplicados por ISBN; anuncio del conteo | Fuente caída → resultados de las otras |
| ISBN escrito | «9789584200109» | Flujo ISBN de la 2.2 | — |
| Escritura rápida | Cambios sucesivos | Una consulta por pausa; respuestas viejas descartadas | — |
| Elegir externo | Toca resultado con ISBN | Consulta por ISBN (guarda en Catálogo) → detalle con Estado y Guardar | Error → Aviso con Reintentar |
| Elegir del Catálogo | Comunitario aprobado | Detalle con su `bookId` | — |
| Ya en la Biblioteca | Resultado con Libro propio vivo | Chip de Estado en la fila; tocar abre la Ficha | — |
| Sin resultados | Nada encontrado | «No encontramos nada con "…".» + «Crearlo a mano» con el título prellenado | — |
| Texto corto | 1 carácter | No consulta; ayuda «Escribe al menos 2 letras» | — |
| Sin red | Online sin conexión | Aviso + Reintentar | — |
| Escáner | Permiso negado o en cualquier momento | «Buscar» abre Agregar con el Buscador | — |

</intent-contract>

## Code Map

- `supabase/functions/catalog-lookup/{index,handler,sources,stored-book}.ts` + tests -- modo ISBN de la 2.2; agregar modo texto y fuentes de búsqueda.
- `supabase/migrations/` -- nueva función SQL de búsqueda en el Catálogo (`catalog_search_books`).
- `src/data/catalog/catalog.ts` -- `lookupIsbn`; agregar `searchCatalog(query, { signal })`.
- `src/features/add-book/{IsbnLookup,BookResult,SaveToLibrary,CreateBookForm}.tsx`, `app/agregar.tsx` -- campo actual de ISBN; pasa a Buscador.
- `src/ui/{BookRow,TextField,StatusChip,Cover}.tsx` -- filas de resultado.
- `src/data/hooks/use-user-book.ts` / `use-library.ts` -- saber qué resultados ya están en la Biblioteca.
- `src/features/scanner/ScannerScreen.tsx`, `app/escaner.tsx` -- agregar «Buscar».
- `src/data/analytics/events.ts`, `tests/web/web-smoke.test.mjs`.

## Tasks & Acceptance

**Execution:**
- [ ] migración `<ts>_catalog_search.sql` + PGlite/pgTAP -- `catalog_search_books(p_user_id, p_query, p_limit)` (aprobados o propios Pendientes, no borrados, título o autor) -- Catálogo
- [ ] `catalog-lookup` modo texto: `sources.ts` (`searchGoogle`, `searchOpenLibrary`), handler (validación, paralelo con límite, dedupe y mezcla), pruebas Deno -- función
- [ ] `src/data/catalog/catalog.ts` `searchCatalog` + pruebas (mapeo, códigos, abort) -- datos
- [ ] Buscador en Agregar: detección ISBN vs texto, espera 300 ms, descarte de respuestas viejas, lista de resultados con «ya en tu Biblioteca», elegir → detalle/guardar o Ficha, sin resultados → crear a mano con título prellenado (`?crear=1&titulo=`), anuncios accesibles -- UI
- [ ] Escáner: «Buscar» (siempre visible y en permiso negado) -- acceso
- [ ] `catalog_search_completed`; i18n; `docs/setup-google-supabase.md` (redespliegue de `catalog-lookup` y migración) -- analítica y docs
- [ ] `tests/web/web-smoke.test.mjs` -- buscar texto con la función simulada (resultados, conteo anunciado, dedupe), elegir externo → guardar, ya en Biblioteca → Ficha, sin resultados → crear a mano con título, escritura rápida (una sola consulta, sin respuesta vieja) -- navegador

**Acceptance Criteria:**
- Given `npm run lint`, `npm test`, `npm run typecheck`, `npm run test:functions`, `npm run test:web`, when se ejecutan, then pasan.
- Given `EXPO_OFFLINE=1 npx expo export --platform android`, `--platform ios` y `npm run web:build`, when se ejecutan, then compilan.

## Spec Change Log

## Review Triage Log

## Design Notes

La búsqueda por texto no escribe en el Catálogo: solo propone candidatos. El Libro entra al Catálogo cuando el Lector elige uno y la app lo consulta por ISBN (2.2), así se mantiene una sola forma de guardar Libros externos.

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: verdes
- `npm run typecheck` -- expected: 0 errores
- `npm run test:functions` -- expected: verdes
- `npm run test:web` -- expected: verdes
- `EXPO_OFFLINE=1 npx expo export --platform android` y `--platform ios`, y `npm run web:build` -- expected: compilan
