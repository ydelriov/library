---
title: 'Revisión por rúbrica — Architecture Spine, App de biblioteca y lectura'
reviewed: ARCHITECTURE-SPINE.md (status draft, 2026-12-15)
inputs:
  - ../ARCHITECTURE-SPINE.md
  - ../.memlog.md
  - ../../../prds/prd-library-2026-10-22/prd.md
  - ../../../prds/prd-library-2026-10-22/.memlog.md
date: 2026-12-15
verdict: 'No listo para épicas: la base es buena, pero el contrato de sync tiene huecos que perderán datos y la operación (backups, monitoreo, secretos, release) no está decidida'
counts: { critical: 2, high: 7, medium: 14, low: 8 }
---

# Revisión por rúbrica — Architecture Spine

## 1. Veredicto

**No está listo para pasar a épicas e historias.** El paradigma (local-first con outbox, capas de una sola dirección, Catálogo detrás de una Edge Function, RLS, estadísticas derivadas) es correcto para el contexto: fundador solo, agentes de IA, USD 0 hasta el lanzamiento. Las 13 AD son concretas y casi todas se pueden verificar. Pero el punto de mayor riesgo del sistema, el motor de sincronización, deja abiertas justo las decisiones en las que dos agentes van a divergir: quién pone `updated_at`, cómo se aplica last-write-wins en el servidor y qué pasa con las claves naturales frente a los UUID del cliente. Si se construye tal como está, se van a perder filas en silencio y el outbox se va a bloquear en casos comunes. Además, falta casi toda la envolvente operativa (backups, monitoreo, secretos, release/OTA, despliegue de migraciones) y el costo planeado choca con NFR-8.

Con 2 critical y 7 high corregidos (casi todo cabe en 3 o 4 AD nuevas o ampliadas y una sección "Operación"), el spine queda listo.

## 2. Alcance y supuestos de la revisión

- El PRD v0.2 todavía dice solo iOS, SwiftUI y solo Apple. Las decisiones posteriores del usuario (iOS + Android con Expo, Apple + Google) están en el `.memlog.md` del PRD y en el del spine. **No se cuentan como defectos.** El spine es coherente con ellas: frontmatter, AD-11, Stack y Structural Seed hablan de iOS + Android y de Apple + Google.
- Las versiones del Stack se verificaron en npm el 2026-12-15 y no se cuestionan.
- Lo que se afirma sobre planes y precios de Supabase viene de su documentación pública conocida y **no se verificó en línea en esta revisión**. Conviene confirmarlo antes de decidir.

## 3. Resultado por criterio del checklist

| # | Criterio | Resultado | Comentario |
| --- | --- | --- | --- |
| 1 | Fija los puntos reales de divergencia para épicas e historias y no omite ninguno | **Parcial** | Están bien fijados el layout, la lectura local, el outbox, los ids, RLS, el Catálogo, los Estados, la sesión activa, las estadísticas, la analítica y las migraciones. Faltan: propiedad de `updated_at` y del cursor (C-1), claves naturales frente a UUID (C-2), qué tablas compartidas se cachean (H-2), la capa reactiva o el acceso a SQLite (H-6), el contrato del token de Apple (H-7), dónde se guarda el progreso (M-2) y cómo se componen las pantallas entre features (M-3) |
| 2 | Cada regla de AD se puede hacer cumplir y realmente evita la divergencia que declara | **Parcial** | AD-3 no evita la pérdida de datos que dice evitar (C-1, H-1). AD-7 choca con el borrado lógico (C-2). AD-1 dice "solo tres caminos" de red, y hay más (L-7). Las reglas de capas no tienen un mecanismo que las haga cumplir, como un lint de límites (M-3) |
| 3 | Nada en Deferred permite que dos unidades diverjan | **Pasa, con matices** | Lo diferido (widget, push, OCR, pantalla de moderación, CI/CD, UX, inglés) está aislado en H3/H4 o detrás de `catalog-lookup`. Lo peligroso no está en Deferred: está **ausente** (OTA, compatibilidad de esquema, backups) |
| 4 | Tecnología plausible y actual | **Pasa** | Versiones verificadas. `supabase-js 2.x` queda como supuesto por fijar (L-2). Ver M-10 sobre el alcance de `expo-widgets` en Android |
| 5 | Cubre las capacidades del spec (FR-1..FR-28, NFR-1..NFR-8) | **Parcial** | Todas las FR aparecen en el mapa. Las NFR no: NFR-1 (mínimos de plataforma), NFR-7 (accesibilidad) y NFR-8 (costo) no tienen AD ni fila en el mapa. NFR-6 queda implícita. NFR-2 se declara cubierta, pero AD-3 la contradice (H-1) |
| 6 | Cada dimensión de esta altitud está decidida, diferida o abierta, sobre todo la envolvente operativa | **Falla** | Entornos: decididos a medias (M-5). Proveedor e infraestructura: decidido, pero el costo no cuadra (H-5). Backups: ausente (H-4). Monitoreo y errores: ausente (H-4). Secretos: ausente (M-4). Release, OTA y compatibilidad de versiones: ausente (H-3) |

