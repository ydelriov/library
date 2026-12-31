# Conectar Google, Apple y Supabase (Historias 1.2, 1.3, 1.5, 1.6, 2.2, 2.4, 2.9 y 3.2)

La app ya trae el código de "Continuar con Google". Para que funcione de verdad hay que crear el
proyecto Supabase `dev` y los IDs de cliente OAuth de Google, y poner los valores en `.env.local`.
Sin esas variables la pantalla de entrada muestra que falta configuración y no llama a Google.

> Usa tu **cuenta personal** de Supabase. No uses la organización institucional.

## 1. Proyecto Supabase `dev`

1. Entra a <https://supabase.com/dashboard> con tu cuenta personal y crea una organización
   personal (plan Free) si no tienes una.
2. Crea el proyecto `library-dev` (región más cercana; plan Free). Guarda la contraseña de la base
   en tu gestor de contraseñas, no en el repo.
3. En **Project Settings → API Keys** copia:
   - la **Project URL** (`https://<ref>.supabase.co`) → `EXPO_PUBLIC_SUPABASE_URL`
   - la clave **publishable** (`sb_publishable_…`) → `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

   No copies la clave `secret` ni las claves heredadas `anon`/`service_role`: la app rechaza
   cualquier clave que no empiece por `sb_publishable_`.

## 2. IDs de cliente OAuth de Google

En <https://console.cloud.google.com> (con tu cuenta personal):

1. Crea un proyecto, por ejemplo `library`.
2. **APIs y servicios → Pantalla de consentimiento de OAuth**: tipo *Externo*, nombre
   "Biblioteca", tu correo de soporte. Mientras esté en modo *Prueba*, agrega tu cuenta de Google
   en *Usuarios de prueba*.
3. **APIs y servicios → Credenciales → Crear credenciales → ID de cliente de OAuth**, tres veces:
   - **Aplicación web** (nombre `library-web`). Sin orígenes de JavaScript. En *URI de
     redireccionamiento autorizados* agrega la URL de callback de Supabase:
     `https://<ref>.supabase.co/auth/v1/callback` (la usa el inicio de sesión desde la web,
     Historia 1.5; las URLs de la web en sí se registran solo en Supabase, ver
     `docs/web-deploy.md`, sección 7). Copia el *ID de cliente* →
     `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` y también el *Secreto del cliente* (solo para Supabase,
     paso 3).
   - **iOS** con el ID de paquete `com.ydelriov.library` → copia el *ID de cliente* →
     `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`.
   - **Android** con el nombre de paquete `com.ydelriov.library` y la huella **SHA-1** del
     certificado que firma la app. Para un development build de EAS:
     `eas credentials -p android` → perfil `development` → copia el SHA-1. Si compilas en local
     con `npx expo run:android`, usa el SHA-1 del keystore de depuración:
     `keytool -list -v -keystore android/app/debug.keystore -alias androiddebugkey -storepass android -keypass android`.
     Si luego firmas con otro certificado (preview, production, Play Store), crea otro cliente
     Android con ese SHA-1. El ID de cliente Android no se copia a ningún lado: Google lo reconoce
     por el paquete y el SHA-1.

## 3. Activar Google en Supabase

En el proyecto `library-dev`: **Authentication → Sign In / Providers → Google**:

1. Actívalo.
2. **Client IDs**: pega el ID del cliente **web** y, separado por coma, el ID del cliente **iOS**
   (el web primero).
3. **Client Secret**: el secreto del cliente web.
4. Activa **Skip nonce checks** (el SDK nativo de Google en iOS no permite fijar el nonce).
5. Guarda.

## 4. Llenar `.env.local`

```sh
cp .env.example .env.local
```

Completa `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` y `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`. `.env.local` está en
`.gitignore`; nunca lo subas.

`app.config.ts` lee `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` para registrar el esquema de URL de Google en
iOS, así que después de cambiarlo hay que generar un development build nuevo
(`npx expo run:ios` / `eas build --profile development`). Expo Go no sirve.

