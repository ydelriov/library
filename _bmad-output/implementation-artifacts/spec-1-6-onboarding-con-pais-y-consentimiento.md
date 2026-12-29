---
title: 'Historia 1.6: Onboarding con país y consentimiento de datos'
type: feature
created: '2026-12-29'
status: done
baseline_revision: aca07d60137f8ee38d1245eab7c0947ec29b383b
review_loop_iteration: 0
followup_review_recommended: false
context:
- '{project-root}/_bmad-output/implementation-artifacts/epic-1-context.md'
warnings:
- oversized
deferred:
- summary: Re-aceptación cuando cambie la versión de la política (comparar con la última consents.policy_version).
  evidence: Hoy el onboarding se decide por la existencia del perfil; un cambio de versión no vuelve a pedir aceptación. Decidir en la revisión legal (Historia 10.5).
  location: src/data/auth/consent.ts
  severity: medium
- summary: 'Prueba de autorización más completa: hash del texto de la política, plataforma y versión de app en consents; decidir si la prueba sobrevive al borrado de cuenta.'
  evidence: consents guarda solo versión, país y fecha; la cascada la borra con el usuario.
  location: supabase/migrations/20261229000000_profiles_consents.sql
  severity: medium
- summary: Identidad del responsable del tratamiento (nombre, identificación, dirección) en la política.
  evidence: La Ley 1581 la exige; el fundador la dará en la revisión legal.
  location: src/i18n/locales/es-CO.json
  severity: medium
- summary: Selector de país con patrón de grupo de radio (una parada de Tab y flechas).
  evidence: Hoy cada uno de los 21 países es una parada de Tab en web; se puede usar, pero es lento. Resolver con bmad-ux.
  location: src/features/onboarding/OnboardingScreen.tsx
  severity: low
- summary: Prueba de extremo a extremo de accept-consent contra la base real.
  evidence: El handler se prueba con dobles y el SQL por separado; la unión solo se verifica al desplegar en dev con un usuario real.
  location: supabase/functions/accept-consent/index.ts
  severity: low
---

<intent-contract>

## Intent

**Problem:** Hoy un Lector con sesión entra directo al inicio sin haber aceptado el tratamiento de datos ni elegido país, lo que incumple la Ley 1581 (autorización previa demostrable) y deja sin definir las Librerías que verá.

**Approach:** Tras iniciar sesión, si el Lector no tiene perfil en Supabase entra a un onboarding que bloquea el resto de la app: elige país (Colombia preseleccionada), lee la política (borrador dentro de la app) y acepta; la app llama a la Edge Function `accept-consent`, que crea `consents` y `profiles` en una sola transacción. Perfil muestra la política, el correo de contacto y "Cerrar sesión".

## Boundaries & Constraints

**Always:** clientes nunca escriben `consents` ni `profiles` (solo la Edge Function con la clave secret, validando el JWT en código); RLS: `consents` sin acceso de clientes, `profiles` legible solo por su dueño; `profiles` lleva las columnas comunes de tablas del Lector (`id = auth.uid()`, `country`, `created_at`, `client_updated_at`, `field_clock`, `server_seq` por trigger, `deleted_at`); todo lo de Supabase en `src/data` con `Result<T, AppError>`; textos por i18n; funciona en iPhone, Android y web (incluida la subruta `/library`).

**Decisiones del fundador:** política de privacidad como borrador dentro de la app (pantalla y ruta web `/privacidad`, versión `2026-12-borrador`) hasta la revisión legal de la Historia 10.5; canal de contacto = correo configurable `EXPO_PUBLIC_PRIVACY_CONTACT_EMAIL`. El proyecto Supabase `dev` personal existe, pero la build no aplica migraciones ni despliega funciones: lo hace el coordinador tras la revisión.

