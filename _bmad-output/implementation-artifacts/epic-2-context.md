# Epic 2 Context: Agregar libros y verlos en mi Biblioteca

<!-- Generated from planning artifacts. Regenerate with compile-epic-context if planning docs change. -->

## Goal

El Lector escanea (móvil), busca o crea a mano Libros, los guarda con un Estado, filtra su Biblioteca y abre la Ficha del libro, con o sin conexión, y encuentra la misma Biblioteca en otro teléfono. La épica estrena la navegación principal y el design system de Readi, el Catálogo servido por Edge Functions (`catalog-lookup`, `book-submit`), la cola de escritura con outbox y el motor de sincronización (subida por `sync_push`, bajada por `server_seq`). Todo lo que viene después (Listas, Prestado, Dónde comprarlo, Sesiones) escribe por esta misma cola y se monta en esta Ficha.

## Stories

- Story 2.1: Navegación principal y design system
- Story 2.2: Consultar un Libro por ISBN en el Catálogo
- Story 2.3: Guardar un Libro en mi Biblioteca con un Estado
- Story 2.4: Subir mis cambios al servidor
- Story 2.5: Ver mi Biblioteca en otro teléfono
- Story 2.6: Cerrar sesión sin perder cambios
- Story 2.7: Filtrar mi Biblioteca y cambiar Estados
- Story 2.8: Ficha del libro
- Story 2.9: Crear un Libro a mano
- Story 2.10: Escanear el ISBN con la cámara (solo móvil)
- Story 2.11: Buscar Libros por título o autor

## Requirements & Constraints

- **Escanear (solo móvil):** ISBN-10/13 (EAN-13) → portada, título, autor y elección de Estado antes de guardar; si ya está en la Biblioteca abre su Ficha; sin resultado ofrece crear a mano con el ISBN llenado; sin conexión, aviso + crear a mano; permiso negado → abrir Ajustes + escribir ISBN. En web, Agregar abre ISBN escrito + búsqueda (los puntos de entrada solo móviles no aparecen).
- **Buscar:** por título, autor o ISBN; combina fuentes externas y Libros comunitarios aprobados sin duplicados por ISBN; sin resultados, mensaje claro + crear a mano con el texto en el título; espera a que el Lector deje de escribir (~300 ms) y descarta respuestas viejas. Resultado en < 2 s en el 90 % de los casos con 4G.
- **Crear a mano:** título y autor obligatorios; editorial, ISBN, páginas y portada opcionales; ISBN inválido rechazado con mensaje claro. Entra de inmediato a la Biblioteca y queda como Libro comunitario Pendiente, invisible para otros Lectores.
- **Estados:** cada Libro tiene exactamente uno (Quiero, Tengo, Leyendo, Leído, Abandonado); la Biblioteca se filtra y cuenta por Estado; se cambia desde la Ficha o con un gesto; funciona sin conexión.
- **Ficha:** datos del Libro (portada, título, autores, editorial, páginas, ISBN), Estado, "Quitar de mi Biblioteca"; deja espacios para secciones de épicas posteriores.
- **Sin conexión y sin pérdidas:** Biblioteca y Estados funcionan offline y sincronizan solos al reconectar o volver al primer plano; ningún cambio local se pierde por conflicto ni por cerrar sesión (cerrar sesión sincroniza primero o pide confirmación explícita indicando cuántos cambios se perderían).
- **Privacidad:** ningún dato del Lector visible para otros; solo los Libros comunitarios aprobados se comparten. Analítica sin PII (solo ids y códigos): `catalog_lookup_completed` (`source`: `cache`/`google`/`openlibrary`/`none`, `duration_ms`), escaneo no resuelto (mide la cobertura del Catálogo, meta 80 %), `sync_failed`, `outbox_dead_added`.
- **Riesgo conocido:** la cobertura de ISBN colombianos en Open Library es muy baja (1 de 24 medidos); Google Books aún sin medir. `catalog-lookup` debe aislar las fuentes para poder cambiarlas.
- **Transversal:** iPhone, Android y web (salvo 2.10); textos `es-CO` por i18n; tamaño de letra del sistema, VoiceOver/TalkBack y teclado en web; contraste WCAG AA; USD 0/mes.

## Technical Decisions