## 4. Hallazgos

Formato: **ID — título** · sección afectada · problema · por qué importa · arreglo concreto.

### Critical

**C-1 — El contrato de sync no define quién pone `updated_at` ni cómo se aplica last-write-wins en el servidor; el cursor de bajada pierde filas.**
*Sección:* AD-3, AD-2.
*Problema:* AD-3 usa `updated_at` para dos cosas distintas: decidir el ganador (LWW) y servir de cursor de bajada ("filas con `updated_at` mayor al último cursor"). No dice si ese valor lo pone el cliente o el servidor.
- Si lo pone el **cliente** (lo natural en local-first), una escritura hecha sin conexión llega al servidor horas después con un `updated_at` viejo, menor que el cursor que ya tienen los otros dispositivos. **Esos dispositivos nunca la bajan.**
- Si lo pone el **servidor** con `now()`, las transacciones concurrentes confirman fuera de orden y también se saltan filas. Además, LWW pasa a medir el orden de llegada, no el de edición.

Tampoco se dice cómo se aplica LWW en Postgres. Un upsert REST simple (`supabase.from(t).upsert(...)`) sobrescribe siempre, así que un dispositivo con datos viejos pisa los nuevos. Tampoco se fija la forma del `payload` del outbox (fila completa o diff), ni si las entradas se compactan.
*Por qué importa:* es la AD que protege NFR-2. Un agente que construya `src/data/sync` y otro que construya la migración de Postgres van a tomar decisiones incompatibles, y el resultado es pérdida silenciosa de datos entre dispositivos.
*Arreglo:* ampliar AD-3 con:
1. `updated_at` lo pone el cliente y solo sirve para LWW.
2. Una columna aparte `server_seq bigint` que asigna un trigger de Postgres desde una secuencia en cada insert o update. Solo sirve como cursor de bajada. Para evitar huecos por transacciones en vuelo, la bajada lee con un margen de seguridad, o se usa `pg_current_xact_id`/xmin.
3. La subida pasa por una función RPC `sync_push(rows jsonb)` (o un trigger `BEFORE UPDATE`) que solo aplica la fila si `new.updated_at > old.updated_at`. Las features y el motor nunca hacen upsert directo.
4. El `payload` es la fila completa. Las entradas del outbox para la misma fila se compactan a la última.

**C-2 — Las claves naturales únicas chocan con los UUID del cliente y con el borrado lógico, y el outbox queda envenenado.**
*Sección:* AD-4, AD-7, AD-3.
*Problema:* `user_books` tiene índice único en (`user_id`, `book_id`), los ids son UUID v7 del cliente y los borrados son lógicos. Hay dos casos comunes que fallan:
- **Mismo dispositivo:** quitar un Libro de la Biblioteca pone `deleted_at`. Volver a agregarlo crea una fila nueva con otro UUID y viola el índice único, en SQLite o en Postgres.
- **Dos dispositivos sin conexión** agregan el mismo Libro (por ejemplo, el escaneo de UJ-1 en el teléfono y una importación en otro). Se crean dos UUID para el mismo par y el segundo push falla para siempre.

