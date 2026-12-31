---
title: 'Historia 2.9: Crear un Libro a mano'
type: 'feature'
created: '2026-12-31'
status: 'in-progress'
baseline_revision: '9bd7655db56e979173311620314be07f1ffa8957'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-2-4-subir-mis-cambios-al-servidor.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-library-2026-12-29/EXPERIENCE.md'
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Problem:** Cuando un ISBN no está en Google Books ni Open Library (frecuente con libros colombianos, p. ej. 978-628…), el Lector no puede tener ese Libro en su Biblioteca: «Créalo a mano» está deshabilitado desde la 2.2.

**Approach:** Formulario «Crear Libro» en Agregar (título y autor obligatorios; editorial, ISBN, páginas y foto de portada opcionales) que guarda de inmediato en la base local el Libro con su id final (UUID v5 del ISBN o UUID v7) y su `user_book`, encolando en el outbox primero la entrada `books`/`submit` y luego la de `user_books`. El motor envía `submit` a una nueva Edge Function `book-submit` (que guarda con `source='community'`, `moderation_status='pending'`, `created_by=auth.uid()`, o devuelve el existente si el ISBN ya está) antes de `sync_push`. La foto se comprime (lado mayor ≤ 1024 px, JPEG) y se sube al bucket `covers` con la misma regla de lectura que su fila de `books`.

## Boundaries & Constraints

**Always:** RLS de `books` ya oculta Pendientes ajenos (2.2): agregar prueba SQL explícita de que otro Lector no ve un Libro comunitario Pendiente ni por consulta directa ni por `catalog-lookup` (la función ya oculta filas no visibles; probarlo); `book-submit` valida el JWT en código (`--no-verify-jwt` + `auth.getUser`), valida campos (título 1–1000, autores 1–20 de 1–500, editorial ≤ 500, páginas 1–100000, ISBN normalizado con `_shared/isbn.ts`, año opcional) y calcula/verifica el id (v5 del ISBN si hay ISBN; si no, acepta el UUID v7 del cliente si no existe aún); si ya hay un Libro con ese ISBN, devuelve el existente sin modificarlo (y el id coincide por ser v5); idempotente (reenviar el mismo submit devuelve lo mismo); autores con `authorIdFromName`; escribe con una función SQL `security definer` solo para `service_role`; el `user_book` se sube solo después de que su `submit` fue aceptado (el motor procesa el outbox en orden de `seq` y no envía entradas `user_books` posteriores a un `submit` pendiente o fallido); error permanente de `submit` → `outbox_dead` para esa entrada y las `user_books` que dependen de ella, con aviso; UI según EXPERIENCE: Campo de texto con etiqueta visible, validación al salir y al enviar, ISBN inválido con mensaje claro, «Guardar» explícito con Selector de Estado, prellenado del ISBN cuando se llega desde «No encontramos este ISBN» (2.2) o desde el Escáner en el futuro; Ficha del creador con Aviso «Solo tú ves este Libro hasta que lo revisemos.» mientras esté Pendiente; funciona sin conexión en móvil y web con OPFS; modo solo con conexión: se envía `book-submit` directo y luego `sync_push`; foto: `expo-image-picker` + `expo-image-manipulator` (instalar con `EXPO_OFFLINE=1 npx expo install`), subida con conexión al bucket `covers/<book_id>.jpg`, `cover_url` del Libro apunta a la URL pública firmada/servida según la regla; sin conexión en nativo la subida queda en el outbox (entrada `covers`/`upload` con la ruta local) detrás del `submit`; en web sin conexión no se permite foto (motivo visible); migración Postgres nueva: función de guardado comunitario, bucket `covers` y políticas de `storage.objects` (lectura si la fila de `books` con ese id es legible por el Lector; escritura solo por la función / service role, o por el creador del Libro Pendiente sobre su propio objeto); la build NO aplica la migración ni despliega (lo hace el coordinador).

**Never:** moderación ni aprobación (Épica 5); Reportar (Épica 5); editar un Libro creado; búsqueda por texto (2.11); Escáner (2.10); scraping.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Crear con ISBN | Título, autor, ISBN válido, Estado | Libro local con id v5(ISBN), `user_book`, outbox `[books submit, user_books upsert]`; entra a la Biblioteca al instante | — |
| Crear sin ISBN | Título, autor | id UUID v7 | — |
| ISBN inválido | «978-628-xxx» mal escrito | Mensaje en el campo; no guarda | — |
| Obligatorios vacíos | Sin título o autor | Mensajes en los campos al enviar | — |
| ISBN ya en el Catálogo | Otro lo creó o existe externo | `book-submit` devuelve el existente sin modificar; el `user_book` apunta a él (mismo id v5) | — |
| Sin conexión | Modo avión | Se guarda local; se sube al volver la red | — |
| Pendiente ajeno | Otro Lector consulta ese ISBN | No lo ve (RLS y `catalog-lookup`) | — |
| Foto | Elige o toma foto | Se comprime ≤ 1024 px JPEG; se sube a `covers/<id>.jpg`; la Ficha la muestra | Fallo de subida → reintento por el outbox (nativo) |
| `submit` rechazado | Datos inválidos en el servidor | `outbox_dead` para el submit y su `user_book`; aviso | — |
| Online | Safari/iPad | `book-submit` y `sync_push` directos; la Ficha muestra «Solo tú ves este Libro…» | Sin red → Guardar deshabilitado con motivo |

