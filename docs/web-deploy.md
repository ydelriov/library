# Versión web: vista previa local, despliegue en Cloudflare Pages e inicio de sesión (Historias 1.4 y 1.5)

La web es un **sitio estático**: `npm run web:build` (`expo export -p web`) escribe en `dist/` un
HTML por ruta (`index.html`, `sign-in.html`, `auth-callback.html`, …), los bundles en `dist/_expo/` y una copia de
`public/_headers`. No hace falta servidor propio: Cloudflare Pages (plan gratuito) sirve la carpeta
`dist/` tal cual.

> Desde la Historia 1.5 la web permite entrar con Google y con Apple (redirección de página completa
> a `/auth-callback`). Para que funcione con cuentas reales hay que registrar las URLs de la
> sección 7 en Supabase.

## 1. Vista previa local

```bash
npm run web:build   # export estático en dist/
npm run web:serve   # http://localhost:4173 (otro puerto: npm run web:serve -- --port 5000)
```

`web:serve` (`scripts/serve-web.mjs`) sirve `dist/` igual que Cloudflare Pages: `/sign-in` entrega
`sign-in.html`, una ruta desconocida entrega `index.html` y **los encabezados salen de
`public/_headers`**, el mismo archivo que lee Cloudflare. Lo que pruebas en local es lo que se
despliega.

Las variables `EXPO_PUBLIC_*` se leen de `.env.local` al construir (ver
`docs/setup-google-supabase.md`). Sin ellas la web abre igual, sin conexión a Supabase.

Para desarrollar con recarga en vivo: `npx expo start --web`. `metro.config.js` aplica los mismos
encabezados en ese servidor.

### Prueba automática

```bash
npx playwright install chromium   # solo la primera vez en cada equipo
npm run test:web
```

`test:web` exporta el sitio (en una carpeta temporal, con configuración de prueba), lo sirve con
`scripts/serve-web.mjs` y lo abre en Chromium sin ventana. Comprueba: un HTML por ruta y `_headers`
copiado; que el bundle no contiene `expo-secure-store` ni los SDK nativos de Google y Apple; los
encabezados COOP/COEP; `crossOriginIsolated === true`; la pantalla de entrada (Google y Apple
activos); el ancho máximo de 480 px centrado en una ventana de 1440 px; que Tab llega a los botones
con indicador de foco visible; y que la sesión se guarda en `localStorage` y se borra al cerrar
sesión. Además recorre el inicio de sesión web con Supabase **simulado** (`page.route`, ninguna
petición sale del equipo): entrar con Google y con Apple, doble clic (una sola redirección), cancelar,
red caída al canjear con "Reintentar" del mismo proveedor, código rechazado, recarga de
`/auth-callback` con y sin sesión, la página que vuelve de la caché de atrás/adelante (los botones
se reactivan; se simula el evento `pageshow`, porque Chromium sin ventana no usa esa caché: el botón
"Atrás" real se comprueba a mano, sección 7.3) y cerrar sesión.

Desde la Historia 1.7 también comprueba la base local (sección 9): que el export incluye el `.wasm`
de SQLite; con aislamiento, que el perfil queda en OPFS y Perfil muestra el país al recargar sin
red, que una segunda pestaña ve "La app ya está abierta en otra pestaña" (y funciona al recargarla
cuando se cierra la primera) y que tras cerrar sesión el Lector B solo ve su país. Un segundo
servidor **sin encabezados** (como GitHub Pages) comprueba el modo solo en línea: sin
`crossOriginIsolated`, sin nada en OPFS ni descarga del `.wasm`, Perfil lee el país de Supabase
simulado y muestra el aviso "Sin modo sin conexión en este navegador".

Para ver a mano el modo de GitHub Pages en local: `npm run web:serve -- --no-headers`.

## 2. Encabezados de aislamiento (`public/_headers`)

```
/*
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: credentialless
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
```

Los tres últimos son protección básica (la sesión vive en `localStorage` en la web).

SQLite en web (Historia 1.7) necesita que la página esté *cross-origin isolated*. Se usa COEP
`credentialless` y no `require-corp` para que las portadas de Google Books y Open Library sigan
cargando sin encabezados CORP (esas peticiones van sin cookies). Expo copia todo `public/` a `dist/`
en cada export, así que no hay que configurar nada en el panel de Cloudflare.