Lo mismo aplica a `list_books` (`list_id`, `user_book_id`), `author_follows`, `goals` (una anual y una diaria), `profiles` y `consents`.
*Por qué importa:* bloquea el outbox (FIFO) o descarta escrituras. Cada agente lo resolverá distinto: uno "revive" la fila, otro crea una nueva, otro ignora el error.
*Arreglo:* nueva regla en AD-4 o AD-7. Para tablas con clave natural, el id es **determinista**: UUID v5 de (`user_id`, `book_id`), y lo mismo para `list_books`, `author_follows` y `goals` (`user_id`, `kind`). Así dos dispositivos generan el mismo id y LWW resuelve. Volver a agregar significa revivir la fila (`deleted_at = null`, `updated_at` nuevo), nunca insertar otra. El índice único se mantiene sobre las filas, incluidas las borradas, porque el id ya garantiza la unicidad. `profiles.id = auth.uid()`.

### High

**H-1 — Last-write-wins por fila completa contradice NFR-2 ("ningún cambio local se pierde por un conflicto").**
*Sección:* AD-3, frente a NFR-2.
*Problema:* si en el dispositivo A se cambia el Estado y en el B (sin conexión) la calificación o el Prestado del mismo Libro, una de las dos ediciones se pierde. El addendum sugería LWW **por campo**. El spine eligió por fila sin dejar registro de que la pérdida se acepta.
*Arreglo:* elegir una de dos opciones y dejarla en `.memlog.md`:
- (a) LWW por columna en las tablas editables (`user_books`, `lists`, `goals`, `profiles`, `notes`, `quotes`), con un mapa `field_updated_at jsonb` o con subida de solo los campos cambiados y merge en `sync_push`.
- (b) Mantener LWW por fila y pedir al usuario que reformule NFR-2 ("se conserva la última edición completa de cada Libro").

La opción (a) es la que exige el PRD.

**H-2 — No está definido qué tablas compartidas se bajan a SQLite ni cómo se identifican los Libros.**
*Sección:* AD-1, AD-3, AD-5, AD-6.
*Problema:* AD-1 exige que la UI lea solo de SQLite, y la Ficha necesita `books`, `authors`, `book_authors` y `stores`. AD-3 dice "bajada por tabla". Si se aplica a `books`, se bajaría el Catálogo completo; nada dice que se limite a los Libros que el Lector tiene en su Biblioteca. Además:
- `books` no tiene `user_id`, así que la regla de "columnas comunes" no aplica, y no se dice quién genera `books.id` (¿la función, con UUID v7?) ni si `isbn13` tiene índice único parcial (los manuales pueden no tener ISBN).
- No se fija qué `moderation_status` reciben las filas que vienen de Google Books u Open Library. Si quedan en `null`, la RLS de AD-5 las oculta.
- No se dice cómo se crea sin conexión un Libro comunitario (FR-6) si `catalog-lookup` es el único que escribe `books`.

*Arreglo:* agregar a AD-6 o AD-7:
- `books.id` es UUID v7, generado por `catalog-lookup` para las fuentes externas y por el cliente para los comunitarios, que se suben por el outbox con `moderation_status = 'pending'`.
- Índice único parcial en `isbn13 where isbn13 is not null`.
- Columna `source` (`google`, `openlibrary`, `community`). Las filas externas entran como `approved`.
- La bajada de `books`, `authors` y `book_authors` se limita a los referenciados por `user_books`, `author_follows` y `list_books` del Lector. `stores` se baja completa filtrada por `profiles.country`.

