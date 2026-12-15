---
review: tech-currency
target: ARCHITECTURE-SPINE.md
date: 2026-12-15
verdict: 'Requiere cambios antes de construir (1 critical, 3 high)'
---

# Revisión de vigencia tecnológica — App de biblioteca y lectura

Fecha de verificación: 2026-12-15. Fuentes usadas: registro npm (`npm view`, `npm pack` y lectura de los archivos de cada paquete), Supabase MCP `search_docs` (documentación oficial de Supabase), y búsqueda web. expo.dev, docs.expo.dev, supabase.com y GitHub (API) no se consultaron de forma directa; lo que depende solo de ellos se marca **no verificado**.

## Veredicto

**Requiere cambios antes de construir.** Las versiones de la tabla Stack son correctas y coherentes con Expo SDK 58. Los problemas están en lo que la Stack no dice: el tipo de claves de Supabase (las claves legadas dejan de funcionar al terminar 2026), cómo se revoca de verdad el token de Apple, la rotación semestral del secreto de Apple para Android, y el polyfill de aleatoriedad que necesita UUID v7 en Hermes.

## 1. Tabla Stack contra npm

| Paquete | Spine | npm `latest` hoy | Pin esperado por SDK 58 (`expo/bundledNativeModules.json` o plantilla `expo-template-default@58.0.39`) | Estado |
| --- | --- | --- | --- | --- |
| expo | 58.1.x | 58.1.3 (`next` = 59.0.1, beta) | — | OK |
| react-native | 0.88.2 | **0.89.0** | 0.88.2 | OK para SDK 58; 0.89 es de SDK 59 |
| react | 19.3.0 | 19.3.1 | 19.3.0 | OK (usar el pin de Expo) |
| typescript | ~6.0 | **7.0.2** | ~6.0.3 | OK; no subir a 7 |
| expo-router | ~58.1 | 58.1.0 | ~58.1.0 | OK |
| expo-sqlite | 58.0.x | 58.0.19 | ~58.0.19 | OK |
| expo-camera | 58.0.x | 58.0.15 | ~58.0.15 | OK |
| expo-apple-authentication | 58.0.x | 58.0.3 | ~58.0.3 | OK |
| @react-native-google-signin/google-signin | 17.0.x | 17.0.0 (2026-10-29) | (no lo fija Expo; peer `expo >=52.0.40`) | OK, ver M-5 |
| @supabase/supabase-js | 2.x `[ASSUMPTION]` | **2.120.0** (2026-11-30); `next` = 3.0.0-next.29 | — | Fijar 2.120.0 (M-1) |
| expo-text-extractor | 2.0.x | 2.0.0 (2026-02-28) | (terceros) | Compatibilidad con SDK 58 no verificada (M-3) |
| expo-widgets | 58.0.x | 58.0.33 | ~58.0.33 | OK; estabilidad dudosa (M-7) |
| posthog-react-native | 5.2.x | 5.2.4 | — | OK, ver L-5 |

Paquetes que la spine necesita y no lista: `expo-crypto` 58.0.9 (`~58.0.9` en SDK 58) o `react-native-get-random-values` 2.1.0, y `uuid` 14.0.3 (ver H-3).

## 2. Hallazgos

### critical

