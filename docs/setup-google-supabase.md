# Conectar Google y Supabase (Historia 1.2)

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
   - **Aplicación web** (nombre `library-web`). Sin orígenes ni URIs. Copia el *ID de cliente* →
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
