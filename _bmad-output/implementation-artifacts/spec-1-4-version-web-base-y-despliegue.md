---
title: 'Historia 1.4: Versión web base y despliegue'
type: feature
created: '2026-12-28'
status: done
baseline_revision: fffaf74761c153dbc9dd432730db39ccc89b5c48
review_loop_iteration: 0
followup_review_recommended: false
context:
- '{project-root}/_bmad-output/implementation-artifacts/epic-1-context.md'
warnings:
- oversized
deferred:
- summary: Safari (WebKit, todo navegador de iPad/iPhone) podría no soportar COEP credentialless; sin crossOriginIsolated, expo-sqlite web no funcionaría.
  evidence: Hallazgo del revisor; no verificado aquí (sin acceso a Safari). Se resuelve probando crossOriginIsolated en Safari/iPad o consultando la compatibilidad de COEP credentialless antes de la Historia 1.7.
  location: public/_headers
  severity: high (unverified)
- summary: Agregar Content-Security-Policy al sitio web.
  evidence: La sesión vive en localStorage; una CSP reduce el impacto de un XSS. Requiere listar los orígenes de Supabase, PostHog y portadas.
  location: public/_headers
  severity: medium
- summary: Pruebas de componente de SignInScreen en iOS/Android (Google habilitado, aviso de configuración, botón de Apple).
  evidence: No hay librería de pruebas de componentes; la lógica de bloqueo por plataforma solo se prueba en web con Chromium.
  location: src/features/auth/SignInScreen.tsx
  severity: medium