Para builds en EAS, carga las mismas variables en el entorno `development` de EAS
(`eas env:create`), porque `.env.local` no se sube.

## 5. Verificar

En cada teléfono (iPhone y Android) con el development build:

1. Toca **Continuar con Google**, elige tu cuenta → llegas al inicio con el saludo.
2. Cierra la app por completo y ábrela → entras directo, sin volver a iniciar sesión.
3. En Supabase, **Authentication → Users** muestra tu usuario; el `uid` es el mismo tras reabrir.
4. Toca **Cerrar sesión** → vuelves a la pantalla de entrada.

En la web (Historia 1.5), Google no usa el SDK nativo sino la redirección OAuth de Supabase: el
mismo cliente web y su secreto bastan. Las URLs web a registrar en Supabase y cómo comprobar que el
`uid` es el mismo en el teléfono y en la web están en `docs/web-deploy.md`, sección 7.

## 6. Sign in with Apple (Historia 1.3)

"Continuar con Apple" usa la hoja nativa en iPhone y el flujo web de Apple en Android (vuelve a la
app por `library://auth-callback`). En iPhone, además, la app envía el `authorizationCode` a la Edge
Function `apple-token-exchange`, que guarda el refresh token de Apple en la tabla `apple_tokens`
(solo para revocar la cuenta cuando el Lector la borre, Historia 10.1). Hace falta la cuenta de
Apple Developer (de pago) y el proyecto Supabase del paso 1.

> La clave `.p8` y la clave `secret` de Supabase **nunca** van al repo ni a `.env.local`: solo a
> los secretos de la función (`supabase secrets set`). `*.p8` ya está en `.gitignore`.

### 6.1 Apple Developer

En <https://developer.apple.com/account> → **Certificates, Identifiers & Profiles**:

1. **Identifiers → App IDs**: abre (o crea) `com.ydelriov.library` y activa **Sign in with
   Apple** (*Enable as a primary App ID*). Guarda. Anota tu **Team ID** (arriba a la derecha).
2. **Identifiers → Services IDs** → **+**: descripción "Biblioteca web", identificador
   `com.ydelriov.library.web` (este es el **Services ID**, lo usa el flujo de Android). Actívale
   **Sign in with Apple** → **Configure**:
   - *Primary App ID*: `com.ydelriov.library`.
   - *Domains and Subdomains*: `<ref>.supabase.co`.
   - *Return URLs*: `https://<ref>.supabase.co/auth/v1/callback` (la misma sirve para Android y
     para la web: Apple nunca ve las URLs de la web).
3. **Keys** → **+**: nombre `library-siwa`, activa **Sign in with Apple** → *Configure* → App ID
   `com.ydelriov.library`. Descarga el `.p8` (**solo se descarga una vez**) y anota el **Key ID**.
   Guarda el `.p8` en tu gestor de contraseñas, fuera del repo.

### 6.2 Proveedor Apple en Supabase

En `library-dev`: **Authentication → Sign In / Providers → Apple**:

1. Actívalo.
2. **Client IDs**: el **Services ID** primero y, separado por coma, el bundle ID:
   `com.ydelriov.library.web,com.ydelriov.library`. (El Services ID va primero porque es el que usa
   el flujo web; el bundle ID es el `aud` del `identityToken` nativo de iPhone.)
3. **Secret Key (for OAuth)**: el client secret JWT que Supabase pide para el flujo web. Genéralo
   con el Team ID, el Key ID, el Services ID y el `.p8` (el panel de Supabase enlaza a su
   generador, o usa cualquier script que firme un JWT ES256). **Caduca a los 6 meses como máximo:
   crea un recordatorio para rotarlo cada semestre**; si caduca, Apple deja de funcionar en Android
   (en iPhone sigue funcionando).
4. Guarda.

Luego **Authentication → URL Configuration → Redirect URLs** → agrega `library://auth-callback`.
Sin esa URL, Supabase no devuelve el código a la app en Android. Las URLs de la web (Historia 1.5)
van en la misma lista: ver `docs/web-deploy.md`, sección 7.1.

