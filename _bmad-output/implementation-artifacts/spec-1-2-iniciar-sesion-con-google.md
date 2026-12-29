---
title: 'Historia 1.2: Iniciar sesión con Google'
type: 'feature'
created: '2026-12-17'
status: 'done'
baseline_commit: 'e3a84b5c65e7a0a07c8e289247f343e14d5cf91d'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-1-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** El Lector no puede entrar a la app; no hay cliente de Supabase, sesión ni pantalla de entrada.

**Approach:** Agregar el cliente de Supabase (URL + clave publishable desde `EXPO_PUBLIC_*`) con la sesión guardada en `expo-secure-store`, una pantalla de entrada con "Continuar con Google" (SDK nativo → `signInWithIdToken`), rutas protegidas que dejan entrar solo con sesión, y "Cerrar sesión". Se verifica con simulaciones; el fundador pondrá las claves reales después.

## Boundaries & Constraints

**Always:** las features no importan `@supabase/*` ni el SDK de Google; todo pasa por `src/data`, que devuelve `Result<T, AppError>` con `code` estable traducido por i18n; la sesión nunca va a SQLite ni a AsyncStorage; textos accesibles y en español; sin claves reales en el repo.

**Decisiones del fundador:** construir el código ahora y verificarlo con simulaciones (opción A); el proyecto Supabase `dev` (cuenta personal, no la institucional conectada) y los IDs de cliente OAuth de Google los crea el fundador después. Tras iniciar sesión, mientras no exista el onboarding (Historia 1.4), el Lector llega a una pantalla de inicio provisional con "Cerrar sesión".

**Never:** usar la organización Supabase institucional conectada; claves `anon`/`service_role`/secret en la app; Apple (Historia 1.3); onboarding, consentimiento o perfiles (1.4); SQLite (1.5); avisos de cambios pendientes al cerrar sesión (Épica 2).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Entrada exitosa | Toca "Continuar con Google", elige cuenta | `signInWithIdToken({provider:'google'})`; navega al inicio | N/A |
| Cancela | Cierra la hoja de Google | Sigue en la entrada, sin mensaje de error | `auth_cancelled` no se muestra como error |
| Sin red | Falla de red en Google o Supabase | Mensaje en español + botón reintentar | `auth_network` |
| Ya en progreso | Doble toque | Botón deshabilitado mientras carga; una sola llamada | `auth_in_progress` ignorado |
| Sin Play Services | Android sin servicios de Google | Mensaje claro | `auth_play_services` |
| Sin configurar | Faltan variables `EXPO_PUBLIC_*` | La entrada muestra que falta configuración; no se llama a Google | `auth_not_configured` |
| Sesión guardada | App reabierta con sesión válida | Entra directo al inicio | Si el refresh falla sin red, mantiene la sesión guardada |
| Cerrar sesión | Toca "Cerrar sesión" | `signOut` en Supabase y Google; se borra de secure-store; vuelve a la entrada | Si falla la red, igual borra la sesión local |
| Sesión grande | Sesión de más de 2 KB | Se guarda partida en trozos y se lee completa | Trozos viejos se limpian al escribir o borrar |

</frozen-after-approval>

## Code Map

- `app/_layout.tsx` -- hoy inicializa i18n y un Stack sin encabezado; aquí va el guard de sesión.
- `app/index.tsx` -- bienvenida de la 1.1 con `getGreetingPeriod`; se convierte en la pantalla de inicio provisional (con sesión).
- `src/i18n/locales/es-CO.json` -- agregar textos de entrada, errores `errors.<code>` e inicio.
- `src/domain/` -- sin `Result`/`AppError` todavía; crearlos aquí (1.5 los reutiliza).
- `eslint.config.js` -- límites por capa; `tests/eslint-boundaries.test.ts` debe seguir pasando.
- `app.json` -- se reemplaza por `app.config.ts` que lo extiende para inyectar `iosUrlScheme` del plugin de Google desde el ID de cliente iOS.
- `.env.example` -- agregar las variables de Google.
- `@react-native-google-signin/google-signin@17.0.0` trae `GoogleSignin`, `isSuccessResponse`, `isCancelledResponse`, `isErrorWithCode`, `statusCodes`, plugin `app.plugin.js` (`iosUrlScheme`) y simulaciones en `jest/`.

## Tasks & Acceptance

**Execution:**
- [x] dependencias -- `npx expo install @supabase/supabase-js expo-secure-store @react-native-google-signin/google-signin` (supabase-js 2.120.x, google-signin 17.0.0) -- stack de la arquitectura
- [x] `src/domain/result.ts` + prueba -- tipo `Result<T, AppError>`, `ok`/`err`, códigos `AppErrorCode` de auth -- convención de errores
- [x] `src/data/supabase/secure-storage.ts` + prueba -- adaptador de almacenamiento de Supabase sobre `expo-secure-store` que parte valores > 2000 bytes en trozos y limpia los sobrantes -- límite de secure-store en Android
- [x] `src/data/supabase/client.ts` -- `createClient` con URL y clave publishable, `persistSession`, `autoRefreshToken` ligado a `AppState`, `detectSessionInUrl: false`; `isSupabaseConfigured()` -- AD-13
- [x] `src/data/auth/google.ts` + prueba con las simulaciones del paquete -- `signInWithGoogle()` y `signOut()` que mapean cada caso de la matriz a `Result` -- AD-11
- [x] `src/data/hooks/use-session.ts` -- estado de sesión (`loading`/`signedIn`/`signedOut`) suscrito a `onAuthStateChange` -- guard de rutas
- [x] `src/features/auth/SignInScreen.tsx` -- botón "Continuar con Google" accesible, estado de carga, mensaje de error traducido con reintento -- UI de entrada
- [x] `app/_layout.tsx`, `app/sign-in.tsx`, `app/index.tsx` -- `Stack.Protected` según la sesión; inicio provisional con saludo y "Cerrar sesión" -- navegación
- [x] `app.config.ts`, `.env.example` -- plugin de Google con `iosUrlScheme` derivado de `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`; variables `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` y `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` -- configuración nativa
- [x] `docs/setup-google-supabase.md` -- pasos para el fundador: proyecto Supabase personal `dev`, IDs OAuth de Google (web, iOS, Android con SHA-1), activar el proveedor Google en Supabase, llenar `.env.local` -- conectar las claves reales