**H-3 — No hay estrategia de release ni de compatibilidad entre versiones de la app y del esquema.**
*Sección:* AD-12, Entornos, Deferred ("CI/CD más allá de EAS").
*Problema:* AD-12 sincroniza las migraciones de Postgres y de SQLite "en el mismo commit". Pero los clientes ya instalados no se actualizan al mismo tiempo: hay revisión de tiendas y usuarios que no actualizan. Una migración que renombra o quita una columna rompe el `sync_push` de todas las versiones anteriores. Tampoco se decide si se usa EAS Update (OTA), ni la política de `runtimeVersion`, ni una versión mínima soportada.
*Por qué importa:* es una divergencia entre unidades en el tiempo. La historia que agrega la columna X y la versión de la app que ya está en el teléfono del fundador desde H1 van a chocar.
*Arreglo:* nueva AD "Evolución del esquema y release":
- Las migraciones de tablas sincronizadas son solo aditivas (expand/contract). Quitar una columna exige dos releases.
- El cliente envía `schema_version` en `sync_push` y el servidor rechaza con un código `app_outdated` por debajo del mínimo.
- Tabla `app_config` con `min_supported_version`, que la app revisa al abrir.
- Decidir explícitamente EAS Update sí/no y `runtimeVersion: { policy: 'fingerprint' }`, o diferirlo con razón.

**H-4 — Faltan backups, monitoreo y reporte de errores.**
*Sección:* envolvente operativa (no hay sección).
*Problema:*
- Nada sobre copias de seguridad. Por lo que sabemos, el plan gratuito de Supabase no ofrece restauración de backups ni PITR, y `prod` estará en plan gratuito durante H1–H3 con datos reales del fundador y de probadores.
- Nada sobre reporte de errores de la app (crashes en iOS y Android), logs de Edge Functions, alertas de cuota (Google Books, límites del plan gratuito) ni salud del sync (tamaño del outbox, errores de push).
- PostHog es analítica de producto, no reporte de errores.

*Por qué importa:* un fundador solo no ve los errores de sync que pierden datos (C-1, C-2) si nadie los reporta. Y sin backup no hay forma de recuperarse.
*Arreglo:* sección "Operación" con:
- **Backups:** un `pg_dump` programado y gratuito (por ejemplo, un workflow semanal de GitHub Actions hacia almacenamiento privado) mientras `prod` esté en plan gratuito. Al pasar a Pro, los backups diarios del plan.
- **Errores:** un servicio con plan gratuito y SDK para Expo (por ejemplo `@sentry/react-native`), con regla de no enviar PII, coherente con AD-13. Si se prefiere no sumar proveedor, usar la captura de excepciones de PostHog, dejándolo explícito.
- **Salud del sync:** eventos `sync_push_failed` y `sync_outbox_size` en `events.ts`.
- **Alertas:** revisión mínima de uso y cuotas (Supabase, Google Books).

**H-5 — El plan de costos no cumple NFR-8 y falta el cálculo a 1.000 MAU.**
*Sección:* Entornos, Stack, frente a NFR-8 y el `.memlog.md`.
*Problema:* NFR-8 exige infraestructura **por debajo** de USD 25/mes a 1.000 MAU. El spine pasa `prod` a Supabase Pro (USD 25/mes de base) antes del lanzamiento, lo que ya iguala el límite. Además, si `dev` queda en la misma organización Pro, por lo que sabemos se cobra también su cómputo. No hay una tabla de costos que incluya Supabase, PostHog (cuota gratuita de eventos), cuota de Google Books, EAS (builds gratuitos por mes) y almacenamiento de portadas.
*Arreglo:*
- Agregar una tabla "Costo a 1.000 MAU" con cada servicio y su límite gratuito.
- Dejar `dev` en una organización gratuita separada.
- Escalar al usuario la decisión: aceptar USD 25 (actualizar NFR-8 a "≤ USD 25" o "< USD 35") o mantener `prod` gratuito con un plan explícito contra la pausa por inactividad. Registrar la decisión en `.memlog.md`.

**H-6 — No está fijado cómo se accede a SQLite ni cómo se entera la UI de los cambios.**
*Sección:* AD-1, capa `data`.
*Problema:* AD-1 dice "repositorios que consultan SQLite", pero no fija:
- si se usa SQL a mano, Drizzle u otro query builder;
- cómo se re-renderiza una pantalla cuando el motor de sync baja filas o cuando otra pantalla escribe (listener de cambios de `expo-sqlite`, consulta reactiva, TanStack Query con invalidación, un store global);
- dónde vive el estado de sesión de auth.

