---
status: draft
stepsCompleted: [1]
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-library-2026-10-22/prd.md
  - _bmad-output/planning-artifacts/architecture/architecture-library-2026-12-15/ARCHITECTURE-SPINE.md
---

# App de biblioteca y lectura - Desglose en épicas

## Resumen

Este documento desglosa en épicas e historias los requisitos del PRD (v0.3) y de la arquitectura (spine final). No existe documento de UX todavía (`bmad-ux` no se ha ejecutado). El detalle de historias se concentra primero en el hito H1 – Mi biblioteca; los demás hitos quedan mapeados.

## Inventario de requisitos

### Requisitos funcionales

FR-1: El Lector crea cuenta e inicia sesión con Apple o Google en iPhone y Android; la sesión persiste; al cerrar sesión con cambios sin sincronizar, sincroniza primero o pide confirmación explícita antes de descartar. (H1)
FR-2: El Lector borra su cuenta desde Perfil con confirmación; se eliminan sus datos del servidor y del dispositivo, se revoca el token de Apple y sus Libros comunitarios aprobados quedan sin vínculo. (H4)
FR-3: En el onboarding el Lector acepta política de privacidad y autorización de tratamiento (Ley 1581); sin aceptación registrada (fecha y versión) no se crea la cuenta; Perfil enlaza la política y un canal de contacto. (H1)
FR-4: El Lector escanea ISBN-10/ISBN-13; ve portada, título y autor y elige Estado antes de guardar; si ya está en la Biblioteca abre su Ficha; sin resultado ofrece crearlo a mano con el ISBN llenado. (H1)
FR-5: El Lector busca por título, autor o ISBN; resultados combinados de fuentes externas y Libros comunitarios aprobados sin duplicados por ISBN; sin resultados, mensaje claro y opción de crear a mano. (H1)
FR-6: El Lector crea un Libro a mano (obligatorios título y autor; opcionales editorial, ISBN, páginas, portada); entra de inmediato a su Biblioteca y queda como Libro comunitario Pendiente, invisible para otros. (H1)
FR-7: El fundador modera Libros comunitarios Pendientes desde una cola (más antiguos primero) en el panel del backend; Aprobado aparece en búsquedas de todos, Rechazado queda solo en la Biblioteca del creador. (H1)
FR-8: Cualquier Lector reporta un Libro comunitario aprobado; el reporte entra a la cola de moderación; el Libro sigue visible hasta la decisión. (H1)
FR-9: Cada Libro de la Biblioteca tiene exactamente un Estado (Quiero, Tengo, Leyendo, Leído, Abandonado); la Biblioteca se filtra y cuenta por Estado; el Estado se cambia desde la Ficha o con un gesto; funciona sin conexión. (H1)
FR-10: El Lector marca un Libro como Prestado (a quién y desde cuándo) como nota privada; puede filtrar por Prestado. (H1)
FR-11: El Lector crea, renombra y borra Listas privadas y agrega o quita Libros; un Libro puede estar en varias; borrar una Lista no borra sus Libros. (H1)
FR-12: La Ficha del libro muestra datos, Estado, Listas, progreso, calificación, notas, citas y "Dónde comprarlo", y da acceso a todas las acciones sobre el Libro. (H1; las secciones de H2 se agregan en H2)
FR-13: El Lector elige su país en el onboarding y lo cambia en Perfil; el país define las Librerías; fuera de Colombia el bloque queda vacío con mensaje claro. (H1)
FR-14: El bloque "Dónde comprarlo" lista las Librerías del país (Colombia: Buscalibre y Bubok con afiliado; Librería Nacional, Panamericana y Lerner sin comisión); busca por ISBN o por título y autor; lleva parámetros de afiliado; la lista se cambia sin publicar versión; cada toque es un evento de analítica. (H1)
FR-15: El Lector inicia, pausa y termina una Sesión de lectura de un Libro Leyendo; al terminar pide página o porcentaje; sobrevive cierre de app y reinicio; una sola activa; funciona sin conexión. (H2)
FR-16: El progreso se actualiza con cada Sesión o a mano, en páginas o porcentaje; al 100% sugiere pasar a Leído y calificar. (H2)
FR-17: El Lector guarda, edita y borra notas y citas por Libro; la cita puede llevar página. (H2)
FR-18: El Lector califica (1–5) y reseña en privado un Libro Leído o Abandonado. (H2)
FR-19: El Lector define Meta anual y diaria, opcionales y editables; la pestaña Leyendo muestra su avance. (H2)
FR-20: El Lector ve tiempo leído, páginas, ritmo, Racha y Libros terminados por semana, mes y año; el resumen de la Sesión muestra la Racha actualizada. (H2)
FR-21: En iPhone, la Sesión activa se ve en pantalla bloqueada y Dynamic Island con Libro y tiempo, y permite pausar. (H3)
FR-22: Un widget de inicio muestra el Libro Leyendo más reciente y el avance de la Meta; tocarlo abre Leyendo. (H3)
FR-23: El Lector fotografía una página y crea una cita con el texto reconocido, editable antes de guardar. (H3)
FR-24: El Lector ve la bibliografía de un autor (marcando lo que ya tiene), lo sigue y agrega Libros a Quiero; Perfil lista los Autores seguidos. (H3)
FR-25: El Lector recibe notificación cuando un Autor seguido tiene un Libro nuevo; se retira si no hay fuente fiable (P-3). (H3)
FR-26: El Lector importa el CSV de Goodreads mapeando estantes a Estados con calificaciones y fechas; resumen de importados, duplicados y fallidos. (H4)
FR-27: El Lector importa un CSV genérico con título y autor (ISBN y Estado opcionales), con el mismo resumen. (H4)
FR-28: El Lector exporta su Biblioteca a CSV (Estado, Listas, calificación, reseña, fechas, progreso) con la hoja de compartir del sistema. (H4)

