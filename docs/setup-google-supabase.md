# Conectar Google, Apple y Supabase (Historias 1.2, 1.3 y 1.5)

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
