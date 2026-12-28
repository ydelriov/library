---
title: 'Historia 1.3: Iniciar sesión con Apple'
type: 'feature'
created: '2026-12-22'
status: 'done'
baseline_commit: 'b8972ac4c90b5ec435cde0f8688e2b1774b50343'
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
- [x] dependencias -- `npx expo install expo-apple-authentication expo-crypto expo-web-browser` (apple 58.0.3); dev: `@electric-sql/pglite`, `deno` -- stack
- [x] `supabase/migrations/<timestamp>_apple_tokens.sql` -- `apple_tokens(user_id uuid pk fk auth.users on delete cascade, refresh_token text not null, created_at, updated_at)`, RLS activa sin políticas, `revoke all` a `anon` y `authenticated` -- AD-5
- [x] `supabase/tests/apple_tokens.test.sql` (pgTAP, para `supabase test db`) y `tests/sql/apple-tokens.test.ts` (Jest + PGlite con un esquema `auth` mínimo y roles `anon`/`authenticated`) -- clientes no leen ni escriben; borrar el usuario borra su fila
- [x] `supabase/functions/apple-token-exchange/index.ts` + `handler.ts` + `handler.test.ts` -- handler con dependencias inyectadas (verificar JWT, canje con Apple, upsert) que cumple las filas "Función" de la matriz; `index.ts` conecta Deno, `@supabase/supabase-js` con clave secret y el client secret ES256 firmado con Web Crypto desde los secretos `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, `APPLE_BUNDLE_ID` -- AD-11, AD-13
- [x] `src/data/auth/apple.ts` + prueba -- `isAppleSignInAvailable()`, `signInWithApple()` (iOS nativo con nonce SHA-256; Android `signInWithOAuth` + `openAuthSessionAsync` + `exchangeCodeForSession`) y llamada no bloqueante a `apple-token-exchange` -- filas de app de la matriz
- [x] `src/data/supabase/client.ts` -- `flowType: 'pkce'` -- regreso de Android
- [x] `src/features/auth/SignInScreen.tsx`, `src/i18n/locales/es-CO.json` -- botón oficial `AppleAuthenticationButton` en iOS y botón propio accesible en Android; textos -- UI
- [x] `app.json`/`app.config.ts` -- `usesAppleSignIn` y plugin -- configuración nativa
- [x] `package.json` -- scripts `test:functions` (`deno test supabase/functions`) -- verificación
- [x] `docs/setup-google-supabase.md` -- sección Apple: App ID con Sign in with Apple, Services ID y redirección para Android, clave `.p8`, proveedor Apple en Supabase (Services ID primero en Client IDs), `library://auth-callback` en Redirect URLs, `supabase secrets set`, rotación semestral del secret OAuth -- conectar las cuentas reales

**Acceptance Criteria:**
- Given `npm run lint`, `npm test`, `npm run typecheck`, `npm run test:functions`, when se ejecutan, then pasan.
- Given el código, when se busca, then la clave `.p8`, la clave secret de Supabase y tokens reales no aparecen en el repo.
- Given cuentas reales configuradas y un development build, when el Lector entra con Apple en iPhone y Android, then obtiene sesión, y en iPhone queda una fila en `apple_tokens` (verificación manual del fundador).

## Implementation Notes

- `npx expo install` no llega a `api.expo.dev` desde el contenedor: se usó `EXPO_OFFLINE=1` (versiones de SDK 58 del bundle local; `expo-apple-authentication ~58.0.3`, `expo-crypto ~58.0.9`; `expo-web-browser` ya estaba).
- PGlite carga módulos de Node con `import()` dinámico: `npm test` ahora corre Jest con `node --experimental-vm-modules`. La prueba borra temporalmente el `window` global que define el setup de React Native para que PGlite tome la ruta de Node.
- `supabase/functions` quedó fuera de `tsconfig.json` y de Jest (son Deno; los revisa `npm run test:functions`); ESLint ignora solo los especificadores `npm:`/`jsr:`/`node:` ahí. `deno check index.ts` pasa.
- La función lee la clave secret de `SUPABASE_SECRET_KEYS` (si Supabase la expone) o del secreto `SB_SECRET_KEY`; rechaza todo lo que no empiece por `sb_secret_`. Se despliega con `--no-verify-jwt` porque valida el JWT en código (`auth.getUser`).
- Supabase PKCE en React Native cae a `Math.random` y método `plain` sin `crypto.getRandomValues`/`crypto.subtle.digest`: `src/data/supabase/crypto-polyfill.ts` los completa con expo-crypto (sin reemplazar implementaciones existentes).
- `app/+native-intent.tsx` evita que Expo Router intente abrir `library://auth-callback` como pantalla en Android.
- El `flowId` de PKCE (`sb_flow_id`) se pasa a `exchangeCodeForSession`.
- Solo se pide el alcance EMAIL a Apple (el nombre no se usa).

