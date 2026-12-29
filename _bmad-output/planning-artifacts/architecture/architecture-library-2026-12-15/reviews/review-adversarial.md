---
type: architecture-review
lens: adversarial (pares de unidades compatibles con el spine pero incompatibles entre sí)
target: ARCHITECTURE-SPINE.md (architecture-library-2026-12-15)
prd: prds/prd-library-2026-10-22/prd.md
date: 2026-12-15
verdict: NO LISTO PARA HISTORIAS — 4 huecos critical y 10 high en el núcleo de sincronización e identidad
---

# Revisión adversarial del Architecture Spine

## Método

Para cada hueco se construye un **par de unidades** (dos historias implementadas por dos agentes distintos) donde **cada una cumple al pie de la letra** AD-1…AD-13 y las convenciones, y aun así el sistema resultante es incompatible, pierde datos o viola una FR/NFR. Cada hueco termina con la redacción propuesta (AD nuevo o AD endurecido) que lo cierra. No se modificó el spine.

## Veredicto

**No listo para descomponer en historias.** El paradigma (local-first + outbox) es correcto, pero el spine fija *dónde* viven las escrituras y no *qué significan* al cruzar dispositivos: identidad de filas con clave natural, semántica de `updated_at`, granularidad del LWW, orden y fallos del outbox, y propiedad de `books`. Estos huecos producen pérdida silenciosa de datos (viola NFR-2), duplicados en la Biblioteca (viola FR-4/AD-7) y colas de sync bloqueadas para siempre. Hay que cerrar los critical y high antes de escribir las historias de H1, porque la primera historia de sync congela estas decisiones.

Resumen: **4 critical, 10 high, 11 medium, 4 low.**

---

## Critical

### C-1 — Misma fila con clave natural creada en dos dispositivos con UUID distintos (critical)

- **Unidad A:** historia "Agregar Libro por escaneo" (features/add-book). Sin conexión, en el iPhone crea `user_books` con UUID v7 nuevo (AD-4) para `book_id = X`, transacción + outbox (AD-2).
- **Unidad B:** misma historia, mismo código, en el Android del mismo Lector, también sin conexión, mismo `book_id = X`. Otro UUID v7.
- **Choque:** ambos cumplen AD-4 y AD-7 localmente. Al subir, el segundo insert viola el índice único (`user_id`, `book_id`) de Postgres. AD-3 resuelve conflictos "por `updated_at` de la fila", pero no hay conflicto de fila (ids distintos), hay conflicto de **clave natural**, y el spine no dice nada. Resultado según el agente que escriba el motor de sync: entrada atascada para siempre en el outbox, o descartada (perdiendo Estado, calificación y `list_books` que apuntan a ese id). Lo mismo ocurre con `list_books` (mismo Libro en la misma Lista desde dos dispositivos), `goals` (una Meta anual por año), `profiles` y `author_follows`.
- **AD propuesto — AD-4 endurecido:**
  > Toda tabla del Lector con unicidad natural deriva su `id` de forma determinista: `id = uuidv5(NAMESPACE_<tabla>, clave natural canónica)`. Se aplica a `user_books` (`user_id|book_id`), `list_books` (`list_id|user_book_id`), `author_follows` (`user_id|author_id`), `goals` (`user_id|kind|period`) y `profiles` (`id = auth.uid()`). Las demás tablas usan UUID v7. Así dos creaciones concurrentes de la misma entidad son la **misma fila** y caen en la regla de conflicto de AD-3, nunca en un error de unicidad. La función vive en `src/domain/ids.ts` con pruebas, y su gemela en `supabase/functions/_shared/ids.ts`.

### C-2 — `books` tiene varios dueños y la identidad por ISBN no se cumple entre Pendiente, Aprobado y Catálogo externo (critical)