**C-1 — La spine usa la "anon key" y la "service role", y Supabase las retira al terminar 2026.**
La guía oficial "Migrating to publishable and secret API keys" (consultada por `search_docs`) dice: "The legacy `anon` and `service_role` keys keep working until the end of 2026." Hoy es 2026-12-15. La convención de Configuración (`EXPO_PUBLIC_*` con "URL y anon key"), AD-5 ("service role") y AD-11 ("Edge Function `delete-account` con service role") llevan a los agentes a usar claves que dejan de funcionar en unas dos semanas. Un proyecto nuevo quizá ni siquiera las tenga.
**Arreglo:** el cliente usa la clave publicable (`sb_publishable_...`) en `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Las Edge Functions leen la clave secreta desde `SUPABASE_SECRET_KEYS` (JSON, clave `default`). Las nuevas claves no son JWT: se mandan solo en la cabecera `apikey`; las funciones usan `verify_jwt = false` y autorizan en código, de preferencia con `@supabase/server` 1.10.0 (`withSupabase({ auth: 'user' })` para `catalog-lookup` y `delete-account`). Cambiar en la spine "service role" por "clave secreta (`sb_secret_`)". Considerar también la migración a JWT signing keys (la misma guía la recomienda como paso siguiente).

### high

**H-1 — AD-11 promete "revoca el token de Apple" sin un mecanismo que funcione.**
Apple (TN3194 y la REST API `/auth/revoke`, por búsqueda web) exige revocar con un refresh o access token de Apple más un `client_secret` JWT firmado con la llave `.p8`. Supabase no expone los tokens de Apple: la búsqueda en la documentación de Supabase no encontró ninguna guía oficial de revocación al borrar la cuenta, y un reporte de usuarios (no confirmado) dice que `provider_token` y `provider_refresh_token` llegan nulos con Apple. `expo-apple-authentication` 58.0.3 sí entrega `credential.authorizationCode` (`string | null`, verificado en `AppleAuthentication.types.d.ts`). En Android (flujo OAuth web) el cliente no recibe ese código.
**Arreglo:** agregar a AD-11:
1. En iOS, al iniciar sesión, enviar `authorizationCode` a una Edge Function (`apple-token-exchange`) que lo cambie en `https://appleid.apple.com/auth/token` por un refresh token y lo guarde en una tabla sin acceso para clientes, o en Vault.
2. En Android, o si no hay token guardado, pedir que el usuario vuelva a iniciar sesión con Apple al borrar la cuenta, para obtener un código nuevo.
3. `delete-account` llama a `/auth/revoke`. Si falla, igual completa el borrado (Apple exige cumplir el borrado aunque no se tengan tokens).

Requiere los secretos `APPLE_TEAM_ID`, `APPLE_KEY_ID` y `APPLE_PRIVATE_KEY` (.p8) en las Edge Functions.

**H-2 — Apple por OAuth web en Android: el secreto vence cada 6 meses y la spine no lo dice.**
La guía "Sign in with Apple" de Supabase (search_docs) dice: "If you're using the OAuth flow (web, Flutter web, Kotlin non-iOS platforms), Apple requires you to generate a new secret key every 6 months… will cause authentication failures if missed." También pide poner el Services ID como **primer** valor de *Client IDs* cuando se combinan el flujo nativo (iOS) y el web (Android), y configurar deep linking para el callback. Sin esto, el login de Apple en Android falla en producción sin aviso.
**Arreglo:** en AD-11 o en Entornos: Services ID primero en *Client IDs* del proveedor Apple (en `dev` y `prod`); esquema de deep link de Expo Router en la lista de *Redirect URLs*; tarea operativa de rotación cada 6 meses (recordatorio, o automatizarla con el mismo `.p8` de H-1).

**H-3 — UUID v7 en Hermes necesita una fuente de aleatoriedad que la spine no incluye.**
`uuid` 14.0.3 (latest; solo ESM) implementa `v7()` con `crypto.getRandomValues` (`dist/rng.js`). En `react-native` 0.88.2 (`Libraries/`) y en los polyfills "winter" de `expo` 58.1.3 (`src/winter`) no aparece `getRandomValues`, así que sin polyfill falla en tiempo de ejecución con "getRandomValues() not supported". El README de uuid lo documenta para React Native/Expo. Hermes no expone `crypto` por sí solo (según lo revisado en esos paquetes; no hay prueba en dispositivo).
**Arreglo:** fijar `uuid@14.0.3` + `expo-crypto@~58.0.9` y generar ids solo en `src/data/ids.ts` con `v7({ rng: () => Crypto.getRandomBytes(16) })`. La alternativa es `react-native-get-random-values@2.1.0` (peer `react-native >=0.81`), importado como primera línea del punto de entrada. Agregar el paquete elegido a la tabla Stack y a AD-4.

### medium

**M-1 — `@supabase/supabase-js` sin versión fija.** Fijar `2.120.0` (latest, 2026-11-30; dependencias internas `@supabase/*` 2.120.0). La 3.0.0 sigue en `next` (3.0.0-next.29): no usarla.