## 3. Crear el proyecto en Cloudflare Pages (una sola vez)

Usa tu **cuenta personal** de Cloudflare (plan Free).

1. <https://dash.cloudflare.com> → **Workers & Pages → Create → Pages → Connect to Git**.
2. Autoriza la app de Cloudflare en GitHub **solo** para el repositorio de la app y elígelo.
3. Configuración del build:

   | Campo | Valor |
   |-------|-------|
   | Project name | `library-dev` (la URL será `library-dev.pages.dev`) |
   | Production branch | `main` |
   | Framework preset | `None` |
   | Build command | `npm run web:build` |
   | Build output directory | `dist` |
   | Root directory | (vacío) |

4. **Environment variables** (en *Production* y en *Preview*). Expo las incrusta en el bundle al
   construir: si cambias una, vuelve a desplegar.

   | Variable | Valor |
   |----------|-------|
   | `NODE_VERSION` | `22` (la misma que fija `.nvmrc` en el repo; Cloudflare también lee ese archivo) |
   | `EXPO_PUBLIC_SUPABASE_URL` | URL del proyecto Supabase `dev` |
   | `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | clave `sb_publishable_…` |
   | `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | ID de cliente web de Google |
   | `EXPO_PUBLIC_POSTHOG_KEY` | clave pública de PostHog (cuando exista) |
   | `EXPO_PUBLIC_PRIVACY_CONTACT_EMAIL` | correo de contacto de la política de privacidad |

   Son valores públicos (quedan dentro de la web). **Nunca** pongas aquí la clave `secret`, la
   `service_role`/`anon` heredadas ni la clave `.p8` de Apple.

5. **Save and Deploy**. Cloudflare instala dependencias con `npm ci` (usa `package-lock.json`),
   ejecuta el build y publica `dist/`.

`prod` (proyecto separado, con su propio Supabase) llega en la Épica 10.

## 4. Vistas previas por rama

Con el repositorio conectado, cada push despliega solo:

- `main` → `https://library-dev.pages.dev`
- cualquier otra rama → `https://<rama>.library-dev.pages.dev` (Cloudflare pasa el nombre a
  minúsculas, cambia `/` y otros símbolos por `-` y lo corta a 28 caracteres; por ejemplo
  `feat/web-base` → `feat-web-base.library-dev.pages.dev`)
- cada commit tiene además su URL fija `https://<hash>.library-dev.pages.dev`

Las URL de cada despliegue aparecen en **Workers & Pages → library-dev → Deployments** y en el
check de Cloudflare del commit en GitHub. Para poder iniciar sesión en ellas hay que registrarlas
en Supabase (sección 7).

## 5. Comprobar un despliegue

1. Abre la URL y la consola del navegador (F12 → *Console*) y escribe:

   ```js
   crossOriginIsolated
   ```

   Debe responder `true`. Si responde `false`, revisa que `dist/_headers` exista en el despliegue
   (*Deployments → el despliegue → Files*) y que no haya otra regla de encabezados en Cloudflare.
2. Opcional, desde la terminal:

   ```bash
   curl -sI https://library-dev.pages.dev/sign-in | grep -i cross-origin
   ```

   Debe mostrar `cross-origin-opener-policy: same-origin` y
   `cross-origin-embedder-policy: credentialless`.
3. Abre la web en una ventana ancha: el contenido queda centrado (máximo 480 px). Con la tecla Tab
   el foco llega a "Continuar con Apple" y "Continuar con Google" con un borde azul visible.
4. Inicia sesión con Google y con Apple (sección 7.3).

## 6. Si algo falla

- **El build falla en Cloudflare**: abre el log del despliegue. Comprueba `NODE_VERSION` y que
  `npm run web:build` funcione en local con el mismo commit.
- **"La app todavía no está configurada…"** o la web no ve Supabase: faltan las variables
  `EXPO_PUBLIC_*` en el entorno (*Production* o *Preview*) del despliegue; agrégalas y vuelve a
  desplegar (**Deployments → Retry deployment**).
- **Una imagen o script de otro dominio no carga** y la consola menciona COEP/CORP: el recurso exige
  credenciales. Anótalo en la historia que lo usa; no quites los encabezados, SQLite en web los
  necesita.