- **Unidad A:** historia "Crear Libro a mano" (FR-6). Sin conexión, inserta en `books` local una fila con UUID v7, ISBN `X`, `moderation_status='pending'`, `created_by=uid`, y la encola (AD-2 incluye FR-6). Crea `user_books(book_id = A_id)`.
- **Unidad B:** Edge Function `catalog-lookup` (AD-6). Días después Google Books empieza a devolver ISBN `X` y la función "guarda los resultados en `books`" con su propio id `B_id`, `approved`.
- **Choques:**
  1. Si `books.isbn13` es único (que AD-6 implica: "la identidad de un Libro es su ISBN-13"), la inserción de la función o la del outbox falla; si no es único, existen dos Libros con el mismo ISBN y FR-5 ("sin duplicados por ISBN") se rompe.
  2. Dos Lectores crean a mano el mismo ISBN `X` Pendiente: RLS (AD-5) oculta el Pendiente del otro, así que el segundo insert choca contra una fila que **no puede ver** — error irrecuperable desde el cliente.
  3. El Escáner (FR-4: "si ya está en la Biblioteca, lo indica") consulta `catalog-lookup`, recibe `B_id` y comprueba en local por `book_id`: no lo encuentra (su fila apunta a `A_id`) y crea un segundo `user_books`. El índice único (`user_id`,`book_id`) no lo impide porque los `book_id` difieren → **el mismo Libro dos veces en la Biblioteca** (viola AD-7 y el Glosario).
  4. AD-4 dice que "toda fila del Lector" se crea con UUID del cliente, pero `books` no es tabla del Lector (no tiene `user_id`); no se sabe quién genera ids de `books` ni si el cliente puede insertar directamente.
- **AD propuesto — AD-6 endurecido + AD nuevo "AD-14 Libro canónico":**
  > - `books.isbn13` tiene índice único parcial (`where isbn13 is not null and merged_into is null`). Solo `catalog-lookup` y una nueva Edge Function `book-submit` escriben en `books` (service role). El cliente **nunca** inserta ni actualiza `books` vía outbox.
  > - Crear a mano sin conexión guarda el Libro en una tabla local `pending_books` (id UUID v7 cliente) y el `user_books` apunta a ese id. Al reconectar, el motor llama a `book-submit`, que devuelve el `book_id` canónico: si ya existe un Libro con ese ISBN (aprobado, externo o Pendiente de otro Lector), devuelve ese id **sin revelar sus datos si no es visible**; si no, crea la fila Pendiente con el id del cliente. El motor reescribe `user_books.book_id` y sus dependientes en una transacción local antes de vaciar sus entradas del outbox.
  > - `books.merged_into uuid null`: cuando moderación o `catalog-lookup` detectan un duplicado, marcan el perdedor con `merged_into`; el servidor reapunta `user_books.book_id` del perdedor al ganador (respetando C-1: si el Lector ya tiene el ganador, fusiona ambas filas con la regla de AD-3 y borra lógicamente la otra).
  > - "Ya está en la Biblioteca" se comprueba en local por `isbn13` normalizado **y** por `book_id`, nunca solo por `book_id`.

### C-3 — `updated_at` puesto por el cliente sirve a la vez para LWW y para el cursor de bajada (critical)

- **Unidad A:** motor de push. Envía la fila con el `updated_at` que puso el repositorio (reloj del teléfono, AD-3 "gana el `updated_at` más reciente").
- **Unidad B:** motor de pull. "Filas con `updated_at` mayor al último cursor guardado" (AD-3).
- **Choques:**
  1. **Llegada tardía:** el Android edita sin conexión a las 10:00 (`updated_at=10:00`) y sube a las 18:00. El iPhone ya bajó con cursor 17:00. La fila del Android tiene `updated_at` 10:00 < cursor → el iPhone **nunca** la baja. Pérdida silenciosa y permanente de convergencia.
  2. **Reloj desviado:** un teléfono con la hora adelantada un día gana todos los conflictos durante ese día y además "esconde" filas a los cursores de los demás.
  3. **El servidor no aplica LWW:** un `upsert` de PostgREST sobrescribe sin comparar `updated_at`; la historia de push lo usa (cumple AD-2), la de conflictos supone que el servidor compara. Resultado real: "gana el último en llegar", no "el más reciente".
  4. **Precisión/empates:** Postgres guarda microsegundos; SQLite guarda texto ISO. Varias filas con el mismo `updated_at` en el borde de una página se saltan si el cursor es `>`.
- **AD propuesto — AD-3 reescrito en dos relojes:**
  > - `client_updated_at` (lo pone el repositorio local; ISO 8601 UTC con milisegundos `YYYY-MM-DDTHH:mm:ss.SSSZ`) decide LWW. El servidor lo compara en una función `sync_push(changes jsonb)` (`security invoker`, RLS aplica) que ignora el cambio si `client_updated_at` entrante ≤ el guardado; desempate por `device_id`. El cliente nunca usa `upsert` directo de PostgREST para tablas del Lector.
  > - `server_updated_at` lo pone **solo** un trigger de Postgres con `clock_timestamp()` en cada insert/update aceptado. La bajada usa cursor compuesto (`server_updated_at`, `id`), con orden estable y una ventana de solape de 30 s (las filas re-bajadas se aplican de forma idempotente).
  > - Un `client_updated_at` más de 24 h en el futuro respecto del servidor se recorta a `now()` en `sync_push`.

