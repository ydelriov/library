---
title: 'Historia 2.2: Consultar un Libro por ISBN en el Catálogo'
type: feature
created: '2026-12-31'
status: done
baseline_revision: e87552dc615c00816f763dc77041333ac08e2f6a
review_loop_iteration: 0
followup_review_recommended: false
context:
- '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
- '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-library-2026-12-29/DESIGN.md'
- '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-library-2026-12-29/EXPERIENCE.md'
warnings:
- oversized
deferred:
- summary: Límite de uso por Lector en catalog-lookup y caché de ISBN no encontrados.
  evidence: Cualquier Lector autenticado puede hacer consultas ilimitadas que gastan la cuota de Google Books.
  location: supabase/functions/catalog-lookup
  severity: medium
- summary: Regla RLS de lectura por user_books.
  evidence: La tabla user_books llega en la Historia 2.4.
  location: supabase/migrations/20261231000000_catalog.sql
  severity: medium
- summary: Transporte real de PostHog.
  evidence: track() no envía nada hasta que exista EXPO_PUBLIC_POSTHOG_KEY y un transporte.
  location: src/data/analytics/events.ts
  severity: low
- summary: server_seq en authors y book_authors si la sincronización (2.5) lo necesita.
  evidence: Solo books tiene server_seq.
  location: supabase/migrations/20261231000000_catalog.sql
  severity: low
- summary: Pruebas unitarias de IsbnLookup y prueba de navegador de "editar limpia el resultado".
  evidence: Solo hay pruebas de navegador de los caminos principales.
  location: src/features/add-book
  severity: low
- summary: Correr pruebas en GitHub Actions antes de publicar.
  evidence: deploy-web.yml no corre pruebas; previo a esta historia.
  location: .github/workflows/deploy-web.yml
  severity: medium
---

<intent-contract>

## Intent

**Problem:** No existe el Catálogo: no hay tablas de Libros ni forma de consultar un ISBN, y Agregar es una pantalla provisional.

**Approach:** Crear `books`, `authors` y `book_authors` con RLS; normalización de ISBN e ids deterministas en `src/domain` con gemelos en `supabase/functions/_shared`; la Edge Function `catalog-lookup` que responde desde `books` o consulta Google Books y Open Library, guarda el resultado y lo devuelve; y en Agregar un campo de ISBN que muestra portada, título y autor, registrando el evento de analítica sin datos personales.

## Boundaries & Constraints

**Always:** el cliente nunca escribe en `books`, `authors` ni `book_authors` (solo la función con la clave secret, validando el JWT en código); identidad de un Libro con ISBN = UUID v5 de su ISBN-13 normalizado con un namespace fijo del proyecto (AD-4), igual en app y función, probado con los mismos casos; todo lo de red en `src/data` con `Result<T, AppError>` y códigos estables; textos por i18n con la voz de EXPERIENCE; UI con los componentes y tokens de DESIGN.md; analítica solo con ids y códigos (AD-14); funciona en iPhone, Android y web (incluida `/library`).

**Decisiones del fundador:** no hay clave de Google Books guardada: la función funciona sin clave y usa el secreto `GOOGLE_BOOKS_API_KEY` cuando exista; no hay clave de PostHog: el módulo de analítica no envía nada sin `EXPO_PUBLIC_POSTHOG_KEY`; la build no aplica migraciones ni despliega funciones (lo hace el coordinador tras la revisión).

**Never:** guardar el Libro en la Biblioteca (Historia 2.3); búsqueda por texto (2.11) o lote (Épica 10); escáner (2.10); crear Libro a mano (2.9); precios; scraping; la organización Supabase institucional.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| ISBN ya en `books` | ISBN-13 existente | Devuelve el Libro sin llamar fuentes externas; `source = cache` | — |
| ISBN nuevo, encontrado | ISBN válido que Google Books u Open Library conocen | Guarda `books` (`source = 'external'`, `moderation_status = 'approved'`), autores y `book_authors`; devuelve el Libro; `source = google` u `openlibrary` | Si una fuente falla o tarda, usa la otra |
| ISBN-10 o con guiones/espacios | `958-04-2010-X`, `978 958 ...` | Se normaliza a ISBN-13 antes de todo | — |
| Dígito de control inválido | ISBN mal escrito | La app no llama a la función; mensaje en el campo | `catalog_invalid_isbn` |
| No encontrado | Ninguna fuente lo conoce | Resultado vacío con código estable; UI ofrece "Créalo a mano" (deshabilitado hasta la 2.9) | `catalog_not_found` |
| Sin red | Falla de red | Aviso con reintentar | `catalog_network` |
| Función sin JWT válido | POST sin token | 401, nada guardado | — |
| Dos consultas del mismo ISBN a la vez | Carrera | Un solo Libro por `isbn13` (índice único parcial; la segunda lee el existente) | — |
| Portada | Fuente con imagen `http` o sin imagen | URL `https`; sin imagen → portada de texto de DESIGN | — |
| Analítica | Toda consulta terminada | `catalog_lookup_completed` con `source` y `duration_ms`, sin ISBN ni título | Sin clave de PostHog no se envía |