### Requisitos no funcionales

NFR-1: iPhone y Android desde el lanzamiento con un solo código; versiones mínimas las de Expo SDK 58.
NFR-2: Biblioteca, Listas y Sesiones funcionan sin conexión y sincronizan al reconectar; ningún cambio local se pierde por conflicto ni por cerrar sesión.
NFR-3: Escanear o buscar muestra resultado en menos de 2 s en el 90% de los casos con 4G.
NFR-4: Español como idioma principal; textos preparados para traducción.
NFR-5: Ningún dato de lectura, Lista, nota ni reseña es visible para otros Lectores; solo los Libros comunitarios aprobados se comparten.
NFR-6: Sin scraping que viole términos de tiendas o fuentes.
NFR-7: Dynamic Type / tamaño de letra del sistema, VoiceOver (y TalkBack) en UJ-1 a UJ-3, contraste WCAG AA.
NFR-8: Infraestructura por debajo de USD 25/mes hasta 1.000 Lectores activos (decisión actual: USD 0/mes en planes gratuitos).

### Requisitos adicionales (arquitectura)

**Plantilla inicial (impacta Épica 1, Historia 1):** la arquitectura no nombra un starter externo; el proyecto arranca con la plantilla por defecto de Expo (`npx create-expo-app`, SDK 58.1.x, Expo Router, TypeScript ~6.0.3), instalando dependencias con `npx expo install`, con development build (Expo Go no soportado) y perfiles EAS `development`, `preview` y `production`.

