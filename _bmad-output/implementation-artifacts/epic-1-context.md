# Epic 1 Context: Entrar a la app y crear mi cuenta

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

El Lector usa la app en iPhone, Android o el navegador web, entra con Apple o Google, elige su país y acepta el tratamiento de datos (Ley 1581); la sesión persiste entre aperturas. Esta épica también deja la base técnica sobre la que se construye todo lo demás: proyecto Expo con la estructura por capas, i18n, lint de límites, pruebas, base SQLite por Lector y el patrón `Result<T, AppError>`. Al cerrarla, el fundador tiene la app corriendo en sus dos teléfonos con una cuenta real en el proyecto Supabase `dev`. No existe documento de UX todavía.

## Stories

- Story 1.1: Crear el proyecto base de la app
- Story 1.2: Iniciar sesión con Google
- Story 1.3: Iniciar sesión con Apple
- Story 1.4: Versión web base y despliegue
- Story 1.5: Iniciar sesión en la web con Google y Apple
- Story 1.6: Onboarding con país y consentimiento de datos
- Story 1.7: Base local por Lector

## Requirements & Constraints

- Inicio de sesión solo con Apple o Google, en ambas plataformas (sin correo en el MVP). El primer inicio crea la cuenta; los siguientes recuperan el mismo usuario (`uid`). La sesión persiste al cerrar y reabrir la app.
- Sign in with Apple es obligatorio junto a Google para App Store.
- Sin consentimiento registrado (fecha y versión de la política) no hay cuenta: el Lector no pasa del onboarding. El registro requiere conexión; sin ella se avisa y no se da por aceptado. Quien ya aceptó no vuelve a ver el onboarding (tampoco en otro teléfono).
- En el onboarding se elige país (Colombia preseleccionada). Cambiarlo desde Perfil queda para la Épica 4.
- Perfil muestra enlace a la política de privacidad, un canal de contacto para consultas y reclamos, y "Cerrar sesión". La política debe informar que los datos se alojan fuera de Colombia.
- El cierre de sesión con cambios pendientes de sincronizar (sincronizar primero o pedir confirmación) se completa en la Épica 2, cuando exista el outbox; aquí cerrar sesión solo borra la sesión y vuelve a la entrada.
- Errores (cancelación, sin conexión) se muestran en español con código estable, sin textos sin traducir, y permiten reintentar.
- Accesibilidad: toda cadena respeta el tamaño de letra del sistema, todo control tiene etiqueta accesible, contraste WCAG AA. Español (`es-CO`) como idioma principal, textos preparados para traducción.
- Un solo código para iPhone y Android; versiones mínimas las de Expo SDK 58. Infraestructura en planes gratuitos (USD 0/mes).

## Technical Decisions