### 6.3 Base de datos y Edge Function

Con la [CLI de Supabase](https://supabase.com/docs/guides/local-development/cli/getting-started)
enlazada al proyecto (`supabase link --project-ref <ref>`):

```sh
# Tabla apple_tokens (RLS sin políticas: ningún cliente la lee ni escribe)
supabase db push

# Secretos de la función. APPLE_PRIVATE_KEY es el contenido del .p8.
supabase secrets set APPLE_TEAM_ID=<team-id> APPLE_KEY_ID=<key-id> \
  APPLE_BUNDLE_ID=com.ydelriov.library
supabase secrets set APPLE_PRIVATE_KEY="$(cat /ruta/fuera/del/repo/AuthKey_<key-id>.p8)"

# Clave secret de Supabase (sb_secret_…, Project Settings → API Keys). Si el proyecto ya expone
# SUPABASE_SECRET_KEYS a las funciones, este paso sobra. Nunca uses la service_role heredada.
supabase secrets set SB_SECRET_KEY=<sb_secret_…>

# La función valida el JWT en su código, por eso se despliega sin la verificación del gateway.
supabase functions deploy apple-token-exchange --no-verify-jwt
```

`APPLE_BUNDLE_ID` es el bundle ID (no el Services ID): el `authorizationCode` de iPhone se emite
para la app. El client secret que firma la función dura 5 minutos y se crea en cada llamada, así
que no hay que rotarlo.

### 6.4 Development build

`app.json` ya declara `ios.usesAppleSignIn` y el plugin `expo-apple-authentication`. Después de
activar Sign in with Apple en el App ID, genera un development build nuevo para iPhone
(`eas build --profile development --platform ios`) para que el perfil de aprovisionamiento incluya
el permiso. En Android no hace falta nada nativo.

### 6.5 Verificar

1. En iPhone: **Continuar con Apple** → Face ID → llegas al inicio. En Supabase,
   **Authentication → Users** muestra el usuario con proveedor Apple y **Table Editor →
   apple_tokens** tiene una fila con su `user_id`. Si no aparece, revisa los logs de la función
   (**Edge Functions → apple-token-exchange → Logs**): solo registran códigos y estados HTTP.
2. En Android: **Continuar con Apple** → se abre el navegador → entras con tu Apple ID → vuelves a
   la app con sesión. Cerrar el navegador sin terminar te deja en la entrada sin mensaje.
3. Cierra y reabre la app: sigues dentro. **Cerrar sesión** te devuelve a la entrada.
4. Opcional, en el Mac con Docker: `supabase start` y `supabase test db` ejecuta
   `supabase/tests/apple_tokens.test.sql` contra la base local.

## 7. Onboarding y consentimiento (Historia 1.6)

Al entrar por primera vez, el Lector elige su país y acepta la política de privacidad (borrador
`2026-12-borrador`, pantalla `/privacidad`). La app llama a la Edge Function `accept-consent`, que
valida el JWT, el país y la versión, y ejecuta la función SQL `accept_consent`: crea la fila de
`consents` (fecha, versión, país) y la de `profiles` en una sola transacción. Los clientes no
escriben ninguna de las dos tablas; solo leen su propio perfil.

### 7.1 Base de datos y Edge Function

Con la CLI enlazada al proyecto `dev` (nunca a una organización institucional):

```sh
# Tablas profiles y consents, secuencia server_seq y función accept_consent
supabase db push

# La misma clave secret de la sección 6.3 (si ya la configuraste, este paso sobra).
supabase secrets set SB_SECRET_KEY=<sb_secret_…>

# La función valida el JWT en su código, por eso se despliega sin la verificación del gateway.
supabase functions deploy accept-consent --no-verify-jwt
```

La función responde 204 al aceptar, 400 con un país fuera de la lista o una versión distinta de la
actual, 401 sin un JWT válido, 405 con otro método y 500 si no pudo guardar. Atiende el preflight
CORS porque la web la llama desde el navegador. Sus logs solo registran códigos (sin ids, tokens ni
correos).

### 7.2 Correo de contacto

Agrega `EXPO_PUBLIC_PRIVACY_CONTACT_EMAIL` a `.env.local` (y como variable del repositorio para el
workflow de GitHub Pages, ver `docs/web-deploy.md`). Perfil lo muestra como enlace `mailto:` y la
política lo cita; sin él, ambos dicen "Correo de contacto por definir".

### 7.3 Verificar

1. Entra con una cuenta nueva: ves "Antes de empezar" con Colombia marcada. Ni `/` ni `/profile`
   abren otra pantalla.
2. Toca **Leer la política de privacidad**: ves el borrador con su versión; **Volver** regresa al
   onboarding.
3. En modo avión, toca **Aceptar**: aparece el aviso de que necesitas conexión y sigues en el
   onboarding. Con conexión, **Aceptar** te lleva al inicio. En **Table Editor**, `consents` tiene
   la fila con la fecha, la versión y el país, y `profiles` la fila con tu `uid`.
4. Cierra y reabre la app (también sin conexión): entras directo al inicio. En otro dispositivo,
   con la misma cuenta, tampoco ves el onboarding.
5. **Perfil** muestra la política, el correo de contacto y **Cerrar sesión**.
6. Opcional, en el Mac con Docker: `supabase test db` ejecuta también
   `supabase/tests/profiles_consents.test.sql`.

## 8. Catálogo: consultar un Libro por ISBN (Historia 2.2)

En **Agregar**, el Lector escribe un ISBN (10 o 13 dígitos, con o sin guiones). La app lo valida
y lo normaliza a ISBN-13 sin llamar a la red si no es válido; si lo es, llama a la Edge Function
`catalog-lookup`. La función valida el JWT, busca el ISBN en `books` y, si no está, pregunta en
paralelo a Google Books y a Open Library (cada una con un límite de 4 s), guarda el Libro en
`books`, `authors` y `book_authors` (`source = 'external'`, `moderation_status = 'approved'`) y lo
devuelve. Los clientes solo leen el Catálogo (RLS); nunca lo escriben.

### 8.1 Base de datos y Edge Function

Con la CLI enlazada al proyecto `dev` (nunca a una organización institucional):

La migración del Catálogo (`*_catalog.sql`) usa la secuencia `server_seq` y el trigger
`assign_server_seq` que crea la de la Historia 1.6 (`*_profiles_consents.sql`): esa debe estar
aplicada antes (`supabase db push` las aplica en orden).

```sh
# Tablas books, authors y book_authors con RLS, y la función catalog_store_external_book
supabase db push

# La misma clave secret de la sección 6.3 (si ya la configuraste, este paso sobra).
supabase secrets set SB_SECRET_KEY=<sb_secret_…>

# Opcional: clave de Google Books (Google Cloud → APIs y servicios → Books API → Credenciales).
# Sin ella la función funciona igual, con la cuota sin clave de Google.
supabase secrets set GOOGLE_BOOKS_API_KEY=<clave>

# La función valida el JWT en su código, por eso se despliega sin la verificación del gateway.
supabase functions deploy catalog-lookup --no-verify-jwt
```

`--no-verify-jwt` solo es seguro porque la función valida el JWT en su código antes de leer o
guardar nada (`verifyUser` con `auth.getUser`): sin un token válido responde 401. No quites esa
comprobación.

La función responde 200 con `{ book, source }` (`source`: `cache`, `google` u `openlibrary`) o
con `{ book: null, source: 'none', code: 'catalog_not_found' }` si todas las fuentes dicen que no
conocen el ISBN o si ese Libro fue retirado; 400 con un ISBN inválido, 401 sin un JWT válido (la
app pide volver a entrar), 405 con otro método, 500 si no pudo leer o guardar `books` y 502 si
ninguna fuente lo encontró y al menos una falló o tardó demasiado (la app ofrece «Reintentar»).
Si existe un Libro comunitario pendiente con ese ISBN y una fuente externa lo conoce, la función lo
aprueba con los datos externos (mismo id). Sus logs solo registran
códigos y duraciones (sin ISBN, títulos, ids ni tokens).

### 8.2 Retirar un Libro equivocado

Los Libros no se borran: se retiran con borrado lógico. En **SQL Editor** (corre como `postgres`,
con los mismos permisos que la clave secret; ningún cliente puede hacerlo):

```sql
update public.books set deleted_at = now() where isbn13 = '9789584271136';
```

Desde ese momento ningún Lector lo lee (RLS), `catalog-lookup` responde «no encontrado» para ese
ISBN sin consultar fuentes externas y no lo vuelve a crear. Para deshacerlo,
`update public.books set deleted_at = null where isbn13 = '…';`.

### 8.3 Analítica

La app registra `catalog_lookup_completed` (`source` y `duration_ms`, sin ISBN ni título) desde
`src/data/analytics/events.ts`. Sin `EXPO_PUBLIC_POSTHOG_KEY` no se envía nada; el envío a PostHog
se conecta cuando exista la clave.

### 8.4 Verificar

1. En **Agregar**, escribe el ISBN de un libro que tengas a mano (con o sin guiones) y pulsa Enter: ves la portada (o la portada de
   texto), el título y el autor. En **Table Editor**, `books` tiene la fila con `source = external`
   y `authors` / `book_authors` sus autores.
2. Repite el mismo ISBN: responde desde `books` (en los logs de la función, `source: cache`).
3. Escribe un ISBN con un dígito de control equivocado: el campo lo dice y no hay llamada a la
   función.
4. Un ISBN que nadie conoce muestra «No encontramos este ISBN en el Catálogo.» y «Créalo a mano»
   (deshabilitado hasta la Historia 2.9). En modo avión, el aviso de sin conexión con «Reintentar».
5. Opcional, en el Mac con Docker: `supabase test db` ejecuta también
   `supabase/tests/catalog.test.sql`.

## 9. Subir mis cambios al servidor (Historia 2.4)

Lo que el Lector guarda en el teléfono (outbox de la Historia 2.3) sube solo a Postgres por la
función `sync_push`. Esta migración crea:

- `user_books`: la Biblioteca de cada Lector (RLS: cada uno lee solo las suyas; nadie escribe directo,
  solo por `sync_push`). Borrar el usuario borra sus filas.
- `app_config`: una fila con `min_supported_version` (solo lectura para clientes).
- `sync_push(p_schema_version, p_entries)`: aplica cada entrada con LWW por columna (`field_clock`),
  fija `user_id = auth.uid()` (una fila nueva debe tener como id el UUID v5 de `user_id` + `book_id`,
  con la extensión `uuid-ossp`; los relojes se limitan a 5 minutos en el futuro y en un empate gana el
  valor guardado), es idempotente y responde por entrada `applied` / `stale` o
  `rejected` con un código estable (`invalid_value`, `book_not_found`, `row_not_found`,
  `unknown_column`, `invalid_entry`, `unknown_table`, `forbidden`); para todo el lote,
  `app_outdated` o `account_deleted`.
- Una política más en `books`: el Lector lee también los Libros referenciados por sus `user_books`.

### 9.1 Aplicar la migración

Requiere las migraciones de las secciones 7 y 8 (usa `server_seq`, su trigger y `books`):

```bash
# user_books, app_config, sync_push y la política de books
supabase db push
```

No hay Edge Function nueva: la app llama la RPC con la sesión del Lector.

### 9.2 Fijar `min_supported_version`

`min_supported_version` es la versión del protocolo de subida (`SYNC_SCHEMA_VERSION` en
`src/data/sync/schema-version.ts`, hoy `1`), no la versión de la app en la tienda. La migración deja
`1`. Cuando una versión nueva de la app cambie ese protocolo y ya esté publicada, sube el mínimo en
**SQL Editor**:

```sql
update public.app_config set min_supported_version = 2, updated_at = now() where id = 1;
```

Las apps con una versión menor muestran la pantalla «Actualiza Readi» (la consultan al abrir y
`sync_push` responde `app_outdated`) y no suben nada hasta actualizarse; sus cambios siguen en el
teléfono. Para deshacerlo, vuelve a poner el valor anterior.

### 9.3 Analítica

`sync_failed` (`error_code`) cuando una subida falla por red o servidor (se reintenta con espera
creciente, máximo un minuto) y `outbox_dead_added` (`table`, `error_code`) cuando el servidor rechaza
un cambio para siempre: pasa a `outbox_dead` y Perfil y Biblioteca muestran un aviso. Sin ids ni
datos del Lector.

### 9.4 Verificar

1. En el teléfono (o en la web con aislamiento), guarda un Libro: en **Table Editor**, `user_books`
   tiene la fila con tu `user_id` y su `status`, `field_clock` con el reloj de cada columna y
   `server_seq` > 0.
2. En modo avión cambia su Estado; al recuperar la conexión o volver a la app, la fila cambia sola.
3. En Safari o en GitHub Pages (solo con conexión), guarda un Libro: aparece en Biblioteca, leído del
   servidor. Sin conexión, «Guardar» se deshabilita con «Sin conexión: no puedes guardar cambios
   ahora.».
4. Opcional, en el Mac con Docker: `supabase test db` ejecuta también
   `supabase/tests/user_books_sync.test.sql`.

## 10. Crear un Libro a mano (Historia 2.9)

Cuando un ISBN no está en ninguna fuente, el Lector lo crea a mano. El Libro queda como **Libro
comunitario Pendiente** (`source = 'community'`, `moderation_status = 'pending'`, `created_by` = su
usuario): solo él lo ve hasta que se revise (Épica 5). Esta migración crea:

- `catalog_submit_community_book(p_user_id, p_book, p_authors)`: guarda el Libro con sus autores, o
  devuelve sin tocarlo el que ya existe con ese ISBN si el Lector puede leerlo (`stored`); si es un
  Pendiente de otro Lector responde `in_review`, y si está rechazado, retirado o con otro id,
  `hidden`, sin revelar nada; sin ISBN, un id de otro Lector es `id_taken`; más de 30 Libros
  Pendientes nuevos del mismo Lector en 24 horas, `rate_limited`. Solo la ejecuta `service_role`
  (la Edge Function `book-submit`). El id de un Libro con ISBN debe ser el UUID v5 de su ISBN-13;
  sin ISBN, un UUID v7 del teléfono. `cover_url` solo se fija cuando la foto ya está en el bucket
  (la app vuelve a enviar el Libro con `coverUploaded` después de subirla).
- El bucket privado `covers` (solo `image/jpeg`, hasta 2 MB): una portada por Libro,
  `covers/<book_id>.jpg`. Se lee con la misma regla que la fila de `books` (aprobados, propios o en
  la Biblioteca del Lector); solo el creador de un Libro Pendiente la sube o la reemplaza; nadie la
  borra desde la app. `cover_url` del Libro apunta a
  `<SUPABASE_URL>/storage/v1/object/authenticated/covers/<book_id>.jpg` y la app pide una URL
  firmada para mostrarla.

### 10.1 Aplicar la migración y desplegar `book-submit`

Requiere las migraciones de las secciones 8 y 9 (`books`, `uuid-ossp` y `sync_push`):

```bash
# catalog_submit_community_book, bucket covers y sus políticas de storage.objects
supabase db push

# La misma clave secret de la sección 6.3 (si ya la configuraste, este paso sobra).
supabase secrets set SB_SECRET_KEY=<sb_secret_…>

# La función valida el JWT en su código, por eso se despliega sin la verificación del gateway.
supabase functions deploy book-submit --no-verify-jwt
```

`--no-verify-jwt` solo es seguro porque la función valida el JWT en su código (`auth.getUser`)
antes de guardar nada. Responde 200 con `{ book }` (con `moderationStatus` y `createdBy`), 400
`invalid_book` con el campo inválido (título 1–1000, autores 1–20 de 1–500, editorial ≤ 500,
páginas 1–100000, ISBN, id), 409 `book_unavailable` o `id_taken`, 401 sin JWT válido y 500 si no
pudo guardar; 409 `book_in_review` (otro Lector ya lo creó y está en revisión) y 429
`rate_limited` no son definitivos: la app los deja esperando y los reintenta al abrirse o al volver al
primer plano, sin frenar los demás cambios. Reenviar el mismo Libro responde lo mismo
(idempotente). Sus logs solo registran códigos.

Con el stack local (`supabase start`), `SUPABASE_URL` dentro de las funciones no es https
(`http://kong:8000`): como `books.cover_url` solo acepta https, la función deja `cover_url` en null
aunque la foto se haya subido. En el proyecto `dev` (https) se fija normalmente.

La app sube en este orden lo que el Lector creó, aunque lo haya hecho sin conexión: primero
`book-submit`, luego la fila de `user_books` por `sync_push` y al final la foto a `covers` (y otra
vez `book-submit` para enlazarla). Si `book-submit` rechaza el Libro para siempre, esa entrada y las
que dependen de él pasan a `outbox_dead` (aviso en Perfil y Biblioteca; la Ficha dice «No pudimos
guardar este Libro en el Catálogo. Sigue solo en este teléfono.»; analítica `outbox_dead_added`
con `table` `books`, `user_books` o `covers`). Crearlo otra vez lo vuelve a enviar.

### 10.2 Verificar

1. En Agregar, busca un ISBN que no exista (p. ej. uno colombiano 978-628…): «No encontramos este
   ISBN. ¿Lo creas tú?» → «Créalo a mano» abre «Crear Libro» con el ISBN escrito. Guarda con título y
   autor: aparece en la Biblioteca y su Ficha dice «Solo tú ves este Libro hasta que lo revisemos.».
2. En **Table Editor**, `books` tiene la fila con `source = community`, `moderation_status = pending`
   y tu `created_by`; `user_books` su fila. Con foto, **Storage → covers** tiene `<book_id>.jpg`.
3. Con otra cuenta, busca el mismo ISBN: «No encontramos este ISBN» (el Pendiente ajeno no se ve).
4. En modo avión crea otro Libro sin ISBN: queda en la Biblioteca; al volver la red, sube solo.
5. Opcional, en el Mac con Docker: `supabase test db` ejecuta también
   `supabase/tests/community_books.test.sql`.

## 11. Buscar Libros por título o autor (Historia 2.11)

`catalog-lookup` también busca por texto: con `{ query }` (2 a 200 caracteres) devuelve hasta 20
candidatos sin ISBN repetidos, combinando los Libros del Catálogo que el Lector puede ver
(aprobados, o sus propios Pendientes; nunca borrados), Google Books (`country=CO`,
`maxResults=20`, con `GOOGLE_BOOKS_API_KEY` si existe) y Open Library (`search.json`). En modo texto
**no guarda nada**: cuando el Lector elige un resultado externo, la app lo consulta por ISBN (sección
8) y ahí entra al Catálogo. Responde 200 `{ results, sources }` (vacío si nadie encontró nada), 400
`invalid_query`, 401 sin JWT válido y 502 `sources_unavailable` si todas las fuentes fallaron. Sus logs
solo registran conteos y duraciones, nunca el texto buscado.

La migración `20270102000000_catalog_search.sql` crea:

- la extensión `unaccent` en el esquema `extensions` (si el proyecto la ofrece; Supabase sí): así
  «garcia» encuentra «García». Sin ella la búsqueda solo ignora mayúsculas;
- `catalog_search_fold(text)` (inmutable: minúsculas y, con `unaccent`, sin acentos, con el
  diccionario explícito) y `catalog_search_books(p_user_id, p_query, p_limit)`: la búsqueda por
  título o autor en el Catálogo, solo para `service_role`;
- la extensión `pg_trgm` (si está disponible) y dos índices GIN de trigramas sobre el texto plegado:
  `books_title_fold_trgm_idx` y `authors_name_fold_trgm_idx`.

La respuesta mezcla como mucho 10 Libros del Catálogo, intercalados con los externos para que estos
siempre aparezcan. Los Libros del Catálogo se devuelven tal como están guardados.

**Cuota de Google Books.** Cada búsqueda por texto puede llamar a Google Books y a Open Library (la
app espera 300 ms sin escribir antes de buscar). Para no gastar la cuota diaria de Google (baja
sin clave), la función reutiliza durante 60 s la respuesta de cada fuente externa
para el mismo texto (sin distinguir mayúsculas ni espacios), mientras la instancia siga viva. El
Catálogo se consulta siempre. Con mucho uso, configura `GOOGLE_BOOKS_API_KEY` y revisa la cuota en
Google Cloud Console → APIs → Books API → Cuotas.

### 11.1 Aplicar la migración y volver a desplegar `catalog-lookup`

Requiere las migraciones de las secciones 8 a 10:

```bash
# unaccent, catalog_search_fold y catalog_search_books
supabase db push

# El mismo comando de la sección 8: el modo texto va en la misma función.
supabase functions deploy catalog-lookup --no-verify-jwt
```

Para comprobar si `unaccent` quedó activa (y en qué esquema), en **SQL Editor**:

```sql
select e.extname, n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace
where e.extname in ('unaccent', 'pg_trgm');
select public.catalog_search_fold('García');  -- «garcia» con unaccent; «garcía» sin ella
```

Si `unaccent` se activó **después** de aplicar la migración (la búsqueda solo ignoraba mayúsculas),
recrea la función con el diccionario explícito y reconstruye los índices que dependen de ella:

```sql
create or replace function public.catalog_search_fold(p_text text) returns text
language sql immutable set search_path = ''
as $$ select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(p_text, ''))) $$;
reindex index public.books_title_fold_trgm_idx;
reindex index public.authors_name_fold_trgm_idx;
```

(Cambia `extensions` por el esquema que mostró la primera consulta; omite los `reindex` si no hay
`pg_trgm`.)

### 11.2 Verificar

1. En Agregar (o con «Buscar» del Escáner) escribe «garcia marquez» y espera: aparece la lista de
   resultados y el lector de pantalla dice «N resultados para "garcia marquez"».
2. Toca uno externo: muestra el Libro con su Estado y «Guardar»; en **Table Editor**, `books` tiene
   su fila solo después de elegirlo. Busca otra vez: la fila muestra su Chip de Estado y abre su Ficha.
3. Busca algo que no exista («zzyzx»): «No encontramos nada con "zzyzx".» y «Crearlo a mano» abre
   «Crear Libro» con ese texto en el título.
4. Opcional, en el Mac con Docker: `supabase test db` ejecuta también
   `supabase/tests/catalog_search.test.sql`.

## 12. Listas (Historia 3.2)

Las Listas del Lector viven en `public.lists` y se escriben solo por `sync_push` (que ahora despacha
cada entrada por su `table`). El cambio es aditivo: el protocolo de sincronización sigue en la
versión 2 y nadie vuelve a bajar su Biblioteca.

### 12.1 Orden de publicación

1. **Primero la migración** en el proyecto (dev y luego producción):

   ```bash
   supabase db push   # aplica supabase/migrations/20270104000000_lists.sql
   ```

2. **Después la app** que crea Listas. Una app nueva con un servidor sin `lists` no falla: la bajada
   de Listas se salta (queda un aviso en el registro, sin datos personales) y las Listas creadas en
   el teléfono esperan en el outbox; si `sync_push` las rechaza (`unknown_table`) quedan como
   cambios rechazados. Por eso la migración va antes.

### 12.2 Verificar

1. En la Biblioteca toca «Crear una Lista», escribe «Para regalar» y «Guardar»: en **Table Editor**,
   `lists` tiene la fila con tu `user_id`.
2. Crea «para regalár»: la app dice «Ya tienes una Lista con ese nombre.».
3. Renómbrala y bórrala desde su «…»: `name` cambia y luego `deleted_at` tiene la hora; tus Libros
   siguen en la Biblioteca.
4. Opcional, en el Mac con Docker: `supabase test db` ejecuta también `supabase/tests/lists.test.sql`.
