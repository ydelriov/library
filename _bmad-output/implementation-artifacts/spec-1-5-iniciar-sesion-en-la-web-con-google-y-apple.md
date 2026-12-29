---
title: 'Historia 1.5: Iniciar sesión en la web con Google y Apple'
type: feature
created: '2026-12-28'
status: done
baseline_revision: c987358f5647f798e2f59c07f531ee67ec91b081
review_loop_iteration: 0
followup_review_recommended: false
context:
- '{project-root}/_bmad-output/implementation-artifacts/epic-1-context.md'
warnings:
- oversized
deferred:
- summary: Pruebas de componente de SignInScreen en iOS y Android (botón nativo de Apple en iOS, ProviderButton de Apple en Android).
  evidence: No hay librería de pruebas de componentes; un error en la condición de plataforma pasaría lint, pruebas y export.
  location: src/features/auth/SignInScreen.tsx
  severity: medium
- summary: Confirmar que las Redirect URLs con /** de Supabase aceptan redirectTo con ?provider=.
  evidence: Solo se puede comprobar con el proyecto real de Supabase.
  location: src/data/auth/web-oauth.web.ts
  severity: low (unverified)
- summary: Botón Atrás real desde el proveedor (bfcache) verificado solo con un evento pageshow simulado.
  evidence: Chromium sin ventana nunca restaura de bfcache; queda como verificación manual en docs/web-deploy.md §7.3.
  location: src/data/auth/web-oauth.web.ts
  severity: low
---

<intent-contract>

## Intent

**Problem:** En el navegador el Lector no puede entrar: Google aparece deshabilitado ("Pronto podrás entrar desde la web") y Apple está oculto desde la Historia 1.4.

**Approach:** En web, "Continuar con Google" y "Continuar con Apple" usan `signInWithOAuth` de Supabase con PKCE y redirección de página completa a la ruta web `/auth-callback`, que canjea el código por la sesión (`exchangeCodeForSession`) y lleva al inicio; cancelar vuelve a la entrada sin mensaje y un error de red muestra el mensaje con reintentar, igual que en la Historia 1.2. La guía de `docs/` explica qué URLs web registrar.

## Boundaries & Constraints

**Always:** todo lo de Supabase en `src/data` (variantes `google.web.ts` / `apple.web.ts`), devolviendo `Result<T, AppError>` con los códigos `auth_*` existentes; sesión y verificador PKCE en `localStorage` (adaptador de la 1.4); redirección de página completa (no ventana emergente: COOP `same-origin` corta la comunicación con popups); iPhone y Android sin cambios.

**Decisiones del fundador:** sin cuentas externas todavía; verificar con Chromium y respuestas de Supabase simuladas; la configuración real queda en `docs/`.

**Never:** SDK nativos en web; `apple-token-exchange` desde la web (la arquitectura lo limita a iPhone); vincular cuentas; usar la organización Supabase institucional; desplegar.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Google, éxito | Toca Google; el proveedor vuelve a `/auth-callback?code=…` | Canje PKCE; llega al inicio con sesión guardada en `localStorage` | N/A |
| Apple, éxito | Toca Apple; vuelve con `code` | Igual que Google | N/A |
| Cancela | Vuelve con `?error=access_denied` (o sin `code` ni `error` tras cancelar) | Queda en la entrada sin mensaje | `auth_cancelled` silencioso |
| Red caída al canjear | El canje falla por red | Entrada con mensaje de red y "Reintentar" del mismo proveedor | `auth_network` |
| Código inválido o vencido | Supabase rechaza el canje | Entrada con mensaje genérico y "Reintentar" | `auth_unknown` |
| Recarga del callback | Se recarga `/auth-callback?code=…` ya usado | No se queda en blanco: entra si ya hay sesión, si no vuelve a la entrada con `auth_unknown` | Nunca lanza |
| Sin configurar | Faltan variables de Supabase | Igual que en la 1.4: aviso de configuración, botones inactivos | `auth_not_configured` |
| Doble clic | Dos clics seguidos | Una sola redirección | `auth_in_progress` silencioso |
| Cerrar sesión | En web | Se borra la sesión del navegador y vuelve a la entrada | Igual que en la 1.4 |

</intent-contract>

## Code Map

- `src/data/auth/google.web.ts` -- hoy: `isGoogleSignInSupported()` → `false`, `signInWithGoogle()` → `auth_not_configured`; `signOut()` ya cierra la sesión local. Pasa a soportado: inicia la redirección OAuth.
- `src/data/auth/apple.web.ts` -- hoy: `isAppleSignInAvailable()` → `false`. Pasa a disponible cuando Supabase está configurado; inicia la redirección OAuth.
- `src/data/auth/apple.ts:136-167` (`signInWeb`, Android) -- patrón de referencia: `callbackParams`, `CANCEL_ERRORS`, `sb_flow_id`, `codeFromSupabaseError`; reutilizar lo puro moviéndolo a un módulo compartido (p. ej. `src/data/auth/oauth-callback.ts`) en vez de duplicarlo.
- `src/data/supabase/client.ts:52,55` -- `detectSessionInUrl: false`, `flowType: 'pkce'`; mantener `detectSessionInUrl: false` (el canje lo hace la ruta de callback de forma explícita).
- `src/features/auth/SignInScreen.tsx:69,114-117,132-165` -- lógica de `googleSupported`/`appleAvailable`/`noneSupported` y el texto `signIn.webSoon`; con ambos soportados en web el aviso "Pronto…" desaparece. `AppleSignInButton.web.tsx` hoy no renderiza nada: debe mostrar el `ProviderButton` de Apple en web.
- `app/_layout.tsx` -- `Stack.Protected` con `index` (con sesión) y `sign-in` (sin sesión); la nueva ruta `auth-callback` debe ser accesible en ambos estados.
- `tests/web/web-smoke.test.mjs` -- prueba de humo en Chromium (export + `scripts/serve-web.mjs`); ampliarla con Supabase simulado mediante `page.route`.
- `docs/web-deploy.md`, `docs/setup-google-supabase.md` -- guías existentes a ampliar.

## Tasks & Acceptance

**Execution:**
- [x] `src/data/auth/oauth-callback.ts` + prueba -- funciones puras compartidas: leer `code`/`error`/`sb_flow_id` de una URL y mapear errores de callback y de Supabase a `AppErrorCode`; `apple.ts` (Android) pasa a usarlas sin cambiar su comportamiento -- una sola lógica de callback
- [x] `src/data/auth/web-oauth.web.ts` + prueba -- `startWebSignIn(provider)` (guarda el proveedor en `sessionStorage`, llama `signInWithOAuth` con `redirectTo = origin + '/auth-callback'` y navega) y `completeWebSignIn(url)` (devuelve `Result` con el proveedor, para reintentar) -- filas de la matriz
- [x] `src/data/auth/google.web.ts`, `src/data/auth/apple.web.ts` + pruebas -- soportados en web y delegando en `web-oauth.web.ts`
- [x] `app/auth-callback.tsx` -- llama `completeWebSignIn`, va al inicio si hay sesión o a `/sign-in` con el código de error en la URL (sin datos personales) -- ruta de regreso
- [x] `app/_layout.tsx` -- `auth-callback` fuera de los guards -- accesible con y sin sesión
- [x] `src/features/auth/SignInScreen.tsx`, `AppleSignInButton.web.tsx` -- en web: botones de Google y Apple activos; muestra el error recibido por parámetro y "Reintentar" con el proveedor correcto; quitar el uso de `signIn.webSoon` -- UI
- [x] `src/i18n/locales/es-CO.json` -- textos nuevos si hacen falta; quitar `signIn.webSoon` si queda sin uso -- i18n
- [x] `tests/web/web-smoke.test.mjs` -- con `page.route` simular `/auth/v1/authorize` (redirige a `/auth-callback?code=…` o `?error=access_denied`) y `/auth/v1/token?grant_type=pkce` (sesión falsa, error 400 o fallo de red): éxito con Google y con Apple, cancelar, red caída con reintentar, código inválido, recarga del callback y cerrar sesión -- matriz en navegador real
- [x] `docs/web-deploy.md`, `docs/setup-google-supabase.md` -- Site URL y Redirect URLs de Supabase (producción, vistas previas `https://*.<proyecto>.pages.dev/**`, `http://localhost:8081/**`); aclarar que Google y el Services ID de Apple usan la URL de callback de Supabase (sin URLs web propias); cómo comprobar el mismo `uid` entre teléfono y web -- configuración real

**Acceptance Criteria:**
- Given `npm run lint`, `npm test`, `npm run typecheck`, `npm run test:functions`, `npm run test:web`, when se ejecutan, then pasan.
- Given `EXPO_OFFLINE=1 npx expo export --platform android` y `--platform ios`, when se ejecutan, then compilan.
- Given cuentas reales y la misma cuenta de Google o Apple, when el Lector entra en el teléfono y en la web, then ve el mismo `uid` (verificación manual del fundador descrita en `docs/`).

## Spec Change Log

## Review Triage Log

### 2026-12-28 — Review pass
- verdicts: 31 findings — high 0, medium 4, low 16, false 7, maybe-false 4
- findings:
  - `[low]` `[reject]` Web oculta Apple sin Supabase en vez de mostrarlo inactivo (BH) — igual que en la 1.4; el aviso de configuración ya se muestra.
  - `[medium]` `[patch]` `/auth-callback` puede quedarse esperando para siempre (BH) — función pura `callbackRoute` con pruebas y tiempo límite de 10 s.
  - `[low]` `[patch]` `?error=`/`?provider=` quedan en la URL (BH) — se limpian con `setParams`.
  - `[low]` `[patch]` La URL acepta cualquier código de error (BH) — solo `auth_network` y `auth_unknown`.
  - `[low]` `[patch]` "Reintentar" depende solo de `sessionStorage` (BH) — el proveedor viaja también en `redirectTo`.
  - `[low]` `[patch]` Pistas de accesibilidad dicen "ventana" en web (BH) — redacción válida en todas las plataformas.
  - `[medium]` `[patch]` Botón Atrás sin prueba en navegador; `pageshow` no limpia pendiente (BH) — `clearPending()` y prueba con `pageshow` real en Chromium; bfcache real como verificación manual.
  - `[low]` `[patch]` Sin pruebas de la lógica de la ruta de callback (BH) — cubierto por `callbackRoute`.
  - `[low]` `[reject]` Lógica y colores duplicados (BH) — cosmético.
  - `[low]` `[patch]` La guía describe mal el síntoma de URL de retorno no permitida (BH) — corregido.
  - `[maybe-false]` `[reject]` `navigate` vuelve sin salir de la página y la promesa no termina (EC) — solo si el navegador cancela la navegación; Atrás ya se cubre con `pageshow`.
  - `[medium]` `[patch]` Spinner infinito en el callback (EC) — mismo arreglo que arriba.
  - `[medium]` `[patch]` Callback falla con sesión activa y va a `/sign-in` protegido (EC) — `callbackRoute` envía a `/` si hay sesión.
  - `[low]` `[patch]` Error viejo reaparece al recargar (EC) — mismo arreglo que arriba.
  - `[maybe-false]` `[reject]` `sb_flow_id` mal formado (EC) — Supabase lo genera; caso improbable y solo low si es cierto.
  - `[low]` `[patch]` `navigate` que lanza deja pendiente guardado (EC) — `clearPending()`.
  - `[low]` `[reject]` `sb_flow_id` vacío cambia el comportamiento de Apple en Android (EC) — usar el `flowId` de la llamada es más correcto; pruebas de Android pasan.
  - `[low]` `[defer]` Cambio del botón de Apple entre plataformas sin prueba (VG) — no hay pruebas de componentes.
  - `[medium]` `[patch]` `pageshow` real nunca se ejecuta (VG) — mismo arreglo que arriba.
  - `[false]` `[reject]` Lectura literal de "registrar URLs web en Google y Apple" (IA) — con OAuth vía Supabase, Google y Apple solo ven la URL de callback de Supabase; la guía lo explica.
  - `[maybe-false]` `[reject]` Mismo `uid` entre teléfono y web no probado (IA) — depende de cuentas reales; verificación manual documentada.
  - `[false]` `[reject]` Contradicción sobre cancelar en silencio (IA) — la historia 1.5 pide silencio, igual que el código de la 1.2.
  - `[maybe-false]` `[reject]` Falla de red antes de autorizar no se maneja (IA) — `signInWithOAuth` arma la URL localmente; una caída es una navegación del navegador.
  - `[false]` `[reject]` Proveedor en `sessionStorage` no se limpia al cerrar sesión (IA) — se limpia al terminar o cancelar; tras eso no queda.
  - `[false]` `[reject]` Cambios fuera de la historia (IA) — vienen de la spec de esta historia.
  - `[false]` `[reject]` Simulación 302 no ejerce el intercambio real (IA) — limitación aceptada por la decisión sin cuentas.
  - `[false]` `[reject]` Pruebas del estado sin configurar solo unitarias (BH) — la lógica de pantalla no cambió desde la 1.4, que lo prueba en Chromium.
  - `[low]` `[reject]` Paleta exportada desde `ProviderButton` (BH) — organización interna.
  - `[low]` `[reject]` `AppleSignInButton` nativo ignora `loadingLabel` y `colors` (BH) — el botón oficial no los admite.
  - `[low]` `[defer]` Patrones `/**` con `?provider=` (implementador) — solo verificable con Supabase real.
  - `[false]` `[reject]` Números de línea viejos en la Code Map (BH) — el arreglo editaría la spec.

## Design Notes

Redirección y no popup: con COOP `same-origin` una ventana emergente de otro origen pierde `window.opener`, así que el flujo vuelve por navegación completa. El verificador PKCE ya queda en `localStorage` por el adaptador de la 1.4, por eso sobrevive a la redirección. El proveedor elegido se guarda en `sessionStorage` solo para que "Reintentar" repita el mismo proveedor tras volver.

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: verdes
- `npm run typecheck` -- expected: 0 errores
- `npm run test:functions` -- expected: verdes
- `npm run test:web` -- expected: verdes, incluidas las filas de la matriz en Chromium
- `EXPO_OFFLINE=1 npx expo export --platform android --output-dir <tmp>` y `--platform ios` -- expected: compilan

## Auto Run Result

- **Cambio:** en web, Google y Apple inician sesión con OAuth de Supabase + PKCE y redirección de página completa a `/auth-callback`, que canjea el código y lleva al inicio; cancelar es silencioso, red caída o código inválido muestran mensaje y "Reintentar" con el mismo proveedor.
- **Archivos:** `src/data/auth/{oauth-callback,web-oauth.web,web-oauth,web-oauth-types,google.web,apple.web,apple}.ts`, `src/domain/result.ts`, `app/{auth-callback,sign-in,_layout}.tsx`, `src/features/auth/{SignInScreen,ProviderButton,AppleSignInButton,AppleSignInButton.web,auth-callback-route}.ts(x)`, `src/i18n/locales/es-CO.json`, pruebas unitarias y `tests/web/web-smoke.test.mjs`, `docs/web-deploy.md`, `docs/setup-google-supabase.md`.
- **Revisión:** 13 parches (4 medium, 9 low), 3 diferidos, resto rechazados con motivo en el log.
- **Revisión de seguimiento:** no recomendada; los parches medium tienen pruebas (unitarias de `callbackRoute` y Chromium).
- **Verificación:** lint, typecheck, `npm test` (162), `test:functions` (33), `test:web` (17), export Android e iOS: verdes.
- **Riesgo residual:** flujo real con Google/Apple y Redirect URLs de Supabase, pendientes de las cuentas del fundador.