- **Al volver de Google o Apple quedas otra vez en la pantalla de entrada, sin sesión y sin ningún
  mensaje** (por un instante la dirección muestra la *Site URL* con `?code=…`): Supabase no reconoció
  la URL de regreso y devolvió el código a la *Site URL*, que no lo canjea. Agrega la URL del
  despliegue a **Redirect URLs** (sección 7.1).
- **"No pudimos iniciar sesión" justo al volver**: el código caducó o se abrió en otro navegador.
  El verificador PKCE vive en el `localStorage` del navegador que empezó el inicio de sesión: hay
  que terminar en el mismo navegador y en la misma URL (no empezar en `localhost` y volver a
  `pages.dev`).

## 7. Iniciar sesión en la web (Historia 1.5)

"Continuar con Google" y "Continuar con Apple" usan `signInWithOAuth` de Supabase con PKCE y
**redirección de página completa** (no ventana emergente: con COOP `same-origin` la ventana
emergente pierde la comunicación con la página). El recorrido es:

1. La web guarda el verificador PKCE en `localStorage` y el proveedor elegido en `sessionStorage`
   (solo para que "Reintentar" repita el mismo proveedor) y navega a
   `https://<ref>.supabase.co/auth/v1/authorize?provider=google|apple&redirect_to=<origen>/auth-callback`.
2. Google o Apple vuelven a **Supabase** (`https://<ref>.supabase.co/auth/v1/callback`), y Supabase
   redirige a `<origen>/auth-callback?code=…`.
3. `/auth-callback` canjea el código por la sesión (`exchangeCodeForSession`) y lleva al inicio. Si
   el Lector canceló, vuelve a la entrada sin mensaje; si falla la red o el código, vuelve a la
   entrada con el mensaje y "Reintentar" (en la dirección solo quedan el código de error y el
   proveedor, nunca datos personales).

En la web no se usan los SDK nativos ni la Edge Function `apple-token-exchange` (solo iPhone).

### 7.1 URLs en Supabase

En el proyecto `library-dev`: **Authentication → URL Configuration**.

- **Site URL**: `https://library-dev.pages.dev` (la URL de producción del proyecto de Pages; es el
  destino por defecto cuando una URL de regreso no está permitida).
- **Redirect URLs** (además de `library://auth-callback`, que ya usa Apple en Android):

  | URL | Para qué |
  |-----|----------|
  | `https://library-dev.pages.dev/**` | rama `main` |
  | `https://*.library-dev.pages.dev/**` | vistas previas por rama y por commit |
  | `http://localhost:8081/**` | `npx expo start --web` |
  | `http://localhost:4173/**` | `npm run web:serve` (opcional) |

  El `*` de Supabase cubre un solo nivel de subdominio (`feat-web-base.library-dev.pages.dev`) y
  `**` cualquier ruta, incluida `/auth-callback`. Cuando exista `prod` (Épica 10) su Supabase
  tendrá solo su propia URL, sin comodines de vista previa.

### 7.2 Google y Apple: sin URLs web propias

Google y el Services ID de Apple **solo** conocen la URL de callback de Supabase; las URLs de la web
(producción, vistas previas, `localhost`) se registran únicamente en Supabase (7.1).

- **Google**: en el cliente OAuth **web** (`library-web`), *URI de redireccionamiento autorizados*
  → `https://<ref>.supabase.co/auth/v1/callback` (ver `docs/setup-google-supabase.md`, paso 2).
  No hace falta agregar orígenes de JavaScript.
- **Apple**: el Services ID `com.ydelriov.library.web` ya tiene como *Return URL*
  `https://<ref>.supabase.co/auth/v1/callback` (paso 6.1 de la misma guía). Nada más que agregar.

### 7.3 Verificar con cuentas reales

1. Abre la URL del despliegue (o `npx expo start --web`) → **Continuar con Google** → elige tu
   cuenta → vuelves por `/auth-callback` al inicio con el saludo. Repite con **Continuar con Apple**.
2. Recarga la página: sigues dentro. **Cerrar sesión** te devuelve a la entrada.
3. Empieza con Google y pulsa **Atrás** del navegador en la pantalla de Google: vuelves a la entrada
   con los botones activos (no se queda en "Entrando…") y sin mensaje; tocar de nuevo un botón
   vuelve a ir al proveedor. Repite en Safari y Firefox, que usan la caché de atrás/adelante de
   forma distinta. Cancelar en la pantalla de Google también te deja en la entrada sin mensaje.