- **Estado actual (Épica 1):** Expo SDK 58.1, Expo Router, TypeScript; capas `app/` → `src/features/*` → `src/data` → `src/domain` (+ `src/ui`, `src/i18n`), una feature no importa de otra (lint). `src/data` devuelve `Result<T, AppError>` con `code` estable traducido por i18n. SQLite local por `uid` con migraciones numeradas (`PRAGMA user_version`), repositorio de perfil, hooks en `src/data/hooks` refrescados por un bus de cambios por tabla. Supabase `dev` en cuenta personal; solo clave publishable en la app.
- **AD-1 lectura local:** la UI lee solo de SQLite vía hooks. Red solo por `src/data` para auth, Catálogo (y consentimiento). Bajan a SQLite los `books`/`authors`/`book_authors` referenciados por los `user_books` del Lector.
- **AD-2 cola de escritura:** una sola cola serializada en `src/data/db`: nativo con `withExclusiveTransactionAsync`; web con cola en memoria + `withTransactionAsync`. Cada escritura, en una transacción: fila + `field_clock` + entrada de outbox (`seq`, `table`, `row_id`, `op` = `upsert`/`delete`/`restore`, `columns` cambiadas y congeladas). Solo `src/data/sync` sube, en orden de `seq`, por lotes, a la RPC idempotente `sync_push` (con `schema_version`); error permanente → `outbox_dead` + aviso en UI, sin bloquear el resto. Reintento con espera creciente.
- **AD-3 conflictos:** LWW por columna con `field_clock` (columna → `client_updated_at`); trigger asigna `server_seq` global; la bajada pide por tabla filas con `server_seq` > cursor (nunca usar `client_updated_at` como cursor); una columna con outbox pendiente no se sobrescribe al bajar. Borrado lógico pegajoso (`deleted_at`), solo `restore` lo revierte, cascada a hijos en la misma transacción.
- **AD-4 ids:** `src/domain/ids.ts` + gemela `supabase/functions/_shared/ids.ts`, namespace fijo: `books` con ISBN = UUID v5 de `isbn13`; sin ISBN = UUID v7 (`expo-crypto`); `user_books` = UUID v5 de `user_id` + `book_id`. Volver a agregar = `restore` de la misma fila.
- **AD-5 RLS:** tablas del Lector con `user_id` FK a `auth.users` on delete cascade y lectura `user_id = auth.uid()`; escrituras de cliente solo por `sync_push`, que fija `user_id`. `books`: el cliente lee aprobados, propios (`created_by`) o referenciados por sus `user_books`; nunca escribe. `authors`, `book_authors`, `app_config`: solo lectura. `moderation_status` solo cambia con la clave secret. Pruebas SQL en `supabase/tests/` (RLS, idempotencia de `sync_push`).
- **AD-6 Catálogo:** ISBN-13 normalizado (ISBN-10 convertido, sin guiones/espacios, dígito de control validado) en `src/domain/isbn.ts` + gemela `_shared/isbn.ts` con los mismos casos; índice único parcial en `books.isbn13`. `catalog-lookup` (ISBN, texto, lote ≤ 50) consulta `books`, luego Google Books y Open Library; guarda externos como `source='external'`, `moderation_status='approved'`; sin resultado → código `catalog_not_found`. `book-submit`: `source='community'`, `moderation_status='pending'`, `created_by = auth.uid()`; si el ISBN existe devuelve el existente sin tocarlo. Libro creado offline vive en SQLite con su id final y su `book-submit` se encola antes que el `user_book` que lo referencia. "Ya está en mi Biblioteca" se comprueba por `book_id`.
- **AD-7 forma:** `user_books` una fila por (user, book); Estado solo con códigos `want`, `own`, `reading`, `read`, `abandoned` (etiquetas solo en i18n).
- **Columnas comunes** de toda tabla del Lector: `id`, `user_id`, `created_at`, `client_updated_at`, `field_clock`, `server_seq`, `deleted_at`. Postgres solo por `supabase/migrations/` (aditivas, primero a `dev`); el cambio SQLite equivalente va en el mismo commit. `snake_case` en BD, `camelCase` en TS, conversión solo en `src/data`.
- **Versiones y cuenta:** `app_config.min_supported_version` (solo lectura) → pantalla de actualización obligatoria en móvil; `sync_push` responde `account_deleted` → borrar base local y volver a la entrada. Sesión en `expo-secure-store`; cerrar sesión borra el archivo SQLite del `uid`.
- **Portadas subidas:** comprimir (lado mayor ≤ 1024 px, JPEG) y guardar en bucket `covers` de Storage con la misma regla de lectura que su fila de `books`.
- **Secretos:** clave de Google Books solo como secreto de Edge Functions; las funciones validan el JWT en código.
- **Restricciones web:** GitHub Pages bajo `/library` no envía COOP/COEP → ningún navegador queda `crossOriginIsolated` y la web es **solo con conexión** (Safari/WebKit siempre lo es). En ese modo `src/data` usa la variante de repositorios que lee con RLS y escribe por `sync_push`, sin abrir SQLite; las features no ven la diferencia. SQLite en OPFS solo con `crossOriginIsolated` (p. ej. Cloudflare Pages en Chrome/Edge/Firefox). Una sola pestaña activa: la segunda no escribe. Diferencias de plataforma solo en `*.web.ts`/`*.native.ts`. Las pruebas del motor deben cubrir la variante web de la cola.
- **Pruebas:** unitarias obligatorias en `src/domain` y motor de sync (incluida la fusión de columnas distintas desde dos teléfonos).