### C-4 — LWW por fila completa pisa ediciones concurrentes de campos distintos (critical)

- **Unidad A:** historia "Cambiar Estado" (FR-9) en el iPhone: cambia `status` a `read`.
- **Unidad B:** historia "Prestado" (FR-10) en el Android, sin conexión: marca `lent_to`.
- **Choque:** ambas escriben la fila completa en el payload (AD-2 no fija la forma del payload). AD-3 aplica LWW por fila completa: la escritura más nueva reescribe todas las columnas y la otra edición desaparece. NFR-2 exige "ningún cambio local se pierde por un conflicto". Lo mismo con `paused_ranges` (app vs Live Activity) y con `profiles` (país vs zona horaria).
- **AD propuesto — AD-2 y AD-3 endurecidos:**
  > - El `payload` del outbox contiene **solo las columnas cambiadas** (snake_case, nombres de columna de Postgres), más `id`, `client_updated_at` y `device_id`. Dos entradas pendientes para la misma fila se fusionan en local (columnas unidas, la más reciente gana por columna).
  > - LWW se aplica **por columna**: cada tabla sincronizada tiene `field_clock jsonb` (`{columna: client_updated_at}`), mantenido por `sync_push`; una columna entrante gana solo si su reloj es mayor. La bajada trae la fila completa con `field_clock` y el cliente fusiona igual. Excepción: los arrays (`paused_ranges`) no se editan concurrentemente porque las pausas pasan a filas propias (ver H-4).

---

## High

### H-1 — Orden del outbox, claves foráneas y entradas venenosas (high)

- **Unidad A:** motor de push que agrupa por tabla (natural, porque AD-3 define la bajada "por tabla").
- **Unidad B:** migración con FK `list_books.list_id → lists.id` y `user_books.book_id → books.id`.
- **Choque:** subir `list_books` antes que `lists`, o `user_books` antes que su Libro comunitario, falla por FK. Además, una entrada rechazada de forma permanente (RLS, CHECK, el Pendiente invisible de C-2) bloquea toda la cola si el motor es FIFO estricto, o rompe dependencias si la salta. Un reintento tras un timeout cuyo insert sí entró produce "duplicate key" si se usa insert. `queued_at` como orden depende del reloj del teléfono, que el usuario puede cambiar.
- **AD propuesto — AD-2 endurecido:**
  > El outbox tiene `seq INTEGER PRIMARY KEY AUTOINCREMENT`; el orden de subida es `seq`, nunca `queued_at`. El motor sube en lotes ordenados por `seq` vía `sync_push`, que aplica todo de forma idempotente (upsert por `id` con la regla LWW). Errores: transitorios (red, 5xx, 429) → reintento con backoff y la cola se detiene; permanentes (4xx de validación/RLS) → la entrada pasa a `outbox_dead` con el `AppError`, junto con las entradas posteriores que dependan de la misma fila o de sus hijas, y la UI muestra un aviso en Perfil. Postgres declara las FK de tablas del Lector como `DEFERRABLE INITIALLY DEFERRED` para que un lote resuelva sus dependencias dentro de una transacción.

### H-2 — La bajada pisa ediciones locales aún no subidas (high)

- **Unidad A:** repositorio que edita `user_books.rating` y encola.
- **Unidad B:** motor de pull que aplica la fila remota (más vieja, pero con `server_updated_at` nuevo por otro cambio) sobre SQLite.
- **Choque:** AD-3 solo describe la bajada como "filas con `updated_at` mayor"; un pull que escribe la fila remota tal cual borra la calificación local pendiente. Si después la entrada del outbox sube, el dato vuelve; si el motor reconstruye el payload desde la fila actual (otra lectura válida de AD-2), se pierde.
- **AD propuesto — AD-3 añadido:**
  > Al aplicar una fila bajada, el motor fusiona por columna con `field_clock` (C-4); una columna con entrada pendiente en el outbox nunca se sobrescribe. El payload del outbox se congela al encolar; nunca se reconstruye desde la fila.