4. **Mismo `uid` en teléfono y web**: entra con la misma cuenta de Google (o de Apple) en el teléfono
   y en la web. En Supabase, **Authentication → Users** debe mostrar **un solo** usuario para esa
   cuenta (mismo *UID*, con el proveedor en la columna *Provider*). En la web también puedes verlo
   en la consola del navegador:

   ```js
   JSON.parse(localStorage.getItem('sb-library-auth')).user.id
   ```

   Si aparecen dos usuarios con el mismo correo, uno por plataforma, revisa que el proveedor de
   Supabase tenga los IDs de cliente correctos (Google: el cliente web primero; Apple: el Services
   ID primero y luego el bundle ID). Para Apple con "Ocultar mi correo" el `uid` coincide igual: lo
   determina el identificador de Apple, no el correo.

## 8. Publicar en GitHub Pages (alternativa)

El flujo `.github/workflows/deploy-web.yml` publica la web en `https://ydelriov.github.io/library/` cada vez que se sube algo a `main` (o a mano desde la pestaña Actions).

1. **Requisito de GitHub:** Pages en un repositorio privado necesita un plan pago (GitHub Pro). Con el plan gratuito, el repositorio tiene que ser público. El sitio publicado es visible para cualquiera con el enlace, aunque el repositorio sea privado.
2. **Activar Pages:** Settings → Pages → Source: **GitHub Actions**.
3. **Variables (opcional):** Settings → Secrets and variables → Actions → Variables: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_POSTHOG_KEY`. Sin ellas, la web muestra "La app todavía no está configurada".
4. **Supabase:** agregar `https://ydelriov.github.io/library/**` a las Redirect URLs.

**Limitación:** GitHub Pages no permite encabezados propios, así que no envía COOP/COEP y ningún navegador queda con `crossOriginIsolated`. Desde la Historia 1.7, la web publicada en Pages funciona como en Safari: **solo con conexión**, sin base local. Para el modo sin conexión en Chrome, Edge y Firefox hay que publicar en Cloudflare Pages (secciones 1 a 7).

La subruta `/library` se define con `EXPO_PUBLIC_BASE_URL` (ver `.env.example`); en Cloudflare Pages se deja vacía.

## 9. Base local por Lector: Cloudflare frente a GitHub Pages (Historia 1.7)

La app guarda los datos del Lector en una base SQLite propia de cada cuenta (`library-<uid>.db`;
en el teléfono es un archivo de la app, en la web vive en OPFS). Las migraciones están en
`src/data/db/migrations/` y se aplican al abrir según `PRAGMA user_version`. Cerrar sesión cierra
la base, pero el archivo queda en el dispositivo (borrarlo es la Historia 2.5).

| Dónde se abre | `crossOriginIsolated` | Base local | Qué ve el Lector |
|---------------|----------------------|------------|------------------|
| Cloudflare Pages (con `_headers`) en Chrome, Edge, Firefox | sí | SQLite en OPFS | La app abre sin red; Perfil lee el país de la base local |
| GitHub Pages, cualquier navegador | no | ninguna | Solo con conexión; Perfil lee el país de Supabase y muestra "Sin modo sin conexión en este navegador" |
| Safari / WebKit (también iPhone y iPad), en cualquier hosting | no | ninguna | Igual que GitHub Pages |
| `npx expo start --web` | sí (`metro.config.js`) | SQLite en OPFS | Igual que Cloudflare |

- En los navegadores sin aislamiento el `.wasm` de SQLite ni se descarga.
- Con base local, **una sola pestaña** puede usarla (Web Locks, bloqueo `library-db`). Las demás
  muestran "La app ya está abierta en otra pestaña" y un botón "Recargar", que funciona cuando la
  primera pestaña se cierra o cierra sesión (cerrar sesión libera el bloqueo). Sin aislamiento no hay base, así que no hay límite de pestañas.
- Si la base no se puede abrir o migrar (`db_unavailable`), la app sigue en modo en línea, Perfil
  muestra un aviso discreto y se registra en la consola sin datos personales. Se vuelve a intentar
  en la siguiente comprobación (por ejemplo, al volver la app al primer plano).
- Para pasar de GitHub Pages a Cloudflare no hay nada que migrar: la primera visita con
  aislamiento crea la base y baja el perfil de Supabase.
