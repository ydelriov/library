---
title: 'Historia 1.3: Iniciar sesión con Apple'
type: 'feature'
created: '2026-12-22'
status: 'draft'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-1-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** App Store exige "Sign in with Apple" junto a Google; hoy solo existe Google, y para borrar cuentas (FR-2) se necesitará el refresh token de Apple guardado.

**Approach:** "Continuar con Apple" en la pantalla de entrada: nativo en iPhone (`identityToken` + nonce → `signInWithIdToken`) y OAuth web con PKCE en Android (regreso por deep link). En iPhone, el `authorizationCode` va a una nueva Edge Function `apple-token-exchange` que lo canjea con Apple y guarda el refresh token en una tabla `apple_tokens` sin acceso de clientes. Se verifica con simulaciones y pruebas locales; el fundador pondrá las cuentas reales después.

## Boundaries & Constraints

**Always:** todo lo de Supabase sigue en `src/data` con `Result<T, AppError>`; reusar el cliente, la sesión y "Cerrar sesión" de la 1.2; Edge Function valida el JWT en código y usa la clave secret solo desde secretos de la función; `apple_tokens` sin ninguna política de cliente; la clave `.p8` nunca en el repo.

**Decisiones del fundador:** misma opción A que la 1.2: construir ahora y verificar con simulaciones; Apple Developer y el proyecto Supabase personal se configuran después.

**Never:** organización Supabase institucional; claves reales; vincular cuentas Apple y Google; borrar cuenta o revocar tokens (Historia 10.1); onboarding (1.4).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| iPhone, éxito | Autoriza con Face ID | Sesión Supabase; luego se envía `authorizationCode` a `apple-token-exchange` | Si el canje falla, la sesión sigue y se registra el fallo (sin PII) |
| iPhone, cancela | Cierra la hoja de Apple | Sigue en la entrada, sin mensaje | `auth_cancelled` silencioso |
| Android, éxito | Completa Apple en el navegador | Vuelve por `library://auth-callback`, `exchangeCodeForSession` | N/A |
| Android, cancela | Cierra el navegador | Sigue en la entrada, sin mensaje | `auth_cancelled` |
| Sin red | Falla de red | Mensaje + reintentar | `auth_network` |
| Sin configurar | Falta Supabase | Botón deshabilitado con el mensaje de 1.2 | `auth_not_configured` |
| Función sin JWT válido | POST sin `Authorization` o con token inválido | 401, nada guardado | — |
| Función, código ausente | JWT válido, sin `authorizationCode` | 400, nada guardado | — |
| Función, Apple rechaza | Apple responde error | 502, nada guardado | — |
| Función, éxito | JWT válido + código válido | Upsert de `apple_tokens` (`user_id` del JWT, `refresh_token`); 204 | — |

</frozen-after-approval>

## Code Map

- `src/data/supabase/client.ts` -- cliente de 1.2; agregar `flowType: 'pkce'` para el regreso de Android.
- `src/data/auth/google.ts` -- patrón a imitar: `inFlight`, mapeo de errores a `AppErrorCode`, `isAuthRetryableFetchError`.
- `src/features/auth/SignInScreen.tsx` -- `SILENT_CODES`/`RETRYABLE_CODES`, mensaje sin configuración; agregar el botón de Apple.
- `src/domain/result.ts` -- `AppErrorCode`; reusar los códigos `auth_*`.
- `app.json` / `app.config.ts` -- agregar `ios.usesAppleSignIn` y el plugin `expo-apple-authentication`; `scheme: library` ya existe.
- `eslint.config.js` -- `@supabase/*` prohibido fuera de `src/data`; `supabase/functions/**` no está en las capas (Deno).
- `docs/setup-google-supabase.md` -- guía a extender con Apple.
- Red del contenedor: las imágenes de Supabase local (Docker) no descargan; las pruebas SQL corren con PGlite.

## Tasks & Acceptance

