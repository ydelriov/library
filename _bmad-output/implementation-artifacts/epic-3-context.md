# Epic 3 Context: Organizar mi Biblioteca con Listas y Prestados

<!-- Generated from planning artifacts. Regenerate with compile-epic-context if planning docs change. -->

## Goal

El Lector agrupa sus Libros en Listas propias (p. ej. «Para regalar») y anota a quién prestó un Libro y desde cuándo, todo desde la Ficha y la Biblioteca, con o sin conexión. Completa el recorrido «organizar mi Biblioteca» (UJ-3) y cierra la parte de Biblioteca del hito H1. No hay infraestructura nueva: todo escribe por la cola de escritura y el outbox de la Épica 2, sube por `sync_push` y baja por el cursor `server_seq`; la épica extiende ese motor a nuevas columnas (Prestado) y a dos tablas nuevas (`lists`, `list_books`). Nada de esto es visible para otros Lectores.

## Stories

- Story 3.1: Marcar un Libro como Prestado
- Story 3.2: Crear, renombrar y borrar Listas
- Story 3.3: Agregar y quitar Libros de Listas
- Story 3.4: Ver una Lista

## Requirements & Constraints

- **Prestado:** nota privada (a quién, desde cuándo; fecha de hoy por defecto) solo para Libros en Tengo, Leyendo o Leído; «Me lo devolvieron» la quita; filtro «Prestados» en la Biblioteca que muestra a quién y desde cuándo.
- **Listas:** crear, renombrar y borrar; nombre vacío o repetido entre las Listas del Lector se rechaza con mensaje claro; un Libro puede estar en varias; pertenecer a una Lista nunca cambia el Estado; borrar una Lista (con confirmación) no toca sus Libros ni su Estado; Listas privadas.
- **Ver una Lista:** conteo de Libros por Lista; detalle con solo sus Libros y su Estado, leído de SQLite; tocar abre la Ficha; Lista vacía explica cómo agregar desde la Ficha.
- **Sin conexión y sin pérdidas:** Listas y Prestado funcionan offline y se sincronizan solos; ningún cambio se pierde por conflicto ni por cerrar sesión.
- **Privacidad:** el nombre de la persona del Prestado nunca va en analítica ni en reportes de error (solo ids y códigos); nombres de Lista tampoco.
- **Accesibilidad:** VoiceOver/TalkBack y teclado en web cubren UJ-3; cada Lista anuncia nombre y número de Libros; tamaño de letra del sistema; contraste WCAG AA.
- **Transversal:** iPhone, Android y web; textos `es-CO` por i18n; USD 0/mes.
- **Diferencias entre documentos (mandan las historias del archivo de épicas):** (1) al pasar un Libro Prestado a Quiero o Abandonado, la historia quita la marca con Toast «Deshacer»; el diseño UX suponía conservarla oculta con una línea persistente. (2) La historia rechaza nombres de Lista repetidos; el diseño UX suponía permitirlos con advertencia. Confirmar en el spec de cada historia.

## Technical Decisions

- **Forma de datos:** Prestado son columnas de `user_books` (`loaned_to`, `loaned_since`), no una tabla. `lists` (columnas comunes + `name`) y `list_books` (`list_id`, `user_book_id` + columnas comunes), ambas con `user_id` y RLS `user_id = auth.uid()`; escrituras solo por `sync_push`. Migración Postgres aditiva en `supabase/migrations/` y migración SQLite numerada en `src/data/db/migrations/` en el mismo commit, con prueba SQL de RLS en `supabase/tests/`.
- **Ids:** `lists` = UUID v7 (`expo-crypto`); `list_books` = UUID v5 de `list_id` + `user_book_id` en `src/domain/ids.ts` (y gemela en `supabase/functions/_shared/ids.ts` si aplica). Volver a agregar un Libro quitado = op `restore` de la misma fila; borrar = `deleted_at` (pegajoso).
- **Cascadas (AD-3):** borrar una Lista pone `deleted_at` en la Lista (sus `list_books` quedan ocultos por la consulta que filtra el `deleted_at` del padre, o se borran en la misma transacción; decidir en 3.2). Quitar un Libro de la Biblioteca borra sus `list_books` en la misma transacción.
- **Dónde enchufa con lo que dejó la Épica 2:**
  - **Ficha** `app/(tabs)/libro/[id].tsx`: `asideSlots` (columna izquierda ≥ 1024 px, bajo el Estado) recibe la Fila Prestado; `mainSlots` (columna derecha) recibe el bloque «En tus Listas». Cada bloque vive en su propia feature (p. ej. `src/features/lists`, Prestado en su feature); `book-detail` no los importa, la composición está en `app/`.
  - **Cascada** `USER_BOOK_CHILD_TABLES` en `src/data/repositories/user-book-repository.ts` (hoy vacío): agregar `'list_books'`; lo usan también `user-book-repository.online.ts` (variante web sin SQLite). Prestado no va aquí (son columnas del mismo `user_books`).
  - **Cola y outbox** `src/data/db/write-queue-core.ts`: ampliar `SyncedTable`/`SYNCED_TABLES` con `lists` y `list_books`; `IMMUTABLE_COLUMNS` (hoy `user_id`, `book_id`, `created_at`) debe cubrir `list_id`/`user_book_id`. `pendingColumns` (`outbox.ts`) ya es por tabla.
  - **Subida** `supabase/migrations/20261231120000_user_books_sync.sql`: `sync_push` hoy llama solo `sync_apply_user_book`, que rechaza otra `table` y limita columnas con el arreglo `writable`. Nueva migración: `create or replace` de `sync_apply_user_book` con `loaned_to`/`loaned_since` (LWW por columna con `field_clock`), funciones `sync_apply_*` para `lists` y `list_books` (que validen pertenencia al Lector) y despacho por `table` en `sync_push`. Revisar si cambia `SYNC_SCHEMA_VERSION` (`src/data/sync/schema-version.ts`) / `server_schema_version`.
  - **Bajada** `src/data/sync/pull.ts`: `PULL_USER_BOOK_COLUMNS` y `MERGED_COLUMNS`/`columnValue` deben incluir las columnas de Prestado; `lists` y `list_books` necesitan su propia bajada con cursor en `sync_cursors` (como `USER_BOOKS_CURSOR`), sin pisar columnas con outbox pendiente.
  - **Filtro** `src/features/library/library-filter.ts`: `LibraryFilter` es `'all' | ReadingStatus`; «Prestados» se agrega como filtro adicional con su conteo.