### H-3 — Borrado lógico: resurrección, unicidad e hijos huérfanos (high)

- **Unidad A:** historia "Quitar de la Biblioteca": pone `deleted_at` en `user_books`.
- **Unidad B:** historia "Listas" (FR-11): consulta `list_books` join `user_books` para mostrar la Lista.
- **Choques:**
  1. `list_books` sigue apuntando a un `user_book` borrado; según el agente, la Lista lo muestra, lo oculta o falla al leer su `book`.
  2. El Lector vuelve a agregar el mismo Libro: con C-1 el id es el mismo, pero sin regla la historia inserta y choca con la fila borrada (el índice único no excluye borradas) o crea una nueva (si alguien hizo el índice parcial), rompiendo la unicidad.
  3. LWW por fila: el dispositivo A borra (t1); B edita sin conexión (t2 > t1) con `deleted_at = null` en la fila completa → **resurrección**.
  4. Borrar una Lista: ¿se borran lógicamente sus `list_books`? FR-11 exige que no se borren los Libros, pero no dice nada de los vínculos.
- **AD propuesto — AD-3 añadido:**
  > - `deleted_at` es una columna "pegajosa": `sync_push` nunca la pone en null salvo con `op = 'restore'` explícito. Volver a agregar un Libro borrado es `restore` de la misma fila (id determinista de C-1), conservando calificación, reseña y Listas previas solo si el Lector lo elige; si no, se reinician en la misma transacción.
  > - Borrar un padre borra lógicamente sus hijos sincronizados en la misma transacción local (`user_books` → `list_books`, `notes`, `quotes`; `lists` → `list_books`). `reading_sessions` de un `user_book` borrado se conservan para estadísticas pero no se muestran.
  > - Todo repositorio filtra `deleted_at is null` en el padre y en el hijo; los índices únicos de clave natural incluyen las filas borradas.

### H-4 — `reading_sessions`: "solo agregar" contra sesión activa mutable, dos sesiones activas entre dispositivos y dos escritores (high)

- **Unidad A:** historia "Pausar/terminar sesión" (FR-15) que actualiza `paused_ranges` y `ended_at` de la fila activa (AD-8).
- **Unidad B:** historia de sync que, leyendo AD-3 ("`reading_sessions` es solo de agregar"), sube solo inserts y descarta updates de esa tabla.
- **Choques:**
  1. Las dos lecturas son fieles al spine y producen sesiones que nunca terminan en el servidor.
  2. Sesión activa en el iPhone y otra en el Android sin conexión: cada una cumple el índice único parcial local; la segunda falla en Postgres de forma permanente.
  3. La Live Activity pausa (FR-21) desde otro proceso: o escribe SQLite sin outbox (viola AD-2) o no puede pausar.
  4. FR-15 "corregirla crea otra o la borra" vs FR-16: ¿la página final se corrige editando?
- **AD propuesto — AD-8 reescrito:**
  > - Una sesión es mutable mientras `ended_at is null`; al terminar queda inmutable salvo `deleted_at`. Las pausas son filas en `reading_session_pauses` (solo agregar: `paused_at`, `resumed_at`), no un array.
  > - El servidor **no** impone una sola sesión activa; la regla vive en `src/domain/sessions.ts`: si al bajar aparecen dos activas, la más antigua se cierra con `ended_at = started_at` de la más nueva, sin página final, y queda marcada `auto_closed`.
  > - Procesos externos (Live Activity, widget) no escriben SQLite: emiten intents (`pause`, `resume`) que la app aplica por el repositorio al volver a primer plano o en la App Intent ejecutada dentro del proceso de la app.

### H-5 — El progreso del Libro tiene dos dueños (high)

- **Unidad A:** historia "Terminar sesión" (UJ-2) guarda `end_page` en `reading_sessions` y deriva el progreso de la última sesión (AD-9: "se calculan, no se guardan").
- **Unidad B:** historia "Progreso a mano" (FR-16) guarda `current_page` en `user_books` porque no hay sesión.
- **Choque:** la Ficha lee uno, el widget el otro, la exportación (FR-28) un tercero. Una edición manual posterior a una sesión no tiene precedencia definida; LWW entre dos tablas no existe.
- **AD propuesto — AD-7 añadido:**
  > El progreso vive solo en `user_books` (`progress_pages`, `progress_percent`, `progress_updated_at`). Terminar una sesión actualiza esa columna en la misma transacción local que cierra la sesión. `reading_sessions.end_page` es histórico para ritmo y páginas leídas, nunca fuente del progreso actual.