**Acceptance Criteria:**
- Given el código, when se busca, then ningún archivo fuera de `src/data` importa `@supabase/*` o el SDK de Google, y no hay claves `anon`, `service_role` ni secret.
- Given `npm run lint`, `npm test`, `npm run typecheck`, when se ejecutan, then pasan, incluida la prueba de límites.
- Given las claves reales en `.env.local` y un development build, when el Lector entra con Google, cierra la app y la reabre, then entra directo con el mismo `uid` (verificación manual del fundador).

## Implementation Notes

## Spec Change Log

## Review Triage Log

| # | Hallazgo | Veredicto | Ruta | Evidencia |
|---|---|---|---|---|
| 1 | Cerrar sesión sin red no borra la sesión pero responde ok (BH) | false | — | En la versión instalada de auth-js, `_signOut` con `scope: 'local'` borra la sesión antes de llamar al servidor, y también cuando el refresh falla sin red. |
| 2 | Tras reabrir la app no se cierra la sesión de Google (BH, EC, VG) | medium | patch | `googleConfigured` solo se activaba al iniciar sesión en el mismo proceso. Corregido, con prueba de arranque en frío. |
| 3 | URL de Supabase mal escrita hace que `createClient` lance y la app se caiga; `signInWithGoogle` rompe su contrato (EC) | medium | patch | Corregido: URL inválida cuenta como no configurada. |
| 4 | Pantalla de entrada o botón de cerrar sesión quedan trabados si la función lanza (EC) | false | — | Tras #3, `signInWithGoogle` y `signOut` capturan todo y nunca rechazan. |
| 5 | `SignOutButton` ignora el `Result` de error (BH, EC) | low | rechazado | Solo ocurre si `signOut` de Supabase lanza, lo que no se observa en uso normal; mostrarlo agrega estado de error. |
| 6 | Escritura de trozos interrumpida mezcla trozos viejos y nuevos (BH, EC) | low | rechazado | Requiere matar la app en medio de una escritura de refresh; el efecto es pedir iniciar sesión de nuevo. El arreglo agrega generaciones o checksums. |
| 7 | Escrituras concurrentes en el adaptador; borrado interrumpido deja trozos huérfanos (EC) | low | rechazado | supabase-js serializa sus escrituras con su propio lock; huérfanos sin efecto visible. |
| 8 | Si falla Supabase tras Google, el reintento reusa la cuenta sin selector (EC) | low | rechazado | Reusar la misma cuenta es el comportamiento esperado al reintentar. |
| 9 | Respaldo de entrada sin red (`readStoredUserId`, `useSession`) sin pruebas (BH, VG) | medium | patch | Agregado `session.test.ts`; la prueba del hook queda con las pruebas de componentes diferidas. |
| 10 | El filtro de claves `sb_publishable_` no tiene prueba (VG) | medium | patch | Agregado `client.test.ts`. |
| 11 | `SignInScreen` y el guard de rutas sin pruebas de componente (BH, VG) | low | defer | No hay `@testing-library/react-native` en el repo; anotado en `deferred-work.md`. |
| 12 | `toIosUrlScheme` y el plugin de Google solo se verifican a mano; build iOS sin variable no avisa (BH, VG) | low | defer | Anotado en `deferred-work.md`. |
| 13 | Ninguna regla impide importar Supabase o Google fuera de `src/data` (VG) | medium | patch | Es un criterio de aceptación. Agregada regla de lint y casos de prueba. |
| 14 | Pruebas de Google dependen del orden (BH, VG) | low | patch | Arreglo directo junto con #2: módulos aislados por prueba. |
| 15 | La causa de `auth_unknown` no se registra (BH) | low | defer | Útil para diagnosticar la configuración real; anotado. |
| 16 | La sesión del Keychain sobrevive a reinstalar en iOS (BH) | low | defer | Anotado para decidir. |
| 17 | La guía no explica el efecto de "Skip nonce checks" (BH) | low | defer | Anotado para revisar antes de producción. |
| 18 | Estado distinto entre spec y sprint-status (BH) | false | — | El paso de presentación sincroniza `review`. |

## Design Notes

El SDK nativo de Google devuelve un `idToken` que Supabase valida contra el ID de cliente web; por eso `GoogleSignin.configure({ webClientId, iosClientId })` usa el web client y Supabase lo tiene registrado en el proveedor Google. Los códigos de error son datos (`AppErrorCode`), no textos: la pantalla los traduce con `t('errors.<code>')`.

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: verdes, incluidas las pruebas de `result`, `secure-storage` y `google`
- `npm run typecheck` -- expected: 0 errores
- `npx expo config --type prebuild` -- expected: el plugin de Google aparece con `iosUrlScheme` cuando la variable iOS existe
- `npx expo export --platform android --output-dir <tmp>` -- expected: el bundle compila

**Manual checks (if no CLI):**
- En el Mac, con las claves reales: entrar con Google en iOS y Android, reabrir la app sin volver a iniciar sesión, cerrar sesión.