**M-2 — Expo SDK 59 está en beta.** `expo@59.0.1` (tag `next`, publicado el 2026-12-12; 59.0.0 el 2026-12-09) trae `react-native` 0.89.0 y `expo-router`/`expo-sqlite`/`expo-widgets` ~59.0.1. Lo más probable es que SDK 59 salga estable en semanas, en plena construcción de H1. Decidir y escribir en la spine: arrancar en 58 y subir a 59 al cerrar H1, o esperar a la versión estable. No mezclar paquetes 58 y 59; instalar siempre con `npx expo install`.

**M-3 — `expo-text-extractor` 2.0.0: compatibilidad con SDK 58 no verificada.** Se publicó el 2026-02-28, se compiló contra `expo ^54.0.33` / `react-native 0.81.5` (devDependencies), tiene un solo mantenedor y declara peers `*`. Usa la API estándar de Expo Modules (Swift/Vision en iOS; `play-services-mlkit-text-recognition:19.0.1` en Android, con el modelo descargado por Play Services), así que probablemente compile, pero nadie lo ha probado en SDK 58. No pude ver issues ni commits (GitHub bloqueado). Ya figura en Deferred; agregar una prueba de compilación (spike) al inicio de H3 y un plan B (módulo propio de Expo con Vision + ML Kit).

**M-4 — expo-sqlite: sí sirve para el outbox, pero la transacción debe ser la exclusiva.** Verificado en `expo-sqlite@58.0.19`: API async completa (`execAsync`, `runAsync`, `getFirstAsync`, `prepareAsync`), `withTransactionAsync`, `withExclusiveTransactionAsync`, `SQLiteProvider` con `onInit` para migraciones, y `PRAGMA user_version` (el propio `Storage.js` del paquete lo usa para migrar). Pero la documentación del tipo avisa: `withTransactionAsync` "is not exclusive and can be interrupted by other async queries". En `withExclusiveTransactionAsync` las demás escrituras async fallan con `database is locked`.
**Arreglo:** AD-2 debe exigir `withExclusiveTransactionAsync` (todas las consultas sobre `txn`) para "fila + entrada de outbox", y un único punto de escritura serializado en `src/data` (cola o mutex) para no chocar con el motor de sync. Las migraciones locales (AD-12) van en `onInit`, cada una dentro de una transacción que también actualiza `user_version`.

**M-5 — Google Sign-In gratuito usa el SDK legado de Android.** El README de 17.0.0 dice: "It uses the legacy Google Sign-In SDK on Android" (`play-services-auth` 21.4.0). La versión moderna con Credential Manager es la de pago (Universal Sign In). Hoy funciona, pero depende de APIs que Google ya deprecó. Registrarlo como riesgo en la spine y aislar el login de Google en `src/data/auth/google.ts` para poder cambiar de librería.

**M-6 — No se dice dónde guarda supabase-js la sesión en el teléfono.** El cliente necesita un adaptador `storage` en React Native. AD-3 borra la base local al cerrar sesión y AD-11 borra el SQLite al eliminar la cuenta; si la sesión vive en ese mismo archivo, se pierde junto con él.
**Arreglo:** fijar el adaptador, por ejemplo `expo-sqlite/kv-store` en un archivo de base **separado**, o `expo-secure-store` (tiene límite de tamaño por valor; no verificado para SDK 58). Fijar también `autoRefreshToken`, `persistSession: true` y `detectSessionInUrl: false`.

**M-7 — expo-widgets: estabilidad y Android sin resolver.** El paquete 58.0.33 no se declara alpha ni beta, pero la búsqueda web encontró señales contradictorias: el anuncio de SDK 56 dice "stable", mientras la página `latest` de la documentación todavía decía "currently in alpha" (no verificado directamente; docs.expo.dev bloqueado). El README dice "Build **iOS** home screen widgets and Live Activities". El soporte de Android está detrás de `enableAndroid` (por defecto `false`, "Temporarily… opt-in" según el CHANGELOG), y la versión 58 tuvo 33 parches con varios crashes de Android en release. En Android no existen las Live Activities. La spine adopta Android, pero FR-21/FR-22 no dicen qué pasa en Android. Decidirlo en H3 (por ejemplo, solo widget, o una notificación continua) y anotarlo en Deferred. El plugin también acepta `groupIdentifier` (App Group), que encaja con lo diferido sobre datos compartidos.