**Never:** organización Supabase institucional; datos personales en la política más allá del correo configurado; SQLite (Historia 1.7); cambiar país desde Perfil (Épica 4); borrar cuenta (Historia 10.1).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Lector nuevo | Sesión sin fila en `profiles` | Ve el onboarding; no puede llegar a otra pantalla (las rutas protegidas lo devuelven) | — |
| Aceptar | País elegido + toca "Aceptar" con conexión | `accept-consent` crea `consents` (fecha, versión, país) y `profiles`; entra al inicio | — |
| Sin conexión | Toca "Aceptar" sin red | Aviso de que necesita conexión; sigue en el onboarding | `consent_network` (nuevo `AppErrorCode`) |
| Ya aceptó | Reabre la app u otro dispositivo con perfil existente | No ve el onboarding | — |
| Arranque sin red | Sesión guardada, sin red, ya aceptó antes en este dispositivo | Entra al inicio (estado recordado por `uid`) | Si nunca se comprobó en este dispositivo, muestra el onboarding |
| Aceptar dos veces | Reintento tras respuesta perdida | La función es idempotente: un solo perfil; puede haber otra fila de `consents` | — |
| Función sin JWT | POST sin token o inválido | 401, nada guardado | — |
| País o versión inválidos | Código no listado o versión distinta de la actual | 400, nada guardado | — |
| Política | Toca "Leer la política" (onboarding o Perfil) o abre `/privacidad` en web | Pantalla con el borrador y su versión; accesible con y sin sesión | — |
| Contacto | Perfil | Muestra el correo de `EXPO_PUBLIC_PRIVACY_CONTACT_EMAIL` como enlace `mailto:` | Si falta la variable, muestra "Correo de contacto por definir" |
| Cliente directo | `insert`/`update` sobre `profiles` o `consents` con la clave publishable | RLS lo impide | — |

</intent-contract>

## Code Map

- `app/_layout.tsx` -- `Stack.Protected` por sesión (`index` con sesión; `sign-in` sin sesión; `auth-callback` fuera de guards). Agregar el estado de onboarding: con sesión y sin perfil solo `onboarding`; `privacidad` fuera de guards.
- `app/index.tsx` -- inicio provisional con `SignOutButton`; pasa a enlazar a Perfil.
- `src/data/hooks/use-session.ts` -- patrón de hook de sesión a imitar para `use-onboarding.ts`.
- `src/data/supabase/client.ts` -- `getSupabase()`, `isSupabaseConfigured()`, `sessionStorage` (adaptador nativo/web) para recordar el estado por `uid`.
- `src/domain/result.ts` -- `AppErrorCode`, `APP_ERROR_CODES`; agregar `consent_network`, `consent_unknown`.
- `supabase/functions/apple-token-exchange/{index,handler,secret-key}.ts` -- patrón de Edge Function: handler con dependencias inyectadas y pruebas en Deno, verificación del JWT con `auth.getUser`, `readSecretKey`. Reutilizar `secret-key.ts` moviéndolo a `supabase/functions/_shared/`.
- `supabase/migrations/20261228000000_apple_tokens.sql` y `tests/sql/apple-tokens.test.ts` (PGlite + esquema `auth` mínimo), `supabase/tests/apple_tokens.test.sql` (pgTAP) -- patrón para la nueva migración y sus pruebas.
- `package.json` `test:functions` -- hoy `deno check` solo de `apple-token-exchange/index.ts`; agregar la nueva función.
- `tests/web/web-smoke.test.mjs` -- prueba en Chromium con Supabase simulado por `page.route`.

## Tasks & Acceptance