</intent-contract>

## Code Map

- `app/agregar.tsx` -- modal provisional de la 2.1 (cierre único, Esc); aquí va el campo de ISBN y el resultado.
- `src/ui/` -- `tokens.ts`, `Text`, `Button`, `IconButton`, `Screen`, `EmptyState`, `NoticeBanner`, `icons/Icon.tsx`; DESIGN define Campo de texto, Portada, portada de texto y Aviso en línea.
- `src/domain/result.ts` -- `AppErrorCode`, `APP_ERROR_CODES`; agregar `catalog_invalid_isbn`, `catalog_not_found`, `catalog_network`, `catalog_unknown` con textos en `es-CO.json` (prueba de cobertura i18n existente en `tests/i18n-coverage.test.ts`).
- `src/data/supabase/client.ts`, `src/data/supabase/network.ts` -- cliente y clasificación de errores de red a reutilizar.
- `supabase/functions/accept-consent/{index,handler,handler.test}.ts` y `_shared/{secret-key,countries,policy}.ts` -- patrón de Edge Function con handler inyectado y pruebas Deno; `tests/shared-twins.test.ts` compara gemelos app/función.
- `supabase/migrations/20261229000000_profiles_consents.sql` -- `assign_server_seq` y su trigger: reutilizar en `books`.
- `tests/sql/*.test.ts` (PGlite) y `supabase/tests/*.test.sql` (pgTAP) -- patrón de pruebas SQL.
- `src/data/analytics/` -- solo `README.md`; crear `events.ts` (AD-14).
- `package.json` -- `test:functions` hace `deno check` de cada `index.ts`; agregar `catalog-lookup`.
- `tests/web/web-smoke.test.mjs` -- simula Supabase con `page.route`; agregar `functions/v1/catalog-lookup`.

## Tasks & Acceptance

**Execution:**
- [x] `src/domain/isbn.ts` + `supabase/functions/_shared/isbn.ts` + casos compartidos (`tests/fixtures/isbn-cases.json` leído por Jest y Deno) -- ISBN-10 → 13, limpieza, dígito de control -- AC de normalización
- [x] `src/domain/ids.ts` + `supabase/functions/_shared/ids.ts` (dependencia `uuid`; namespace fijo documentado) + casos compartidos -- `bookIdFromIsbn13` idéntico en ambos -- AD-4
- [x] `supabase/migrations/<timestamp>_catalog.sql` -- `books` (id, `isbn13` con índice único parcial, título, subtítulo, editorial, año, páginas, `cover_url`, idioma, `source`, `moderation_status` con `check`, `created_by` FK `on delete set null`, `created_at`, `server_seq` con trigger, `deleted_at`), `authors` (id v5 del nombre normalizado, nombre), `book_authors` (`book_id`, `author_id`, `position`); RLS: lectura de `books` aprobados o propios (la regla "referenciados por sus `user_books`" se agrega cuando exista `user_books`, Historia 2.4); `authors`/`book_authors` legibles si el Libro lo es; sin escritura de clientes -- AD-5, AD-6
- [x] `tests/sql/catalog.test.ts` (PGlite) + `supabase/tests/catalog.test.sql` (pgTAP) -- RLS por rol, unicidad de `isbn13`, `server_seq` -- AC de RLS
- [x] `supabase/functions/catalog-lookup/{index,handler,handler.test,sources}.ts` -- valida JWT, normaliza, busca en `books`, si no consulta Google Books (con clave si existe) y Open Library en paralelo con límite de tiempo, combina, hace upsert por `isbn13` y devuelve `{ book, source }` o `catalog_not_found`; 401/400/405; pruebas Deno con fetch inyectado -- filas de la función
- [x] `src/data/catalog/catalog.ts` + prueba -- `lookupIsbn(raw)`: valida con `src/domain/isbn`, invoca la función, mapea a `Result` y registra el evento -- filas de app
- [x] `src/data/analytics/events.ts` + prueba -- catálogo tipado de eventos `snake_case` y `track()` que no envía sin `EXPO_PUBLIC_POSTHOG_KEY` (transporte PostHog diferido hasta que exista la clave) -- AD-14
- [x] `app/agregar.tsx` (+ componentes en `src/features/add-book/`) -- campo ISBN accesible (teclado numérico, Enter consulta), resultado con Portada o portada de texto, título en Literata, autores, estados cargando, no encontrado, sin red e ISBN inválido -- UI
- [x] `src/domain/result.ts`, `es-CO.json` -- códigos y textos -- i18n
- [x] `package.json` -- `deno check` de `catalog-lookup` -- verificación
- [x] `tests/web/web-smoke.test.mjs` -- Agregar con la función simulada: encontrado, no encontrado, sin red, ISBN inválido no llama a la red -- matriz en navegador
- [x] `docs/setup-google-supabase.md` -- desplegar `catalog-lookup` (`--no-verify-jwt`), secreto opcional `GOOGLE_BOOKS_API_KEY` -- configuración