*Por qué importa:* es la decisión que más se repite en las historias. Si cada feature la resuelve a su manera, unas pantallas quedan desactualizadas tras un sync y otras no, y aparecen patrones de hooks incompatibles.
*Arreglo:* nueva fila en Consistency Conventions o en AD-1:
- Un único mecanismo, por ejemplo: "los repositorios exponen `useX()` basados en consultas reactivas sobre `expo-sqlite` (`addDatabaseChangeListener` o el live query del ORM elegido)".
- Un único acceso a SQLite (ORM o SQL, nombrando la herramienta).
- Las features no usan otra librería de caché de datos.

**H-7 — El contrato del token de Apple está partido entre H1 y H4 sin definir.**
*Sección:* AD-11.
*Problema:* `delete-account` (H4) "revoca el token de Apple", pero para revocarlo hace falta un `refresh_token` o `authorization_code` capturado **en el inicio de sesión** (H1) e intercambiado con la clave privada de Apple. El spine no dice quién lo captura, dónde se guarda ni con qué secreto se firma. En Android, Apple pasa por OAuth web, que es otro camino.
*Por qué importa:* si la historia de login de H1 no lo guarda, en H4 no se pueden revocar las cuentas ya creadas. Es un requisito de App Store y de FR-2.
*Arreglo:* ampliar AD-11:
- Tras el login con Apple (en ambas plataformas), la app envía el `authorizationCode` a una Edge Function `apple-token-exchange`.
- La función obtiene el `refresh_token` y lo guarda en `apple_tokens` (`user_id`, `refresh_token`), sin políticas RLS de cliente (solo service role).
- `delete-account` lo revoca.
- La clave `.p8`, el Key ID, el Team ID y el Services ID son secretos de Edge Functions.

### Medium

**M-1 — Conflictos de la sesión activa entre dispositivos.** AD-8 permite una sola sesión activa por Lector con un índice único parcial. Si dos dispositivos sin conexión inician sesiones, el segundo push viola el índice y bloquea el outbox. Además, "solo de agregar" (AD-3) convive con las actualizaciones de la sesión activa (pausas, `ended_at`) sin aclarar que esas actualizaciones están permitidas hasta que `ended_at` deja de ser nulo. *Arreglo:* en AD-8:
- Las actualizaciones se permiten mientras `ended_at` sea nulo.
- Ante un choque del índice, el servidor cierra la sesión más antigua (`ended_at` = inicio de la nueva) en lugar de rechazar.
- `paused_ranges` es `jsonb` en Postgres y `TEXT` JSON en SQLite, con la forma `[{start, end}]`.

**M-2 — No se sabe dónde se guarda el progreso (FR-16) ni el país (FR-13).** AD-9 dice "se calculan, no se guardan", pero FR-16 permite progreso "a mano" y UJ-2 lo actualiza al terminar la sesión. Un agente lo derivará de la última sesión y otro lo guardará en `user_books`. El país del Lector tampoco tiene columna. *Arreglo:* en AD-7, `user_books.current_page` y `user_books.progress_percent` son datos del Lector que actualizan la sesión o la edición manual (no cuentan como derivados). En `profiles`, agregar `country` (ISO 3166-1 alfa-2) y `timezone` (IANA).

**M-3 — No se dice cómo se compone la Ficha y las reglas de capas no se hacen cumplir con nada.** FR-12 exige que la Ficha reúna Estado, Listas, notas, sesiones y "Dónde comprarlo", que viven en features distintas, y "una feature no importa de otra". `src/ui` no puede acceder a datos, así que esos bloques no pueden subir ahí. *Arreglo:*
- Cada feature exporta su API pública en `src/features/<f>/index.ts`.
- Solo `app/` compone bloques de varias features.
- Agregar una regla de lint de límites (por ejemplo `import/no-restricted-paths` o `eslint-plugin-boundaries`) que haga cumplir la tabla de capas y la prohibición entre features.

**M-4 — No hay gestión de secretos.** Solo se dice qué **no** va en la app. Falta:
- la lista de secretos de Edge Functions (clave de Google Books, clave `.p8` de Apple, service role) y cómo se cargan (`supabase secrets set` por proyecto);
- cómo se configuran las variables por perfil de EAS (variables de entorno de EAS por `development`, `preview` y `production`);
- dónde guarda supabase-js la sesión en el dispositivo (por ejemplo `expo-secure-store` o un adaptador de almacenamiento);
- la regla de que nunca se commitean `.env` con secretos.