### low

**L-1 — TypeScript.** `~6.0` coincide con la plantilla de SDK 58 (`typescript ~6.0.3`), pero npm `latest` ya es 7.0.2 (el compilador nativo). Escribir `~6.0.3` y prohibir el salto a 7 hasta que la plantilla de Expo lo adopte.

**L-2 — React / React Native.** npm `latest` es react 19.3.1 y react-native 0.89.0. La spine (19.3.0 / 0.88.2) es correcta para SDK 58. Aclarar que los pines vienen de `npx expo install` y no de `latest`, para que un agente no los "actualice".

**L-3 — `uuidv7()` en Postgres.** Postgres 17 no tiene `uuidv7()` nativa (llegó en Postgres 18). La documentación de Supabase consultada sigue en Postgres 17 (imagen `17.6.1.136`) y solo menciona `pg_uuidv7` como ejemplo de extensión en imagen propia para self-hosting, así que no está disponible en la plataforma gestionada (no verificado en un proyecto real). AD-4 no lo necesita porque los ids los crea el cliente. Falta decir qué id usan las filas que crea el servidor: `books` (insertados por `catalog-lookup`), `stores` y `consents` si se crea en el servidor. Recomendación: `gen_random_uuid()`, o una función SQL v7 propia si se quiere orden temporal.

**L-4 — Runtime de Edge Functions.** El changelog de Supabase (búsqueda web) dice que el entorno gestionado usa Deno 2.1 desde abril de 2025. No encontré cambios de 2026, así que la versión exacta de hoy no está verificada. Fijar `deno_version = 2` en `supabase/config.toml` e importar con `npm:` (`npm:@supabase/supabase-js@2.120.0`, `npm:@supabase/server@1.10.0`). CLI `supabase` en npm: 3.6.0.

**L-5 — PostHog.** `posthog-react-native` 5.2.4 tiene peers opcionales que en Expo hay que instalar a mano: `expo-file-system`, `expo-application`, `expo-device`, `expo-localization`. Instalarlos con `npx expo install`.

**L-6 — PRD desalineado.** El PRD sigue diciendo "NFR-1: iOS 17 o superior", "No Android en el MVP" y "FR-1: Sign in with Apple basta". La spine adopta Android y Google (decisión registrada en `.memlog.md`), pero `binds` apunta a NFR-1 sin aclarar el cambio. Actualizar el PRD, o anotar en la spine que esa decisión reemplaza NFR-1 y FR-1.

## 3. Respuestas puntuales

- **¿expo-text-extractor es compatible con SDK 58?** No verificado. Se compiló contra SDK 54, sus peers son `*` y usa la API estándar de Expo Modules: probablemente sí, pero hay que probarlo (M-3).
- **¿expo-widgets sigue en alpha?** El paquete no lo dice; las fuentes web se contradicen. Android es opt-in y se describe como temporal (M-7).
- **¿expo-sqlite sirve para el outbox?** Sí: transacciones (usar la exclusiva), API async y migraciones con `onInit` + `PRAGMA user_version` (M-4).
- **¿UUID v7 en RN?** `uuid@14.0.3` + `expo-crypto@~58.0.9` (con `rng`) o `react-native-get-random-values@2.1.0`. Sin polyfill falla (H-3).
- **¿Postgres 17 en Supabase tiene `uuidv7()`?** No; es de Postgres 18, y `pg_uuidv7` no viene incluida (L-3).
- **¿Hay guía oficial de Supabase para Apple en Android?** Sí, para el flujo OAuth (Services ID, deep linking, rotación cada 6 meses: H-2). **¿Y para revocar al borrar la cuenta?** No encontré guía de Supabase; solo la documentación de Apple (H-1).
- **¿Deno de Edge Functions?** Deno 2.x (2.1 compatible desde 2025); la versión exacta de hoy no está verificada (L-4).

## Conteo

critical 1 · high 3 · medium 7 · low 6
