# Versión web: vista previa local y despliegue en Cloudflare Pages (Historia 1.4)

La web es un **sitio estático**: `npm run web:build` (`expo export -p web`) escribe en `dist/` un
HTML por ruta (`index.html`, `sign-in.html`, …), los bundles en `dist/_expo/` y una copia de
`public/_headers`. No hace falta servidor propio: Cloudflare Pages (plan gratuito) sirve la carpeta
`dist/` tal cual.

> Hasta la Historia 1.5 la web no permite iniciar sesión: "Continuar con Google" aparece atenuado
> con el texto "Pronto podrás entrar desde la web" y el botón de Apple no se muestra.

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
encabezados COOP/COEP; `crossOriginIsolated === true`; la pantalla de entrada (Google atenuado con su
texto, sin Apple, tocarlo no hace nada); el ancho máximo de 480 px centrado en una ventana de
1440 px; que Tab llega al botón con indicador de foco visible; y que la sesión se guarda en
`localStorage` y se borra al cerrar sesión.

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
check de Cloudflare del commit en GitHub. La Historia 1.5 registra estas URL como redirecciones en
Supabase, Google y el Services ID de Apple.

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
   el foco llega a "Continuar con Google" con un borde azul visible.

## 6. Si algo falla

- **El build falla en Cloudflare**: abre el log del despliegue. Comprueba `NODE_VERSION` y que
  `npm run web:build` funcione en local con el mismo commit.
- **"La app todavía no está configurada…"** o la web no ve Supabase: faltan las variables
  `EXPO_PUBLIC_*` en el entorno (*Production* o *Preview*) del despliegue; agrégalas y vuelve a
  desplegar (**Deployments → Retry deployment**).
- **Una imagen o script de otro dominio no carga** y la consola menciona COEP/CORP: el recurso exige
  credenciales. Anótalo en la historia que lo usa; no quites los encabezados, SQLite en web los
  necesita.