## Spec Change Log

## Review Triage Log

| # | Hallazgo | Veredicto | Ruta | Evidencia |
|---|---|---|---|---|
| 1 | No hay Apple en web (BH) | false | — | La web no estaba en el alcance de la 1.3; la propuesta aprobada del 2026-12-28 la cubre en la nueva Historia 1.5. |
| 2 | La Edge Function no maneja CORS/OPTIONS (BH, EC) | false | — | Según la arquitectura actualizada, `apple-token-exchange` solo la llama la app de iPhone; la web no la usa. |
| 3 | En Android no se guarda el refresh token de Apple (BH) | medium | defer | El flujo OAuth web no entrega `authorizationCode`; la 10.1 no podrá revocar a esos Lectores. Decisión para la Historia 10.1. |
| 4 | El aviso "falta configuración" aparece si solo falta Google (BH, EC, VG) | medium | patch | Verificado en el estado inicial de `SignInScreen`. Corregido: solo si ningún proveedor ofrecido está configurado. |
| 5 | "Reintentar" va al proveedor equivocado (BH) | false | — | Reintentar solo aparece tras un intento fallido de red o desconocido, que fija `lastProvider`; `auth_not_configured` no muestra reintentar. |
| 6 | `index.ts` de la función no se revisa con tipos (BH, VG) | medium | patch | Verificado por el revisor con un error de tipo que pasaba. Corregido con `deno check` en `test:functions`. |
| 7 | Lectura de la clave secret sin pruebas; `default` no string ignora otras claves (VG, EC) | medium | patch | Movida a `secret-key.ts` con 6 pruebas. |
| 8 | Falta de secreto tumba la función al arrancar sin log estructurado (BH, EC) | low | defer | Supabase registra el error de arranque; el arreglo cambia la carga de configuración. |
| 9 | Refresh token de Apple guardado en texto plano (BH) | medium | defer | Decisión de seguridad (Vault/pgsodium) para antes de producción. |
| 10 | Sin pruebas de componente de `SignInScreen` (BH, VG) | low | defer | Igual que en 1.2: no hay librería de pruebas de componentes. |
| 11 | Estado distinto entre spec y sprint-status (BH) | false | — | El paso de presentación sincroniza `review`. |
| 12 | pgTAP y PGlite revisan privilegios distintos (BH) | low | patch | Arreglo directo; pgTAP alineado (19 aserciones). |
| 13 | Guía sin correo de retransmisión privada ni notificaciones servidor a servidor de Apple (BH) | low | defer | Necesario antes de producción y para la 10.1. |
| 14 | Botón de Apple en Android sin estilo de Apple (BH) | low | defer | La revisión de App Store solo aplica a iOS, que ya usa el botón oficial. |
| 15 | La pantalla queda trabada si la función de entrada lanza (EC) | false | — | `signInWithApple` y `signInWithGoogle` devuelven `Result` y no rechazan. |
| 16 | El polyfill de crypto puede lanzar con `subtle` de solo lectura (EC) | low | rechazado | Solo asigna lo que falta; en contexto seguro web `subtle` existe y no se toca. |
| 17 | `openAuthSessionAsync` "locked" se trata como cancelar (EC) | low | rechazado | Caso raro y el efecto es silencioso; el Lector vuelve a tocar. |
| 18 | Claves del callback no se decodifican igual que los valores (EC) | low | rechazado | Las claves de Supabase (`code`, `error`, `sb_flow_id`) no llevan `+` ni codificación. |
| 19 | La llamada a Apple no tiene límite de tiempo (EC) | low | patch | Arreglo directo: `AbortSignal.timeout(10_000)`, con prueba. |
| 20 | `getUser` de Supabase sin límite de tiempo (EC) | low | rechazado | Supabase Auth responde en la misma región; el arreglo agrega carreras de promesas. |
| 21 | Clave `.p8` mal formada se registra como error de red (EC) | low | patch | Arreglo directo útil para la configuración real: motivo `config`, con pruebas. |
| 22 | Cuerpo JSON grande se lee entero antes de validar (EC) | low | rechazado | Solo usuarios autenticados llegan ahí; sin efecto práctico. |
| 23 | Nada fija `flowType: 'pkce'` ni la instalación del polyfill (VG) | medium | patch | Verificado: quitarlos dejaba todo verde. Dos pruebas nuevas en `client.test.ts`. |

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