**Execution:**
- [x] `supabase/migrations/<timestamp>_profiles_consents.sql` -- secuencia y función trigger genérica `assign_server_seq`; `profiles` (columnas comunes, `country` con `check` de dos letras mayúsculas) y `consents` (`id`, `user_id` FK cascade, `policy_version`, `country`, `accepted_at`); RLS; `revoke` a `anon`/`authenticated` salvo `select` propio en `profiles`; función SQL `accept_consent(user_id, country, policy_version)` `security definer`, ejecutable solo por `service_role`, que inserta el consentimiento y el perfil (`on conflict do nothing`) en una transacción -- AD-5, AD-11
- [x] `tests/sql/profiles-consents.test.ts` (PGlite) y `supabase/tests/profiles_consents.test.sql` (pgTAP) -- RLS, idempotencia de `accept_consent`, cascada al borrar el usuario, `server_seq` asignado -- filas de cliente directo y aceptar dos veces
- [x] `src/domain/countries.ts` + `supabase/functions/_shared/countries.ts` (gemelos) y `src/domain/policy.ts` + `supabase/functions/_shared/policy.ts` (`CURRENT_POLICY_VERSION = '2026-12-borrador'`), con prueba que verifica que los gemelos coinciden -- validación en ambos lados
- [x] `supabase/functions/accept-consent/{index,handler,handler.test}.ts` -- valida JWT, país y versión; llama `accept_consent` por RPC con la clave secret; 204/400/401/405/500 -- filas "Función"
- [x] `src/data/auth/consent.ts` + prueba -- `fetchOnboardingStatus(uid)` (lee `profiles` propio; recuerda "aceptado" por `uid` en el almacenamiento de sesión) y `acceptConsent(country)` (invoca la función; sin red → `consent_network`) -- filas de app
- [x] `src/data/hooks/use-onboarding.ts` -- estado `loading`/`required`/`done` para el `uid` de la sesión -- guard
- [x] `src/features/onboarding/OnboardingScreen.tsx` -- selector de país accesible (Colombia primero y preseleccionada), enlace a la política, "Aceptar" con carga y errores traducidos -- UI
- [x] `src/features/profile/ProfileScreen.tsx` -- enlace a la política, correo de contacto (`mailto:`), `SignOutButton` -- Perfil
- [x] `src/features/legal/PrivacyPolicy.tsx` + `src/i18n/locales/es-CO.json` -- borrador en español: responsable y contacto (correo configurado), datos que se tratan, finalidades, derechos (conocer, actualizar, rectificar, suprimir, revocar), alojamiento fuera de Colombia (Supabase, Estados Unidos), versión y aviso de borrador -- Ley 1581
- [x] `app/onboarding.tsx`, `app/profile.tsx`, `app/privacidad.tsx`, `app/_layout.tsx`, `app/index.tsx` -- rutas y guards -- navegación
- [x] `.env.example`, `package.json` (`test:functions` con `deno check` de la nueva función), `docs/setup-google-supabase.md` (desplegar `accept-consent` con `--no-verify-jwt` y secreto `SB_SECRET_KEY`) -- configuración
- [x] `tests/web/web-smoke.test.mjs` -- con Supabase simulado: Lector sin perfil ve el onboarding y no llega a `/`; aceptar llama a `functions/v1/accept-consent` con país y versión y entra; sin red muestra el aviso; `/privacidad` abre sin sesión; Perfil muestra contacto -- matriz en navegador

**Acceptance Criteria:**
- Given `npm run lint`, `npm test`, `npm run typecheck`, `npm run test:functions`, `npm run test:web`, when se ejecutan, then pasan.
- Given `EXPO_OFFLINE=1 npx expo export --platform android` y `--platform ios`, when se ejecutan, then compilan.

## Spec Change Log

## Review Triage Log