### H-6 — Racha con cambio de zona horaria y sesiones que cruzan medianoche (high)

- **Unidad A:** `stats.ts` calcula la Racha con `profiles.timezone` actual (AD-9).
- **Unidad B:** historia de Perfil que actualiza `profiles.timezone` automáticamente al detectar la zona del teléfono (viaje Bogotá → Madrid).
- **Choques:** al cambiar la zona, todo el historial se reagrupa por días y la Racha cambia hacia atrás (puede romperse o duplicarse un día). Dos dispositivos en zonas distintas pisan `profiles.timezone` entre sí (LWW). Una sesión 23:50–00:20 cuenta para un día según una historia (por `started_at`) y se reparte entre dos según otra (Meta diaria en minutos). "1 minuto o más" no dice si excluye pausas.
- **AD propuesto — AD-9 endurecido:**
  > Cada `reading_session` guarda `local_date` (fecha civil en la zona del dispositivo al iniciar) y `tz` al crearse; Racha y Meta diaria agrupan por `local_date`, nunca por la zona actual. La sesión entera cuenta para el día de inicio. Duración efectiva = `ended_at − started_at − Σ pausas`; cuenta para la Racha si es ≥ 60 s. `profiles.timezone` solo es la zona por defecto para vistas futuras; cambiarla no recalcula el pasado y solo la cambia el Lector a mano.

### H-7 — Importación de miles de filas a través del outbox y del Catálogo (high)

- **Unidad A:** historia "Importar Goodreads" (FR-26): por cada fila del CSV llama `catalog-lookup` (AD-6, obligatorio) y crea `user_books` vía outbox (AD-2). Sin ISBN o sin resultado → crea Libro a mano (FR-6).
- **Unidad B:** el motor de sync, diseñado para escrituras de una en una.
- **Choques:** 3.000 llamadas a la función agotan la cuota de Google Books (contradice el propósito de AD-6) y tardan; 3.000 Libros comunitarios Pendientes inundan la cola de moderación de FR-7; 3.000+ entradas en el outbox con transacciones individuales; reimportar el mismo CSV duplica (o no, según cómo se haga el dedupe sin ISBN). "Conserva fechas de lectura": una historia crea `reading_sessions` sintéticas (y la Racha explota), otra lo guarda en `user_books`.
- **AD propuesto — AD nuevo "AD-15 Importación por lotes":**
  > La importación es un trabajo local con `import_id`: (1) normaliza ISBN; (2) resuelve Libros con `catalog-lookup` en modo lote (`isbns[]`, máx. 100 por llamada, con límite de concurrencia); (3) escribe `user_books` en transacciones de 200 filas con una entrada de outbox por fila, ids deterministas (C-1), de modo que reimportar es idempotente. Filas sin coincidencia **no** se envían a moderación: quedan como `pending_books` locales marcados `source='import'` hasta que el Lector las revise. Las fechas de lectura van a `user_books.started_on` / `finished_on`; la importación nunca crea `reading_sessions`. Dedupe sin ISBN: título+autor normalizados en `src/domain/dedupe.ts`.

### H-8 — Borrar la cuenta contra un outbox pendiente y otros dispositivos (high)

- **Unidad A:** `delete-account` (AD-11) borra filas y el usuario de Auth.
- **Unidad B:** el motor de sync del **otro** dispositivo, con JWT aún válido (los access tokens siguen válidos hasta expirar) y entradas pendientes.
- **Choques:** el otro dispositivo sube después del borrado y **recrea filas** del Lector borrado (si las tablas no tienen FK a `auth.users`, quedan huérfanas para siempre: incumple FR-2 y Ley 1581). En el mismo dispositivo, el motor puede estar en medio de un push mientras corre la función. Si el Lector vuelve a entrar con Apple, Auth crea otro `uid`, y una SQLite vieja en otro teléfono intentaría subir con `user_id` antiguo.
- **AD propuesto — AD-11 endurecido:**
  > Antes de llamar a `delete-account`, la app detiene el motor y vacía el outbox sin subirlo. Toda tabla del Lector tiene `user_id references auth.users(id) on delete cascade`, de modo que una subida tardía falla por FK y nunca recrea datos. `sync_push` rechaza con `account_deleted` si el usuario no existe; ante ese código (o 401 irrecuperable) el motor borra la SQLite sin subir nada. La base local se abre por usuario (`library-<uid>.db`), y el motor no sube entradas cuyo `user_id` difiera del de la sesión actual.