*Arreglo:* sección "Secretos" en Operación.

**M-5 — No está definido cómo se despliegan las migraciones ni cómo se separan los entornos.** No dice:
- quién aplica las migraciones a `prod` ni cómo (`supabase db push` manual del fundador);
- que los agentes **nunca** tocan `prod` (ni por CLI ni por MCP de Supabase: en este entorno hay un MCP de Supabase conectado a una organización que el `.memlog.md` prohíbe usar);
- cómo se mapea cada perfil de EAS a `dev` o `prod`;
- de dónde salen los datos semilla de `stores` (Buscalibre, Bubok, Nacional, Panamericana, Lerner).

*Arreglo:* agregarlo a Entornos. La semilla de `stores` va en `supabase/seed.sql` para `dev` y en una migración de datos para `prod`. Los cambios posteriores de `stores` se hacen por el panel (FR-14).

**M-6 — No están definidas las portadas subidas por el Lector (FR-6) en Storage.** No se fijan el bucket, la ruta (`covers/<user_id>/<book_id>.jpg`), las políticas de Storage (lectura pública solo para aprobados), cómo se sube sin conexión (el outbox no lleva binarios) ni el borrado en `delete-account`. *Arreglo:* agregar una regla en AD-5 o AD-6: cola de subidas aparte (`pending_uploads`) que el motor de sync procesa antes de empujar la fila de `books` con `cover_path`.

**M-7 — El outbox no define orden, reintentos ni entradas venenosas.** No se dice:
- si respeta el orden de dependencias (un `list_books` antes que su `lists` o `user_books` falla por FK);
- qué hace con un error permanente (RLS, constraint): ¿bloquea la cola o pasa a una cola de errores?;
- la política de reintentos;
- cuándo corre el sync (al abrir, al reconectar, tras escribir).

*Arreglo:* en AD-2: FIFO por `queued_at` (lo que preserva el orden padre→hijo), reintentos con backoff exponencial, errores 4xx permanentes a `outbox_failed` con un evento de analítica, y disparadores explícitos de sync.

**M-8 — Puede que la misma persona termine con dos cuentas entre Apple y Google.** Con Apple + Google en ambas plataformas, una persona que entra con Apple en iOS y con Google en Android puede quedar con dos cuentas. Con "Ocultar mi correo" de Apple no hay vinculación por correo, y FR-1 exige recuperar "la misma Biblioteca". *Arreglo:* decidir y anotar una de dos políticas: (a) el proveedor se elige una vez y la app recuerda en el onboarding cuál se usó, o (b) se permite vincular identidades desde Perfil (`linkIdentity` de Supabase). Una tercera vía es dejarlo como pregunta abierta para UX.

**M-9 — NFR-1 (plataformas mínimas) y NFR-7 (accesibilidad) no aparecen en el spine.** NFR-7 (Dynamic Type, lector de pantalla, contraste AA) es transversal: cada componente de cada historia debe cumplirlo. Con Android, eso incluye TalkBack y la escala de fuente del sistema. No hay convención ni fila en el mapa. Tampoco se fijan las versiones mínimas de iOS y Android ni si iPad está soportado. *Arreglo:* agregar a Consistency Conventions: "todo elemento interactivo tiene `accessibilityLabel` y `accessibilityRole`; no se desactiva `allowFontScaling`; los colores salen del tema con pares verificados AA". Agregar al mapa NFR-1 con las versiones mínimas que exige Expo SDK 58.

**M-10 — No se dice qué pasa con FR-21 y FR-22 en Android.** El usuario decidió iOS + Android, pero el mapa asigna FR-21 y FR-22 a `expo-widgets` sin decir qué pasa en Android. La Live Activity no existe en Android; el equivalente sería una notificación persistente. Conviene confirmar el soporte de Android de `expo-widgets`. *Arreglo:* en Deferred o en el mapa, indicar "Android: FR-21 como notificación persistente / FR-22 widget Android, se decide en H3", o "solo iOS", y registrarlo con el usuario.