### 2026-12-29 — Review pass
- verdicts: 33 findings — high 0, medium 9, low 13, false 3, maybe-false 0, descriptive 8
- findings:
  - `[medium]` `[patch]` Onboarding sin salida (BH, EC) — "Cerrar sesión" en el onboarding con prueba web.
  - `[medium]` `[patch]` La política promete re-aceptación que no existe (BH, EC) — texto corregido; re-aceptación por versión diferida a la 10.5.
  - `[medium]` `[patch]` Marcador de "aceptado" nunca se borra (BH) — se borra al cerrar sesión.
  - `[medium]` `[patch]` Falla de comprobación tratada como "requerido" sin reintento (BH, EC) — estado `unverified` con aviso, "Reintentar" y nueva comprobación al volver al primer plano.
  - `[medium]` `[patch]` Reintento con otro país deja consents y profiles distintos (BH, EC) — `accept_consent` registra el país efectivo del perfil.
  - `[medium]` `[defer]` Prueba de autorización delgada (BH) — diferido a la 10.5.
  - `[medium]` `[patch]` Texto de la política incompleto (BH) — plazos, PostHog y afirmación corregida; identidad del responsable diferida.
  - `[low]` `[reject]` Sin límite de llamadas a accept-consent (BH) — solo afecta filas del propio usuario autenticado.
  - `[low]` `[reject]` La base no valida la lista de países (BH) — solo la clave secret escribe; la función valida.
  - `[low]` `[defer]` Selector de país sin patrón de radio (BH) — diferido a UX.
  - `[low]` `[patch]` Doble consulta y "Volver" en privacidad (BH, EC) — estado compartido con `useOnboardingState`.
  - `[low]` `[patch]` Clasificación de errores frágil (BH, EC) — red solo sin respuesta o error lanzado de red, con pruebas.
  - `[medium]` `[patch]` Lógica de `useOnboarding` sin pruebas (BH, VG) — caso web de cambio de Lector y reintento.
  - `[low]` `[patch]` Mismo uid sale y entra con estado viejo (EC) — reinicio a `loading` al cambiar o anular el uid.
  - `[low]` `[patch]` Perfil con borrado lógico cuenta como aceptado (EC) — filtro `deleted_at is null`.
  - `[false]` `[reject]` Botón de aceptar trabado si `acceptConsent` rechaza (EC) — devuelve `Result` y no rechaza.
  - `[low]` `[patch]` `getSession()` lanzado por red da `consent_unknown` (EC) — ahora `consent_network`.
  - `[medium]` `[patch]` Nombres de argumentos del RPC sin verificar (VG) — helper compartido y prueba SQL con notación nombrada.
  - `[low]` `[defer]` Unión real función–SQL sin prueba (IA) — se verifica al desplegar en dev.
  - `[false]` `[reject]` Lectura por versión vs perfil (IA) — la spec decide por perfil; la versión queda diferida.
  - `[false]` `[reject]` "Cerrar sesión" movido de inicio a Perfil (IA) — la historia pide Perfil con "Cerrar sesión".
  - descriptivos de alineación (IA, 8): superficies de prueba por capa aceptadas por la decisión de verificar con dobles; sin acción.

## Design Notes

El estado "ya aceptó" se deriva de que exista la fila propia en `profiles`, porque `accept_consent` crea consentimiento y perfil en la misma transacción. Se recuerda por `uid` solo para poder entrar sin red; la Historia 1.7 lo reemplaza leyendo el perfil desde SQLite. `accept_consent` vive en SQL (`security definer`) para que la transacción sea real; la Edge Function solo valida y la invoca.

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: verdes, incluidas las pruebas PGlite nuevas
- `npm run typecheck` -- expected: 0 errores
- `npm run test:functions` -- expected: verdes con `deno check` de ambas funciones
- `npm run test:web` -- expected: verdes
- `EXPO_OFFLINE=1 npx expo export --platform android --output-dir <tmp>` y `--platform ios` -- expected: compilan

## Auto Run Result

- **Cambio:** onboarding obligatorio con país (Colombia preseleccionada) y aceptación de la política en borrador; Edge Function `accept-consent` que llama a `accept_consent` (SQL, una transacción); tablas `profiles` y `consents` con RLS; política en `/privacidad`; Perfil con política, correo de contacto y "Cerrar sesión"; componentes compartidos en `src/ui`.
- **Revisión:** 14 parches (8 medium, 6 low), 5 diferidos, resto rechazados con motivo.
- **Revisión de seguimiento:** no recomendada; los parches tienen pruebas (unitarias, PGlite, pgTAP, Deno y Chromium).
- **Verificación:** lint, typecheck, `npm test` (253), `test:functions` (54), `test:web` (26), pgTAP en Postgres 16, export Android e iOS: verdes.
- **Riesgo residual:** unión real función–SQL y textos legales, hasta desplegar en dev y la revisión de la 10.5.