### H-9 — `consents` antes que `profiles` contradice el diagrama ER y el outbox (high)

- **Unidad A:** historia de onboarding que, cumpliendo AD-11, inserta `consents` primero y luego `profiles`, ambas por outbox.
- **Unidad B:** historia de migraciones que, cumpliendo el ER del spine (`profiles ||--o{ consents`), crea FK `consents.user_id → profiles.id`.
- **Choques:** la FK hace imposible el orden exigido por AD-11. Además FR-3 dice "no se crea la cuenta sin la aceptación", pero Auth crea el usuario al iniciar sesión con Apple, antes del consentimiento; y un consentimiento solo local (outbox) no prueba nada en el servidor si el Lector borra la app antes de sincronizar. Cada dispositivo que inicia sesión podría crear su propio `profiles`.
- **AD propuesto — AD-11 endurecido:**
  > `consents.user_id` y `profiles.id` referencian `auth.users(id)`, no entre sí. El consentimiento se registra **en línea** mediante la Edge Function `accept-consent`, que inserta `consents` y crea `profiles` (id = `auth.uid()`) en una transacción; sin respuesta exitosa el onboarding no avanza. Un usuario de Auth sin `consents` a los 7 días se elimina con un job programado. Después de eso, `profiles` se edita por outbox como cualquier tabla.

### H-10 — Tablas que no son del Lector (`books`, `stores`, `authors`) no tienen regla de caché local (high)

- **Unidad A:** historia "Biblioteca" que, cumpliendo AD-1, lee título y portada de `books` en SQLite.
- **Unidad B:** historia del motor de pull que, cumpliendo AD-3 ("por tabla") y AD-5, baja tablas del Lector filtradas por `user_id`. `books` no tiene `user_id`.
- **Choques:** nadie se encarga de poner los Libros en SQLite. Un nuevo dispositivo baja `user_books` sin sus `books`: Biblioteca vacía de títulos sin conexión. Una historia baja *todo* `books` aprobado (miles de filas, crece sin límite); otra solo guarda lo que devolvió `catalog-lookup`. El cambio `pending → approved/rejected` o `merged_into` nunca llega al creador. `stores` (FR-14 "se cambia sin publicar") no está en la lista de AD-1: una historia lo lee de la red, otra de SQLite.
- **AD propuesto — AD-1 endurecido:**
  > SQLite guarda una caché de `books` y `authors` restringida a los referenciados por filas del Lector (`user_books`, `author_follows`, más resultados recientes de búsqueda). El repositorio que recibe resultados de `catalog-lookup` los escribe en la caché. El pull baja `books` por conjunto de ids referenciados con cursor `server_updated_at`, incluyendo cambios de `moderation_status` y `merged_into`. `stores` se baja entera (es pequeña) en cada pull y la UI la lee de SQLite.

---

## Medium

### M-1 — Formato de fechas incomparable entre SQLite y Postgres (medium)
Una historia guarda `2026-12-15T10:00:00Z`, otra `2026-12-15T10:00:00.123456+00:00` (lo que devuelve PostgREST); las comparaciones de texto en SQLite fallan. **AD:** convención de Fechas endurecida: en SQLite y TS siempre `YYYY-MM-DDTHH:mm:ss.SSSZ`; la normalización ocurre solo en `src/data` al bajar y al subir.

### M-2 — Vocabulario de `op` y casing del payload sin fijar (medium)
Un agente usa `insert|update|delete`, otro `upsert|delete`; uno guarda el payload en camelCase (tipos TS) y otro en snake_case. **AD:** `op ∈ {upsert, soft_delete, restore}`; el payload usa nombres de columna de Postgres (snake_case); no existe `delete` físico desde el cliente.

### M-3 — Migraciones numeradas en paralelo chocan (medium)
Dos historias en ramas distintas crean `src/data/db/migrations/0007_*.ts`; ambas cumplen AD-12 y una se aplica en un orden distinto en cada dispositivo. **AD-12 endurecido:** nombres con marca de tiempo UTC (`20261215T1030_<slug>`), mismo nombre en `supabase/migrations/` y local, y una prueba de CI que compara las columnas de cada tabla sincronizada entre ambos esquemas.