**M-11 — `catalog-lookup` no tiene envolvente de cuota, abuso ni tiempos.** No se dice:
- si la función exige un JWT válido (un cliente con la anon key podría agotar la cuota de Google Books);
- si hay límite por Lector;
- cómo se procesa la importación masiva de FR-26 y FR-27 (cientos de ISBN contra la cuota diaria);
- qué presupuesto de tiempo tiene cada fuente para cumplir NFR-3 (< 2 s p90), es decir, consultas en paralelo con timeout y respuesta parcial.

*Arreglo:* ampliar AD-6 con JWT obligatorio, timeout por fuente, consultas en paralelo, y un endpoint o modo por lotes con cola para importaciones.

**M-12 — El borrado de cuenta queda incompleto frente a FR-2 y la Ley 1581.** `delete-account` no menciona las portadas en Storage, la persona en PostHog (`distinct_id`), los `reports` del Lector ni sus Libros comunitarios **pendientes o rechazados**. Con `created_by = null` y estado pendiente, quedan huérfanos invisibles. *Arreglo:* el borrado elimina los Libros comunitarios no aprobados y sus portadas, pide a PostHog el borrado de la persona, desvincula solo los aprobados y registra el borrado de forma anónima si se requiere como prueba.

**M-13 — No se sabe quién crea `profiles` y `consents`.** No se dice si `profiles` lo crea un trigger sobre `auth.users` o el cliente, ni si `consents` viaja por el outbox (podría quedar en cola mientras la app "pasa" el onboarding) o por una llamada directa. AD-1 no lo incluye entre los caminos de red. *Arreglo:* el consentimiento se registra con una llamada directa (RPC `accept_consent(version)`) que crea `consents` y `profiles` en una sola transacción. El onboarding no avanza sin la respuesta.

**M-14 — No se exigen pruebas para el motor de sync.** Solo `src/domain` y RLS tienen pruebas obligatorias. El motor de sync es el componente con más riesgo de pérdida de datos. *Arreglo:* agregar a Pruebas: "`src/data/sync` con pruebas de integración contra Supabase local (`supabase start`): conflicto LWW, re-alta tras borrado, dos dispositivos, entrada venenosa".

### Low

**L-1 — La altitud no coincide.** El frontmatter dice `altitude: feature`; el `.memlog.md` dice "producto completo (MVP)" y el alcance cubre H1–H4. Unificar.

**L-2 — Falta fijar `@supabase/supabase-js`.** Sigue como `[ASSUMPTION]`. Fijar la versión exacta al crear el proyecto y registrarla en `.memlog.md`.

**L-3 — `AppError` sin catálogo ni librería de i18n.** No se dice dónde vive el catálogo de `AppError.code` (por ejemplo `src/domain/errors.ts`) ni qué librería de i18n se usa. La primera historia lo decidirá sola. Conviene nombrarla.

**L-4 — Falta la semántica de zona horaria.** No se dice qué pasa con la Racha si el Lector cambia `profiles.timezone` o viaja, ni a qué día se asigna una sesión que cruza la medianoche. Fijarlo en `src/domain/stats.ts`: se usa el día de `started_at` en la zona horaria vigente al calcular.

**L-5 — Falta la primera bajada y el cambio de usuario.** No se dicen el tamaño de página de la bajada inicial ni si la base local es una por usuario (nombre de archivo por `user_id`) o si se borra al cambiar de cuenta.

**L-6 — El ER está incompleto.** No muestra `stores`, `consents`→`profiles` como clave de usuario, `book_authors` como tabla, ni la relación de `reports` con el Lector. Completarlo para que coincida con AD-5 y AD-7.

**L-7 — AD-1 dice "solo tres caminos" de red y hay más.** Hay al menos otros: PostHog, apertura de Enlaces, subida de portadas (M-6), el intercambio del token de Apple (H-7) y el consentimiento (M-13). Reformular como "lista cerrada" y mantenerla al día.

**L-8 — NFR-6 implícita.** No hay una línea que prohíba el scraping. AD-6 ya limita a APIs. Agregar a AD-6: "solo APIs oficiales; nunca scraping de Librerías ni fuentes".