- summary: Fidelidad completa del servidor local con Cloudflare (fusión de reglas, redirección de .html, sintaxis "!") y pruebas unitarias del parser.
  evidence: Hoy _headers tiene una sola regla /*; las diferencias solo aparecen si se agregan reglas.
  location: scripts/serve-web.mjs
  severity: low
- summary: Verificar que Metro empaqueta .wasm y los encabezados del servidor de desarrollo cuando exista expo-sqlite (Historia 1.7).
  evidence: Ningún .wasm existe aún; la configuración no se ejercita.
  location: metro.config.js
  severity: low
---

<intent-contract>

## Intent

**Problem:** La app solo corre en iPhone y Android; el Lector no puede abrirla en el navegador, y hoy la web carga módulos nativos (secure-store, SDK de Google y Apple) y se exporta en modo servidor.

**Approach:** Exportar la web como sitio estático listo para Cloudflare Pages con los encabezados de aislamiento (COOP `same-origin`, COEP `credentialless`) que exigirá SQLite en web; sesión de Supabase en `localStorage` mediante un adaptador `.web.ts`; variantes web que no cargan SDK nativos (Google deshabilitado con mensaje hasta la Historia 1.5, Apple oculto); entrada e inicio centrados con ancho máximo y usables con teclado; guía de despliegue y vista previa en `docs/`.

## Boundaries & Constraints

**Always:** diferencias por plataforma solo en archivos `*.web.ts(x)` / `*.native.ts(x)` dentro de `src/data` o del componente visual afectado, sin `Platform.OS` repartido; las features no importan `@supabase/*` ni SDK nativos; textos por i18n; iPhone y Android siguen funcionando igual (todas las pruebas existentes pasan).

**Decisiones del fundador:** sin cuentas externas todavía (Cloudflare incluido): construir y verificar en local (export, servidor local con encabezados, Chromium headless); el despliegue real lo hace el fundador siguiendo `docs/`.

**Never:** desplegar ni crear recursos en Cloudflare u otros servicios; usar la organización Supabase institucional; inicio de sesión en web (Historia 1.5); SQLite (Historia 1.7); EAS Hosting.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Export estático | `npm run web:build` | Carpeta `dist/` con HTML por ruta (`index.html`, `sign-in.html`) y `_headers` copiado | El comando falla si el export falla |
| Encabezados | Página servida por `npm run web:serve` | Respuestas con COOP `same-origin` y COEP `credentialless`; en el navegador `crossOriginIsolated === true` | — |
| Sesión en web | Supabase guarda/lee/borra sesión | Usa `localStorage`; `expo-secure-store` no está en el bundle web | Si `localStorage` no está disponible (modo privado estricto), lee `null` y no lanza |
| Google en web | Entrada en el navegador | Botón visible, deshabilitado, con texto "Pronto podrás entrar desde la web" | Al tocarlo no se llama a ningún SDK |
| Apple en web | Entrada en el navegador | Botón de Apple oculto (hasta la Historia 1.5) | — |
| Pantalla ancha | Ventana de 1440 px | Contenido centrado con ancho máximo de 480 px | — |
| Teclado | Tab desde el inicio de la página | El foco llega a los controles con indicador visible | — |
| Nativo intacto | iPhone/Android | Mismo comportamiento que en las historias 1.2 y 1.3 | — |

</intent-contract>

## Code Map

- `app.json` -- `web.output: "server"` → `"static"`; `web.favicon` se mantiene.
- `src/data/supabase/client.ts:5,12` -- importa `createSecureStorage` de `./secure-storage` (usa `expo-secure-store`); `sessionStorage` exportado lo usa también `src/data/auth/session.ts:1`. Agregar `secure-storage.web.ts` con la misma interfaz `SupportedStorage` sobre `localStorage`.
- `src/data/auth/google.ts` -- importa `@react-native-google-signin/google-signin`; crear `google.web.ts` con las mismas exportaciones (`isGoogleSignInConfigured`, `isGoogleSignInSupported`, `signInWithGoogle`, `signOut`) sin SDK: no soportado en web; `signOut` solo cierra Supabase local.
- `src/data/auth/apple.ts` -- importa `expo-apple-authentication`; crear `apple.web.ts` con `isAppleSignInAvailable()` → `false` y `signInWithApple()` → `auth_not_configured`.
- `src/features/auth/SignInScreen.tsx:1` -- importa `expo-apple-authentication` para `AppleAuthenticationButton`; mover ese botón a `AppleSignInButton.tsx` (nativo) y `AppleSignInButton.web.tsx` (no renderiza nada). Agregar el estado "no soportado en web" para Google con su texto i18n.
- `app/index.tsx`, `src/features/auth/SignInScreen.tsx` -- envolver el contenido en un contenedor centrado `maxWidth: 480`.
- `src/data/supabase/crypto-polyfill.ts` -- en web `crypto` ya existe; no debe tocar nada.
- `public/` -- no existe; Expo copia `public/` a `dist/` en el export estático.
- Export web actual (comprobado): `npx expo export -p web` funciona en modo servidor.
- Chromium y Playwright están preinstalados en el contenedor (`require('playwright')`).

## Tasks & Acceptance

**Execution:**
- [x] `app.json` -- `web.output: "static"` -- sitio estático para Cloudflare Pages
- [x] `metro.config.js` -- configuración por defecto de Expo + `wasm` en `assetExts` + encabezados COOP/COEP en el servidor de desarrollo -- requisito de expo-sqlite en web
- [x] `public/_headers` -- `/*` con `Cross-Origin-Opener-Policy: same-origin` y `Cross-Origin-Embedder-Policy: credentialless` -- encabezados en Cloudflare Pages
- [x] `src/data/supabase/secure-storage.web.ts` + prueba -- `createSecureStorage()` sobre `localStorage`, sin lanzar si no existe -- sesión en web
- [x] `src/data/auth/google.web.ts`, `src/data/auth/apple.web.ts` + pruebas -- variantes sin SDK nativo con las mismas exportaciones -- no cargar SDK en web
- [x] `src/data/auth/google.ts` -- exportar `isGoogleSignInSupported()` → `true` -- misma interfaz en ambas plataformas
- [x] `src/features/auth/AppleSignInButton.tsx`, `AppleSignInButton.web.tsx`, `SignInScreen.tsx` -- botón oficial de Apple aislado; Google deshabilitado con mensaje cuando no es soportado; contenedor centrado -- AC de entrada web
- [x] `app/index.tsx` -- contenedor centrado `maxWidth: 480` -- pantallas anchas
- [x] `src/i18n/locales/es-CO.json` -- texto "Pronto podrás entrar desde la web" -- i18n
- [x] `scripts/serve-web.mjs` -- servidor estático en Node sobre `dist/` que aplica las reglas de `public/_headers` -- verificación local idéntica a producción
- [x] `tests/web/web-smoke.test.ts` (o script equivalente que corra con `npm run test:web`) -- exporta, sirve y abre con Playwright Chromium: `crossOriginIsolated === true`, la entrada se ve, Google deshabilitado con su texto, Tab llega a un control, el bundle no contiene `expo-secure-store`, `RNGoogleSignin` ni `ExpoAppleAuthentication` -- filas de la matriz
- [x] `package.json` -- scripts `web:build` (`expo export -p web`), `web:serve`, `test:web` -- verificación y despliegue
- [x] `docs/web-deploy.md` -- Cloudflare Pages conectado al repo de GitHub: comando de build, carpeta `dist`, versión de Node, variables `EXPO_PUBLIC_*`, `_headers`, URL de vista previa por rama (`<rama>.<proyecto>.pages.dev`), cómo comprobar `crossOriginIsolated`, y cómo ver la vista previa local -- vista previa documentada

**Acceptance Criteria:**
- Given `npm run lint`, `npm test`, `npm run typecheck`, `npm run test:functions`, `npm run test:web`, when se ejecutan, then pasan.
- Given `npx expo export --platform android`, when se ejecuta, then compila igual que antes.

## Spec Change Log

## Review Triage Log

### 2026-12-28 — Review pass
- verdicts: 26 findings — high 0, medium 5, low 12, false 7, maybe-false 2
- findings:
  - `[low]` `[patch]` serve-web corta valores con `#` (BH) — solo comentarios de línea completa.
  - `[maybe-false]` `[defer]` Safari sin COEP credentialless rompe crossOriginIsolated (BH) — high si es cierto; se resuelve probando en Safari/iPad antes de la 1.7.
  - `[medium]` `[patch]` Web sin variables no muestra error y la guía describe un mensaje que no aparece (BH) — la web muestra `auth_not_configured` sin Supabase.
  - `[low]` `[patch]` Lector de pantalla oye "Pronto podrás…" tres veces (BH) — se quitó el hint duplicado.
  - `[low]` `[patch]` No se verifica que iOS compile (BH) — `expo export --platform ios` ejecutado: compila.
  - `[low]` `[patch]` Metro reemplaza `enhanceMiddleware` existente (BH) — ahora lo envuelve.
  - `[medium]` `[patch]` Sin encabezados básicos de seguridad con el token en localStorage (BH) — nosniff, Referrer-Policy y X-Frame-Options; CSP diferida.
  - `[low]` `[defer]` Servidor local sin pruebas unitarias del parser (BH) — diferido con la fidelidad completa.
  - `[low]` `[reject]` `SignedInReader` duplicado en google.web.ts (BH) — tipo de una línea; deriva improbable.
  - `[false]` `[reject]` Spec nombra `.ts` y prohíbe `Platform.OS` (BH) — el arreglo editaría la spec; el `Platform.OS` de iOS es previo y acotado al botón.
  - `[low]` `[patch]` Versión de Node sin fijar (BH) — `.nvmrc` con 22.
  - `[low]` `[reject]` `setItem` con cuota llena deja sesión vieja (EC) — una sesión cabe de sobra; caso extremo.
  - `[low]` `[patch]` Error del stream tumba el servidor local (EC) — manejado.
  - `[low]` `[patch]` Puerto ocupado o inválido da traza cruda (EC) — mensaje claro y salida 1.
  - `[false]` `[patch]` `#` en valores (EC) — mismo que la fila 1.
  - `[low]` `[defer]` Sintaxis `!` de Cloudflare no soportada localmente (EC) — no se usa hoy.
  - `[low]` `[patch]` `enhanceMiddleware` (EC) — mismo arreglo que arriba.
  - `[medium]` `[patch]` Web sin variables no muestra error (EC) — mismo arreglo que arriba.
  - `[low]` `[patch]` Local sirve `/_headers`; `.html` no redirige como Cloudflare (EC) — `/_headers` da 404; redirección `.html` diferida.
  - `[false]` `[reject]` Guía dice que Node 22 es la versión local (EC) — corregido con `.nvmrc`.
  - `[false]` `[reject]` Vista previa por http en la red local no es segura (EC) — la guía usa localhost; producción es https.
  - `[medium]` `[patch]` Lógica nativa de `SignInScreen` y `isGoogleSignInSupported` sin prueba (VG) — se agregó la aserción nativa; prueba de componente diferida.
  - `[false]` `[reject]` `#` en `_headers` (VG) — duplicado del primero, ya corregido.
  - `[false]` `[reject]` Caminos del parser no ejercitados (VG) — duplicado del diferido de fidelidad.
  - `[maybe-false]` `[defer]` `.wasm` sin ejercitar (IA) — se verifica en la 1.7 con expo-sqlite.
  - `[medium]` `[reject]` Encabezados del servidor de desarrollo y URL de vista previa sin prueba (IA) — la URL real depende de la cuenta de Cloudflare del fundador (decisión vigente); el servidor local reproduce los encabezados de producción y Chromium los verifica.

## Design Notes

COEP `credentialless` (no `require-corp`) deja cargar portadas de Google Books y Open Library sin encabezados CORP, porque esas peticiones van sin cookies. El servidor local lee `public/_headers` en vez de duplicar los encabezados, para que lo verificado en local sea lo mismo que sirve Cloudflare.

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: verdes
- `npm run typecheck` -- expected: 0 errores
- `npm run test:functions` -- expected: verdes
- `npm run test:web` -- expected: export estático, encabezados y `crossOriginIsolated` verificados en Chromium
- `EXPO_OFFLINE=1 npx expo export --platform android --output-dir <tmp>` -- expected: compila

## Auto Run Result

- **Cambio:** la web se exporta como sitio estático para Cloudflare Pages con COOP/COEP y encabezados de seguridad; sesión en `localStorage`; variantes web sin SDK nativos (Google deshabilitado con aviso, Apple oculto); entrada e inicio centrados y usables con teclado; servidor local que replica `_headers`; guía `docs/web-deploy.md`.
- **Archivos:** `app.json`, `metro.config.js`, `public/_headers`, `.nvmrc`, `src/data/supabase/secure-storage.web.ts`, `src/data/auth/google.web.ts`, `src/data/auth/apple.web.ts`, `src/data/auth/google.ts`, `src/features/auth/{SignInScreen,AppleSignInButton,AppleSignInButton.web,SignOutButton}.tsx`, `app/index.tsx`, `src/i18n/locales/es-CO.json`, `scripts/serve-web.mjs`, `tests/web/web-smoke.test.mjs`, pruebas unitarias web, `package.json`, `docs/web-deploy.md`.
- **Revisión:** 12 parches (4 medium, 8 low), 5 diferidos (Safari COEP sin verificar, CSP, pruebas de componente, fidelidad del servidor local, `.wasm`), resto rechazados con motivo en el log.
- **Revisión de seguimiento:** no recomendada; los parches medium quedaron cubiertos por pruebas (web smoke en Chromium y aserción nativa).
- **Verificación:** lint, typecheck, `npm test` (127), `test:functions` (33), `test:web` (8), export Android e iOS: todos verdes.
- **Riesgo residual:** compatibilidad de Safari/WebKit con COEP `credentialless`, decisiva para SQLite en web (Historia 1.7).