- **Proyecto:** `npx create-expo-app` en la raíz del repo; Expo SDK 58.1.x, Expo Router, TypeScript ~6.0.3; dependencias siempre con `npx expo install`. Solo development build (Expo Go no soportado). `eas.json` con perfiles `development`, `preview`, `production`.
- **Stack relevante:** React Native 0.88.2, React 19.3.0, expo-sqlite ~58.0, expo-secure-store ~58.0, expo-apple-authentication ~58.0.3, expo-crypto ~58.0.9, uuid 14.0.3, @react-native-google-signin/google-signin 17.0.0, @supabase/supabase-js 2.120.0, @supabase/server 1.10.0 (Edge Functions), posthog-react-native 5.2.x.
- **Estructura y capas:** `app/` (rutas) → `src/features/*` → `src/data/{db,repositories,hooks,sync,supabase,analytics}` → `src/domain`; además `src/ui`, `src/i18n`, `supabase/{migrations,functions,tests}`. Features previstas aquí: `auth`, `onboarding`, `profile`. Regla de lint: una feature no importa de otra; `src/domain` no importa React, Expo ni Supabase. Lo que combina features se compone en `app/`.
- **Lectura local:** la UI lee solo de SQLite mediante hooks de `src/data` (refrescados por un bus de cambios por tabla). Auth y consentimiento son de los pocos caminos que tocan la red, siempre vía `src/data`.
- **Autenticación:** Supabase Auth. Google con SDK nativo en ambas plataformas. Apple nativo en iOS (`identityToken`) y OAuth web en Android con regreso por deep link. En iOS el `authorizationCode` se envía a la Edge Function `apple-token-exchange`, que guarda el refresh token en `apple_tokens`. La sesión de Supabase vive en `expo-secure-store`, nunca en SQLite.
- **Consentimiento:** Edge Function `accept-consent` recibe país y versión de la política y crea en una transacción `consents` (fecha, versión) y `profiles` (`id = auth.uid()`, `country`), ambas con FK a `auth.users`.
- **Seguridad (RLS):** `apple_tokens` y `consents` sin ningún acceso de cliente (solo Edge Functions); `profiles` legible solo por su dueño; los clientes no escriben directamente. Las Edge Functions validan el JWT en código (sin JWT válido → 401, nada guardado). Pruebas SQL de RLS en `supabase/tests/`.
- **Claves:** la app usa solo URL del proyecto, clave publishable (`sb_publishable_…`) y clave pública de PostHog vía `EXPO_PUBLIC_*`. Clave secret de Supabase y `.p8` de Apple solo como secretos de Edge Functions (`supabase secrets set`). Nunca claves `anon`/`service_role`. `.env.local` en `.gitignore`; `.env.example` lista solo `EXPO_PUBLIC_*` sin valores.
- **Base local:** un archivo SQLite por usuario, nombrado por `uid`; cambiar de cuenta nunca abre el archivo de otro Lector. Migraciones numeradas en `src/data/db/migrations/` con `PRAGMA user_version`; Postgres cambia solo con `supabase/migrations/` (aditivas). Un cambio a una tabla sincronizada toca ambos en el mismo commit. SQL directo con `expo-sqlite`, sin ORM; repositorios tipados en `src/data/repositories`.
- **Ids:** `profiles.id = auth.uid()`; generación de ids centralizada en `src/domain/ids.ts` (gemelo en `supabase/functions/_shared/ids.ts`).
- **Convenciones:** `snake_case` en BD, `PascalCase`/`camelCase` en TS, conversión solo en `src/data` (con pruebas unitarias). Componentes `PascalCase.tsx`, resto `kebab-case.ts`. Vocabulario en código en inglés (`Reader`, etc.). Fechas ISO 8601 UTC en SQLite/TS, `timestamptz` en Postgres. `src/data` devuelve `Result<T, AppError>` y no lanza a las features; `AppError.code` estable traducido por i18n. Toda cadena visible pasa por i18n. Pruebas unitarias obligatorias en `src/domain`.
- **Analítica:** eventos solo declarados en `src/data/analytics/events.ts`, sin PII (solo ids y códigos; nunca correos).
- **Operación:** proyectos Supabase `dev` y `prod` separados, plan gratuito, en la cuenta personal del fundador (no la institucional); migraciones primero a `dev`. Apple: Services ID primero en los Client IDs del proveedor Apple y URL de redirección del deep link registrada; el client secret de Apple para OAuth (Android) se rota cada 6 meses.
- **Web (desde H1):** mismo alcance que el móvil salvo funciones del teléfono. Sitio estático (`npx expo export -p web`, `web.output: "static"`, Metro empaqueta `.wasm`) en Cloudflare Pages (`dev` con vista previa por rama, `prod`), con encabezados `Cross-Origin-Opener-Policy: same-origin` y `Cross-Origin-Embedder-Policy: credentialless` (`crossOriginIsolated` verdadero). Login web: `signInWithOAuth` de Supabase con PKCE y redirección a la URL web, para Google y Apple; sin SDK nativo ni `apple-token-exchange` (solo iPhone). Sesión en `localStorage` (adaptador `.web.ts`, sin `expo-secure-store`). SQLite en OPFS, un archivo por `uid`, mismas migraciones. En web no existe `withExclusiveTransactionAsync`: la cola de escritura usa una cola en memoria + `withTransactionAsync`. Una sola pestaña activa: la segunda muestra un aviso y no escribe. Diferencias por plataforma solo en archivos `*.web.ts`/`*.native.ts` dentro de `src/data` (y `src/ui` si es visual), nunca `Platform.OS` repartido por las features. URLs web registradas en las Redirect URLs de Supabase y en el Services ID de Apple. Cada historia con UI se verifica también en web (pantalla ancha, uso con teclado).
- **Fuera de alcance:** vincular cuentas Apple y Google del mismo Lector (son cuentas distintas en el MVP); sistema de diseño y navegación detallada (pendiente de UX).

## Cross-Story Dependencies

- 1.1 es la base de todas: estructura, i18n, lint, runner de pruebas y perfiles EAS.
- 1.2 y 1.3 necesitan el proyecto Supabase `dev` y el cliente de `src/data/supabase`; 1.2 establece la pantalla de entrada, la persistencia de sesión y "Cerrar sesión" que 1.3 reutiliza.
- 1.4 depende de 1.1 y 1.2 (cliente de Supabase): deja el sitio web estático, los encabezados COOP/COEP, el adaptador de sesión web y la URL de vista previa; el botón de Google queda deshabilitado en web hasta 1.5.
- 1.5 depende de 1.4 y reutiliza el camino OAuth + PKCE de Android de 1.3; mismo `uid` que en el teléfono.
- 1.6 depende de tener sesión (1.2/1.3, y 1.5 en web) y crea `consents`/`profiles`; el país en Perfil se muestra desde la base local en 1.7.
- 1.7 depende de 1.6 (perfil creado), cubre también web (OPFS, una sola pestaña) y deja SQLite, migraciones, hooks y `Result<T, AppError>` listos para la Épica 2, que añade outbox y sync y completa el cierre de sesión con cambios pendientes. La Épica 4 añade el cambio de país en Perfil y la tabla `stores`.