## 5. Cobertura FR / NFR

| Requisito | Cubierto por | Estado |
| --- | --- | --- |
| FR-1 | AD-11, AD-3 | Parcial: identidades entre plataformas (M-8) |
| FR-2 | AD-11 | Parcial: token de Apple (H-7), borrado incompleto (M-12) |
| FR-3 | AD-11 | Parcial: camino de escritura del consentimiento (M-13) |
| FR-4, FR-5 | AD-6 | Parcial: identidad de `books` (H-2), cuota y tiempos (M-11) |
| FR-6 | AD-5, AD-2 | Parcial: alta sin conexión de `books` (H-2), portada (M-6) |
| FR-7, FR-8 | AD-5 | OK |
| FR-9 a FR-11 | AD-1, AD-2, AD-7 | Parcial: claves naturales (C-2), LWW por fila (H-1) |
| FR-12 | Mapa | Parcial: composición entre features (M-3) |
| FR-13 | AD-10 | Parcial: país sin columna (M-2) |
| FR-14 | AD-10, AD-13 | OK |
| FR-15 | AD-8 | Parcial: varios dispositivos (M-1) |
| FR-16 | AD-9 | Parcial: almacenamiento del progreso (M-2) |
| FR-17 a FR-20 | AD-2, AD-9 | OK |
| FR-21, FR-22 | AD-8, AD-9, Deferred | Parcial: Android (M-10) |
| FR-23 | AD-2, Deferred | OK (H3) |
| FR-24 | AD-6 | OK |
| FR-25 | Deferred (P-3) | OK como diferido |
| FR-26, FR-27 | AD-2, AD-6, AD-7 | Parcial: importación masiva y cuota (M-11) |
| FR-28 | AD-7 | OK |
| NFR-1 | — | **No cubierto** (M-9) |
| NFR-2 | AD-1 a AD-4 | **Defectuoso** (C-1, C-2, H-1) |
| NFR-3 | AD-6 | Parcial (M-11) |
| NFR-4 | Convención de textos | OK |
| NFR-5 | AD-5, AD-13 | OK |
| NFR-6 | AD-6 (implícito) | Parcial (L-8) |
| NFR-7 | — | **No cubierto** (M-9) |
| NFR-8 | Entornos | **En conflicto** (H-5) |

## 6. Lo que está bien y conviene conservar

- El paradigma local-first con un único motor de sync y la prohibición de que las features escriban en Supabase (AD-1, AD-2) eliminan la principal fuente de divergencia.
- Los UUID v7 del cliente (AD-4), el borrado lógico y las sesiones como marcas de tiempo (AD-8) son las decisiones correctas para FR-15 y NFR-2.
- El Catálogo detrás de `catalog-lookup`, con normalización de ISBN gemela y pruebas compartidas (AD-6), aísla P-2, que es el mayor riesgo del producto.
- Las estadísticas y la Racha como funciones puras en `src/domain` (AD-9) evitan dos implementaciones distintas en la app y el widget.
- RLS con pruebas SQL y moderación solo con service role (AD-5) cumple la guía 1.2 de Apple sin construir pantallas.
- La analítica con un catálogo tipado y sin PII (AD-13) es coherente con la Ley 1581.
- Lo diferido está bien acotado y cada punto dice de qué depende.
- El spine es coherente con las decisiones más recientes del usuario: iOS + Android con Expo, Apple + Google, Supabase en una cuenta personal y prohibición de la organización institucional.

## 7. Orden sugerido de corrección

1. **C-1, C-2 y H-1:** reescribir AD-3, AD-4 y AD-7 como un solo "contrato de sync" (cursor del servidor, `sync_push` con LWW, ids deterministas, decisión por campo o por fila).
2. **H-2 y H-6:** alcance de la caché local y mecanismo reactivo.
3. **H-3, H-4, H-5 y M-4, M-5:** nueva sección "Operación": entornos, despliegue de migraciones, secretos, backups, errores, release/OTA y tabla de costos. Llevar NFR-8 al usuario.
4. **H-7:** ampliar AD-11.
5. Medium y low en una segunda pasada.