**Execution:**
- [ ] dependencias -- `npx expo install expo-apple-authentication expo-crypto expo-web-browser` (apple 58.0.3); dev: `@electric-sql/pglite`, `deno` -- stack
- [ ] `supabase/migrations/<timestamp>_apple_tokens.sql` -- `apple_tokens(user_id uuid pk fk auth.users on delete cascade, refresh_token text not null, created_at, updated_at)`, RLS activa sin políticas, `revoke all` a `anon` y `authenticated` -- AD-5
- [ ] `supabase/tests/apple_tokens.test.sql` (pgTAP, para `supabase test db`) y `tests/sql/apple-tokens.test.ts` (Jest + PGlite con un esquema `auth` mínimo y roles `anon`/`authenticated`) -- clientes no leen ni escriben; borrar el usuario borra su fila
- [ ] `supabase/functions/apple-token-exchange/index.ts` + `handler.ts` + `handler.test.ts` -- handler con dependencias inyectadas (verificar JWT, canje con Apple, upsert) que cumple las filas "Función" de la matriz; `index.ts` conecta Deno, `@supabase/supabase-js` con clave secret y el client secret ES256 firmado con Web Crypto desde los secretos `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, `APPLE_BUNDLE_ID` -- AD-11, AD-13
- [ ] `src/data/auth/apple.ts` + prueba -- `isAppleSignInAvailable()`, `signInWithApple()` (iOS nativo con nonce SHA-256; Android `signInWithOAuth` + `openAuthSessionAsync` + `exchangeCodeForSession`) y llamada no bloqueante a `apple-token-exchange` -- filas de app de la matriz
- [ ] `src/data/supabase/client.ts` -- `flowType: 'pkce'` -- regreso de Android
- [ ] `src/features/auth/SignInScreen.tsx`, `src/i18n/locales/es-CO.json` -- botón oficial `AppleAuthenticationButton` en iOS y botón propio accesible en Android; textos -- UI
- [ ] `app.json`/`app.config.ts` -- `usesAppleSignIn` y plugin -- configuración nativa
- [ ] `package.json` -- scripts `test:functions` (`deno test supabase/functions`) -- verificación
- [ ] `docs/setup-google-supabase.md` -- sección Apple: App ID con Sign in with Apple, Services ID y redirección para Android, clave `.p8`, proveedor Apple en Supabase (Services ID primero en Client IDs), `library://auth-callback` en Redirect URLs, `supabase secrets set`, rotación semestral del secret OAuth -- conectar las cuentas reales

**Acceptance Criteria:**
- Given `npm run lint`, `npm test`, `npm run typecheck`, `npm run test:functions`, when se ejecutan, then pasan.
- Given el código, when se busca, then la clave `.p8`, la clave secret de Supabase y tokens reales no aparecen en el repo.
- Given cuentas reales configuradas y un development build, when el Lector entra con Apple en iPhone y Android, then obtiene sesión, y en iPhone queda una fila en `apple_tokens` (verificación manual del fundador).

## Implementation Notes

## Spec Change Log

## Review Triage Log

## Design Notes

El nonce: se genera uno aleatorio, Apple recibe su SHA-256 y Supabase el original, para que un `identityToken` robado no se reuse. El canje del `authorizationCode` es no bloqueante porque el código caduca en 5 minutos y solo sirve para revocar al borrar la cuenta; si falla, el borrado (Historia 10.1) sigue sin revocar, como fija la arquitectura.

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: verdes, incluidas `apple` y `apple-tokens` (PGlite)
- `npm run typecheck` -- expected: 0 errores
- `npm run test:functions` -- expected: pruebas del handler verdes
- `npx expo config --type prebuild` -- expected: `usesAppleSignIn: true` y el plugin de Apple

**Manual checks (if no CLI):**
- En el Mac con cuentas reales: entrar con Apple en iPhone y Android; `supabase test db` pasa contra el proyecto local.