- **Web solo con conexión** (GitHub Pages, sin `crossOriginIsolated`): los repositorios `*.online.ts` leen con RLS y escriben por `sync_push`; Listas y Prestado necesitan esa variante también. Hooks refrescados por el bus de cambios por tabla.
- **Pruebas:** unitarias en `src/domain` (ids) y en el motor de sync (columnas nuevas, tablas nuevas, cascada); SQL de RLS e idempotencia de `sync_push` para las nuevas tablas.

## UX & Interaction Patterns

- **Ficha:** Fila Prestado (`prestado-row`) bajo el Chip de Estado, solo en Tengo/Leyendo/Leído: «Prestado · No» o «Prestado a Ana desde el 3 de enero»; abre la Hoja «Prestado» con «¿A quién?» (obligatorio, error bajo el campo), «Desde» (selector de fecha del sistema) y «Guardar»; con marca existente viene llena y añade «Ya me lo devolvieron» (Toast con «Deshacer»). Bloque «En tus Listas» (encabezado nivel 2): Chips de Lista (`chip-lista`, abren la Lista) + «Agregar a lista» (botón secundario de ancho al contenido).
- **Hoja «Agregar a lista»:** las Listas del Lector con check en las que contienen el Libro, marcar varias, «Crear una Lista» ahí mismo; quitar es reversible (Toast «Deshacer» y desde la misma hoja).
- **Biblioteca:** fila agrupada «Mis Listas» que abre la pantalla Mis Listas (todas con conteo y «Crear una Lista», sin orden manual); sin Listas → fila «Crear una Lista». Detalle de Lista con renombrar y borrar; Filas de libro con Chip de Estado. La barra inferior sigue visible en Mis Listas y Lista. Chip «Prestados» con el mismo estilo de selección que los Estados.
- **Confirmación vs. deshacer:** borrar Lista pide confirmación explícita («Se borrará la Lista "Para regalar". Tus Libros siguen en tu Biblioteca.»); quitar de Lista y quitar Prestado usan Deshacer. Guardado automático en Listas; explícito («Guardar») en Prestado.
- **Hojas:** modales para lector de pantalla, foco al título al abrir y de vuelta al control de origen al cerrar; se cierran con «Cerrar», Esc, deslizar, atrás de Android.
- **Vacío de Lista:** «Esta Lista no tiene Libros. Agrégalos desde la Ficha de cada Libro.»
- Referencias: `ux-designs/ux-library-2026-12-29/mockups/key-ficha.html`, `key-biblioteca.html`, `key-ancho.html` (no hay maqueta de la hoja de Prestado ni de Mis Listas).

## Cross-Story Dependencies

- Todo depende de la Épica 2: cola/outbox (2.3), `sync_push` (2.4), bajada (2.5), cierre de sesión con outbox (2.6), filtros (2.7), Ficha, `restore` y cascada (2.8).
- 3.1 es independiente de las Listas (solo columnas de `user_books`). 3.2 crea `lists` y su sync; 3.3 depende de 3.2 (crea `list_books`, la cascada en `USER_BOOK_CHILD_TABLES` y el bloque de la Ficha); 3.4 depende de 3.2 y 3.3.
- Épicas siguientes: la Épica 4 usa `mainSlots` de la Ficha («Dónde comprarlo»); la Épica 6 agregará más hijos a `USER_BOOK_CHILD_TABLES`; la exportación (Épica 10) incluye las Listas.