### M-4 — Cambio de cuenta en el mismo dispositivo (medium)
AD-3 permite cancelar el cierre de sesión con outbox pendiente; si el token expira y entra otra cuenta, las entradas de la anterior se suben con el JWT nuevo y RLS las rechaza para siempre. **AD:** una SQLite por `uid` (ver H-8); el outbox solo sube con la sesión de su dueño.

### M-5 — `list_books` puede apuntar a un `user_book` ajeno (medium)
RLS `user_id = auth.uid()` (AD-5) solo valida la columna de la propia fila; un cliente puede vincular el `user_book_id` de otro Lector. **AD-5 añadido:** FK compuestas `(user_id, user_book_id) → user_books(user_id, id)` (ídem `notes`, `quotes`, `reading_sessions`, `list_books.list_id`).

### M-6 — Tablas solo-insertar contra subidas idempotentes (medium)
`reports` (y `books` en el diseño actual) son solo insertar (AD-5); un reintento por upsert necesita política UPDATE y falla con RLS. **AD:** las tablas solo-insertar se suben con `insert ... on conflict (id) do nothing` dentro de `sync_push`; los reportes de un Lector son una tabla del Lector más (tienen `user_id`).

### M-7 — Libros comunitarios Pendientes o Rechazados al borrar cuenta (medium)
AD-11 "desvincula sus Libros comunitarios" deja Pendientes con `created_by = null`: invisibles para todos y atascados en la cola de moderación, con datos que tecleó el Lector. **AD-11:** solo los Aprobados se desvinculan; Pendientes y Rechazados se borran físicamente.

### M-8 — Identidad de Libros sin ISBN (medium)
AD-6 define la identidad solo por ISBN; FR-6 permite Libros sin ISBN, y FR-26/27 deben contar "duplicados". Una historia deduplica por título exacto, otra por nada. **AD-6:** un Libro sin ISBN no se deduplica automáticamente en el servidor; en local, el dedupe de importación usa `src/domain/dedupe.ts` (título y autor normalizados sin tildes ni artículos).

### M-9 — Bajada inicial paginada y orden por FK en SQLite (medium)
El pull por tabla puede bajar `list_books` antes que `lists`; con `PRAGMA foreign_keys=ON` falla, sin él quedan huérfanas temporales que la UI muestra mal. **AD-3:** el pull aplica tablas en orden topológico fijo (`profiles, books, lists, user_books, list_books, reading_sessions, …`) y SQLite no declara FK en tablas sincronizadas; la integridad la garantiza el servidor.

### M-10 — Metas: una por periodo sin regla (medium)
FR-19 dice "una Meta anual y una diaria"; sin clave natural, dos dispositivos crean dos. Lo cierra C-1 si `goals` usa `uuidv5(user_id|kind|year)` (diaria: `kind|'daily'`); se debe declarar la clave en AD-7.

### M-11 — Cola de analítica sin conexión y eventos de sync (medium)
AD-13 no dice si los eventos `store_link_tapped` sin conexión se encolan (posthog-react-native lo hace en memoria/disco propio) ni si los Libros Pendientes pueden aparecer como `book_id` en eventos. **AD-13:** se confía en la cola persistente de PostHog con `flushAt` definido; `book_id` de un Libro Pendiente se envía igual (es solo un id).

## Low

### L-1 — `queued_at` redundante (low)
Con `seq` (H-1), `queued_at` solo sirve para diagnóstico; aclararlo para que nadie ordene por él.

### L-2 — `Result<T, AppError>` en el motor de sync (low)
El motor corre en segundo plano, no en una feature; definir que publica su estado (`idle|syncing|error(code)|dead_letters(n)`) por un store observable en `src/data/sync`, para que dos features no inventen su propio indicador.

### L-3 — Gemelas de `isbn.ts` sin mecanismo de igualdad (low)
"Mismos casos de prueba" no obliga a que sean el mismo archivo de casos. **AD-6:** un único `isbn.cases.json` compartido que leen ambas suites.

### L-4 — Cierre de sesión y borrado de la SQLite (low)
AD-3 exige confirmación antes de borrar la base, pero no define si se cancelan escrituras en curso; añadir "el motor se detiene y no acepta nuevas escrituras durante el cierre".