**Acceptance Criteria:**
- Given `npm run lint`, `npm test`, `npm run typecheck`, `npm run test:functions`, `npm run test:web`, when se ejecutan, then pasan.
- Given `EXPO_OFFLINE=1 npx expo export --platform android`, `--platform ios` y `npm run web:build`, when se ejecutan, then compilan.

## Spec Change Log

## Review Triage Log

### 2026-12-31 — Review pass
- verdicts: 33 findings — high 1, medium 9, low 14, false 2, descriptive 7
- findings:
  - `[high]` `[patch]` Fila pendiente de otro Lector: id sin fila visible y consultas externas repetidas (BH, EC) — la función aprueba la fila pendiente con los datos externos.
  - `[medium]` `[patch]` La etiqueta ISBN se comía los dígitos iniciales (BH) — etiqueta antes de separadores, casos nuevos.
  - `[medium]` `[patch]` ISBN-10 con X imposible de escribir en Android y web (BH) — teclados que permiten X.
  - `[medium]` `[patch]` Borrados visibles por RLS y no distinguidos en la función (BH, EC, VG) — `deleted_at is null` y not_found sin fuentes.
  - `[medium]` `[patch]` Fuente caída + otra "missing" daba no encontrado (EC) — 502 reintentable.
  - `[medium]` `[patch]` 401 mostraba Reintentar inútil (BH, EC) — `catalog_session` con "Volver a entrar".
  - `[medium]` `[patch]` Timeout del cliente menor que el peor caso (BH) — 15 s propio.
  - `[medium]` `[patch]` Mapeo de filas de PostgREST sin prueba (VG) — `stored-book.ts` con prueba.
  - `[medium]` `[patch]` Banner de error 502 sin prueba (VG) — caso de navegador.
  - `[medium]` `[patch]` Resultado viejo junto a un error nuevo; Reintentar con el ISBN viejo; carga atascada si falla (BH, EC) — corregido.
  - `[low]` `[patch]` Corte de texto partía emojis (EC); idioma de Open Library y edición aproximada de Google (BH); TextField con valores de ISBN fijos (BH); texto de sin conexión (BH); uuid sin fijar (BH); esqueleto sin prueba (VG); documentación (BH) — corregidos.
  - `[medium]` `[defer]` Sin límite de uso (BH) — diferido.
  - `[low]` `[defer]` Pruebas unitarias de componentes nuevos (BH) — diferido.
  - `[medium]` `[defer]` CI sin pruebas (VG) — previo.
  - `[low]` `[reject]` "upsert" en la spec (EC) — ahora actualiza filas pendientes; los aprobados no se sobrescriben a propósito.
  - `[false]` `[reject]` Búsqueda automática al escribir y Hoja de Resultado (IA) — decisión de la spec: Enter/Buscar; la Hoja con Guardar llega en la 2.3.
  - descriptivos de alineación (IA, 7): sin acción adicional.

## Design Notes

Un ISBN identifica la edición: el id del Libro es UUID v5 de su ISBN-13, así dos teléfonos que consultan el mismo ISBN llegan al mismo id sin coordinarse. La función prefiere los datos de Google Books y completa huecos con Open Library (por ejemplo, portada o páginas). La prueba de cobertura de ISBN colombianos (P-2) se medirá con el evento `catalog_lookup_completed` cuando exista PostHog.

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: verdes, incluidas pruebas SQL (PGlite), gemelos y catálogo
- `npm run typecheck` -- expected: 0 errores
- `npm run test:functions` -- expected: verdes con `deno check` de las tres funciones
- `npm run test:web` -- expected: verdes
- `EXPO_OFFLINE=1 npx expo export --platform android` y `--platform ios`, y `npm run web:build` -- expected: compilan

## Auto Run Result

- **Cambio:** Catálogo (`books`, `authors`, `book_authors` con RLS y función de guardado), ISBN e ids gemelos app/función, Edge Function `catalog-lookup` (caché, Google Books + Open Library, guarda y devuelve), analítica sin PII y campo de ISBN en Agregar con portada, título y autor.
- **Revisión:** 1 high, 9 medium y 14 low corregidos; 6 diferidos.
- **Verificación:** lint, typecheck, `npm test` (498), `test:functions` (138), pgTAP (36), `test:web` (55), export Android, iOS y web: verdes.
- **Riesgo residual:** Google Books y Open Library reales no se llamaron desde la build (solo fixtures).