</intent-contract>

## Code Map

- `supabase/functions/catalog-lookup/*`, `_shared/{isbn,ids,secret-key,catalog-store-rpc}.ts` -- patrón de Edge Function y gemelos; `book-submit` sigue el mismo patrón (handler inyectado + pruebas Deno).
- `supabase/migrations/20261231000000_catalog.sql` (`books`, `catalog_store_external_book`), `20261231120000_user_books_sync.sql` (`sync_push`, políticas).
- `src/domain/ids.ts` (+ gemela) -- agregar UUID v7 (`uuid` ya instalado) para Libros sin ISBN.
- `src/data/db/{write-queue-core,outbox}.ts`, `migrations/` -- el outbox hoy solo acepta `user_books`; agregar tablas `books` (op `submit`) y `covers` (op `upload`) con columnas congeladas.
- `src/data/sync/{engine,push}.ts` -- enrutar por tabla: `books`/`submit` → `book-submit`; `covers`/`upload` → Storage; `user_books` → `sync_push`; respetar dependencias.
- `src/data/repositories/user-book-repository.ts` (+ `.online.ts`) -- `createCommunityBook(input, status)`.
- `src/features/add-book/{IsbnLookup,SaveToLibrary,BookResult}.tsx`, `app/agregar.tsx` -- «Créalo a mano» hoy deshabilitado; nuevo formulario.
- `app/(tabs)/libro/[id].tsx` + `src/features/book-detail/` -- aviso de Pendiente.
- `src/ui/{TextField,Button,Cover,StatusSelector}.tsx`.
- `tests/web/web-smoke.test.mjs`, `tests/sql/*`, `supabase/tests/*`.

## Tasks & Acceptance

**Execution:**
- [ ] migración `<ts>_community_books.sql` -- función `catalog_submit_community_book` (service_role), bucket `covers` y políticas de `storage.objects`; PGlite + pgTAP (RLS de Pendiente ajeno, idempotencia, ISBN existente devuelto sin modificar) -- servidor
- [ ] `supabase/functions/book-submit/{index,handler,handler.test}.ts` + `deno check` en `test:functions` -- función
- [ ] `src/domain/ids.ts` (+ gemela) -- `newBookId()` v7 -- ids
- [ ] base local: outbox acepta `books`/`submit` y `covers`/`upload`; migración SQLite si hace falta -- outbox
- [ ] motor: enrutado por tabla y dependencias; pruebas (orden, submit fallido bloquea su user_book, idempotencia) -- motor
- [ ] repositorio + hook `useCreateBook` (local y online) -- datos
- [ ] UI: formulario «Crear Libro» en Agregar (desde «Créalo a mano» con ISBN prellenado y desde un acceso «Crear a mano»), foto con compresión, Selector de Estado y Guardar; aviso de Pendiente en la Ficha -- UI
- [ ] i18n; `docs/setup-google-supabase.md` (desplegar `book-submit`, aplicar migración) -- docs
- [ ] `tests/web/web-smoke.test.mjs` -- crear con y sin ISBN (OPFS y online), ISBN inválido, sin conexión y luego subida en orden (`book-submit` antes de `sync_push`), aviso de Pendiente -- navegador

**Acceptance Criteria:**
- Given `npm run lint`, `npm test`, `npm run typecheck`, `npm run test:functions`, `npm run test:web`, when se ejecutan, then pasan.
- Given `EXPO_OFFLINE=1 npx expo export --platform android`, `--platform ios` y `npm run web:build`, when se ejecutan, then compilan.

## Spec Change Log

## Review Triage Log

## Design Notes

El orden lo garantiza el outbox: `submit` y `user_books` se encolan en la misma transacción con `seq` crecientes; el motor no avanza a una entrada `user_books` cuyo `book_id` tenga un `submit` aún sin confirmar. La foto se guarda como archivo local (nativo) y su subida es otra entrada detrás del `submit`; al confirmarse, se actualiza `cover_url` local.

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: verdes
- `npm run typecheck` -- expected: 0 errores
- `npm run test:functions` -- expected: verdes con `deno check` de `book-submit`
- `npm run test:web` -- expected: verdes
- `EXPO_OFFLINE=1 npx expo export --platform android` y `--platform ios`, y `npm run web:build` -- expected: compilan