- Estructura de carpetas: `app/`, `src/features/*`, `src/ui`, `src/domain`, `src/data/{db,repositories,hooks,sync,supabase,analytics}`, `src/i18n`, `supabase/{migrations,functions,tests}`; regla de lint de límites de importación (una feature no importa de otra; capas app → features → data → domain).
- AD-1: la UI lee solo de SQLite mediante hooks de `src/data`; solo auth, consentimiento, Catálogo y borrado de cuenta tocan la red. Bajan a SQLite los `books`/`authors`/`book_authors` referenciados y las `stores` del país.
- AD-2: cola de escritura única serializada (`withExclusiveTransactionAsync`) + outbox (`seq`, `table`, `row_id`, `op`, `columns`); solo `src/data/sync` sube por lotes a la RPC idempotente `sync_push`; errores permanentes a `outbox_dead` con aviso en UI.
- AD-3: LWW por columna con `field_clock`; cursor de bajada `server_seq` asignado por trigger; no sobrescribir columnas con outbox pendiente; borrado lógico pegajoso con cascada a hijos; op `restore`; cerrar sesión vacía el outbox o pide confirmación.
- AD-4: ids en `src/domain/ids.ts` y `supabase/functions/_shared/ids.ts` (UUID v5 deterministas para books con ISBN, user_books, list_books, author_follows, goals; UUID v7 para el resto con `expo-crypto`; `profiles.id = auth.uid()`).
- AD-5: RLS por `user_id = auth.uid()`; escrituras de cliente solo por `sync_push`; reglas de lectura de `books`; `stores`, `authors`, `book_authors`, `app_config` solo lectura; `reports` solo insert; `apple_tokens` y `consents` sin acceso de cliente; `moderation_status` solo con clave secreta.
- AD-6: `books` lo escriben solo Edge Functions; ISBN-13 normalizado con índice único parcial (`src/domain/isbn.ts` + gemela con mismos tests); `catalog-lookup` (ISBN, texto, lote de 50) consulta `books`, Google Books y Open Library; `book-submit` crea `community`/`pending`; importados sin coincidencia `import`/`private`; Libro creado sin conexión se encola antes de sus referencias.
- AD-7: `user_books` una fila por (user, book); Estado en códigos `want`, `own`, `reading`, `read`, `abandoned` con etiquetas solo en i18n; Prestado, calificación, reseña, fechas y progreso en `user_books`; `lists` + `list_books`.
- AD-8 / AD-9 (H2): sesión activa como marcas de tiempo con `paused_ranges`, `local_date`, `tz`; estadísticas y Racha calculadas en `src/domain/stats.ts` (sesión ≥ 60 s cuenta).
- AD-10: Enlaces desde la tabla `stores` (`country`, `search_url_template` con `{isbn}`/`{query}`, `affiliate_params`, `sort_order`, `active`); evento `store_link_tapped` con `store_id` y `book_id`.
- AD-11: Supabase Auth con Apple (nativo iOS, OAuth web en Android) y Google (SDK nativo); `apple-token-exchange` guarda refresh token; `accept-consent` crea `consents` y `profiles`; un archivo SQLite por `uid`; sesión en `expo-secure-store`; `sync_push` responde `account_deleted`.
- AD-12: migraciones de Postgres solo en `supabase/migrations/` y aditivas; SQLite con migraciones numeradas (`PRAGMA user_version`) en el mismo commit; `schema_version` en `sync_push` y pantalla de actualización obligatoria según `app_config.min_supported_version`; EAS Update.
- AD-13: la app usa solo la clave publishable (`sb_publishable_…`), URL y clave pública de PostHog vía `EXPO_PUBLIC_*`; clave secret, Google Books y `.p8` de Apple solo como secretos de Edge Functions; validar JWT en código; nunca claves `anon`/`service_role`.
- AD-14: eventos declarados en `src/data/analytics/events.ts`, enviados por PostHog sin PII (solo ids y códigos); `sync_failed` y `outbox_dead_added` como salud del sync.
- Convenciones: `snake_case` en BD, `PascalCase`/`camelCase` en TS con conversión solo en `src/data`; SQL directo sin ORM; hooks refrescados por bus de cambios por tabla; `Result<T, AppError>` con códigos estables traducidos por i18n; i18n `es-CO`; etiquetas accesibles; pruebas unitarias obligatorias en `src/domain` y sync, y pruebas SQL de RLS y `sync_push` en `supabase/tests/`.
- Operación: proyectos Supabase `dev` y `prod` separados en plan gratuito, en una cuenta personal nueva (no la institucional); migraciones primero a `dev`; secretos con `supabase secrets set` y `.env.local` fuera de git; `pg_dump` semanal por GitHub Actions mientras `prod` sea gratuito; Apple Services ID y deep link de redirección configurados.
- Datos semilla: tabla `stores` con las 5 Librerías de Colombia; `app_config` con `min_supported_version`.

### Requisitos de diseño UX

No hay documento de UX. Las decisiones de navegación y sistema de diseño quedan para `bmad-ux` (incluida P-4, la pestaña Descubrir). Mientras tanto, las historias usan los recorridos UJ-1 a UJ-3 del PRD y la convención de accesibilidad de la arquitectura.

### Mapa de cobertura de FR

{{requirements_coverage_map}}

## Lista de épicas

{{epics_list}}