## UX & Interaction Patterns

- **Navegación:** Leyendo · Biblioteca · Agregar (botón central amarillo elevado, abre flujo modal y al cerrar vuelve a la pestaña de origen) · Descubrir ("Pronto" hasta H3) · Perfil. Barra inferior < 1024 px (centrada con ancho máximo entre 768 y 1023), riel lateral ≥ 1024 px con Agregar arriba como botón primario. Pestaña activa: píldora `selected-fill` alrededor del ícono + nombre debajo; `aria-current="page"` / `selected`. Barra oculta en pantalla completa (Escáner, Onboarding, Entrada). Sin hamburguesa.
- **Design system:** tokens de `DESIGN.md` (paleta "Sol y ciruela", claro/oscuro según el sistema), Literata solo para títulos de libro, títulos grandes y wordmark; Nunito con pesos reales para la interfaz; formas "Burbuja"; íconos duotono 2.2 px; área táctil ≥ 48; amarillo solo como relleno; lo elegido con límite ≥ 3:1. Las pantallas de la Épica 1 pasan a estos tokens. Componentes compartidos en `src/ui`.
- **Agregar:** móvil abre el Escáner con acceso a "Buscar" y "Crear a mano"; la Hoja de Resultado muestra portada, título, autor, Selector de Estado y "Guardar"; Toast "Guardado en **Quiero**". Ya en la Biblioteca → Toast "Ya está en tu Biblioteca" y abre la Ficha. Carga remota con Esqueleto (> 300 ms); datos locales sin indicador.
- **Biblioteca:** Chips de filtro como grupo de radios ("Todos" por defecto, etiqueta "Quiero, 14 Libros"; elegido con tinte + borde morado + check), filtro recordado; Filas de libro (Chip de Estado con color **y** nombre); deslizar revela "Cambiar Estado" (en web, botón "…" de la fila; con lector de pantalla, acción accesible). Cuadrícula de Tarjetas ≥ 1024 px. Vacío: "Tu Biblioteca está vacía." + "Agregar un libro".
- **Selector de Estado:** hoja con cinco botones (no radios), el actual marcado; tocar guarda y cierra; Toast con "Deshacer" (≥ 10 s, no se oculta con foco o lector de pantalla).
- **Ficha:** cabecera con atrás y Menú "…" ("Quitar de mi Biblioteca" en rojo, con confirmación explícita); portada, título como encabezado nivel 1, autor, Chip de Estado de la Ficha (abre el Selector). Dos columnas ≥ 1024 px. Libro comunitario Pendiente: aviso "Solo tú ves este Libro hasta que lo revisemos."
- **Estados de red:** sin conexión, Toast único y Aviso en línea con "Reintentar" en lo que necesita red (búsqueda, Escáner); web solo con conexión: aviso "Sin modo sin conexión en este navegador…", y sin red las escrituras quedan `aria-disabled` con el motivo. Cerrar sesión con cambios sin subir y sin conexión: hoja de confirmación explícita.
- **Voz:** tuteo, frases cortas, sin "usuario" ni jerga ("No encontramos este ISBN. ¿Lo creas tú? Ya llenamos el número.").
- Maquetas de referencia (no normativas en semántica): `ux-designs/ux-library-2026-12-29/mockups/key-biblioteca.html`, `key-ficha.html`, `key-estados.html`, `key-ancho.html`, `key-screens-index.html`.

## Cross-Story Dependencies

- 2.1 va primero (navegación y `src/ui` que usan todas las pantallas). 2.2 crea `books`/`authors`/`book_authors`, `isbn.ts`, `ids.ts`, `catalog-lookup` y el módulo de analítica; 2.3 depende de 2.2 y crea la cola de escritura y el outbox sobre la base local de la Historia 1.7.
- 2.4 (subida, `sync_push`, `app_config`) depende de 2.3; 2.5 (bajada) de 2.4; 2.6 completa el cierre de sesión de la Épica 1 usando el outbox (2.3–2.4).
- 2.7 y 2.8 usan la cola (2.3); 2.8 introduce `restore` y la cascada de borrado. 2.9 (`book-submit`, bucket `covers`) depende de 2.2/2.3; 2.10 y 2.11 reutilizan `catalog-lookup` y la Hoja de Resultado, y enlazan a crear a mano (2.9).
- Épicas siguientes montan secciones en la Ficha (Listas y Prestado en la 3, Dónde comprarlo en la 4) y la 5 modera los Libros comunitarios Pendientes que crea la 2.9.
- Externos: proyecto Supabase `dev`, clave de Google Books como secreto de Edge Functions, workflow de GitHub Pages.
