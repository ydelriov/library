# Epic 1 Context: Entrar a la app y crear mi cuenta

<!-- Generated from planning artifacts. Regenerate with compile-epic-context if planning docs change. -->

## Goal

El Lector instala la app en iPhone o Android, o la abre en el navegador web, entra con Apple o Google, elige su país y acepta el tratamiento de datos (Ley 1581); la sesión persiste. Esta épica deja la base de todo el producto: el proyecto Expo con su estructura de capas, el inicio de sesión en las tres plataformas, el onboarding con consentimiento demostrable y la base local por usuario sobre la que se construye el modelo local-first. Al cerrarla, el fundador tiene la app funcionando en sus dos teléfonos y en una URL web de vista previa, con una cuenta real en el proyecto Supabase `dev`.

## Stories

- Story 1.1: Crear el proyecto base de la app
- Story 1.2: Iniciar sesión con Google
- Story 1.3: Iniciar sesión con Apple
- Story 1.4: Versión web base y despliegue
- Story 1.5: Iniciar sesión en la web con Google y Apple
- Story 1.6: Onboarding con país y consentimiento de datos
- Story 1.7: Base local por Lector

## Requirements & Constraints

- **Plataformas:** iPhone, Android y web desde H1 con un solo código. En web, las dos últimas versiones de Safari, Chrome, Edge y Firefox (escritorio y navegador del teléfono). Toda historia con UI se verifica también en web.
- **Cuenta:** solo Apple y Google (sin correo en el MVP). El primer inicio crea la cuenta; los siguientes recuperan el mismo `uid`, también entre teléfono y web. La sesión persiste al cerrar y reabrir. Cancelar el inicio deja al Lector en la entrada sin errores sin traducir; un error de red permite reintentar. Cerrar sesión con cambios pendientes se completa en la Épica 2 (cuando exista el outbox).
- **Consentimiento:** sin aceptación registrada (fecha y versión de la política) no se crea la cuenta ni se pasa del onboarding. Aceptar requiere conexión; sin ella se avisa y no se da por registrado. Quien ya aceptó no vuelve a ver el onboarding (en ningún dispositivo).
- **País:** se elige en el onboarding (Colombia preseleccionada); define las Librerías. Cambiarlo desde Perfil es de la Épica 4.
- **Perfil:** enlace a la política de privacidad, canal de contacto para consultas y reclamos, y "Cerrar sesión".
- **Sin conexión en web:** mejor esfuerzo; requiere haber abierto la app antes en ese navegador y una sola pestaña activa (la segunda muestra aviso y no escribe).
- **Idioma y accesibilidad:** todo texto en español vía i18n (`es-CO`), preparado para traducción; tamaño de letra del sistema, lectores de pantalla, contraste WCAG AA; en web, uso completo solo con teclado y contenido centrado con ancho máximo legible en pantallas anchas.
- **Privacidad:** ningún dato del Lector visible para otros; analítica sin PII (solo ids y códigos).
- **Costo:** infraestructura en USD 0/mes (planes gratuitos de Supabase, EAS, PostHog, Cloudflare Pages).

## Technical Decisions

- **Base del proyecto:** plantilla por defecto de Expo (`npx create-expo-app`), SDK 58.1.x, Expo Router, TypeScript ~6.0.3; dependencias con `npx expo install`; development build obligatorio (Expo Go no soportado); perfiles EAS `development`, `preview`, `production`.
- **Capas y límites:** `app/` → `src/features/*` → `src/data` → `src/domain` (más `src/ui` compartido). Una feature no importa de otra; `src/domain` no importa React, Expo ni Supabase. Regla de lint de límites de importación lo hace cumplir. Features de esta épica: `auth`, `onboarding`, `profile`.
- **Diferencias por plataforma:** solo en archivos `*.web.ts` / `*.native.ts` dentro de `src/data` (y `src/ui` si es visual); nunca `Platform.OS` repartido en features.
- **Claves:** la app usa solo URL de Supabase, clave publishable (`sb_publishable_…`) y clave pública de PostHog vía `EXPO_PUBLIC_*`. Nunca claves `anon`/`service_role`/secret en el repo. Clave `.p8` de Apple y clave secret solo como secretos de Edge Functions. Las Edge Functions validan el JWT en código. `.env.local` fuera de git; `.env.example` sin valores.
- **Auth móvil:** Supabase Auth. Google con SDK nativo (`@react-native-google-signin/google-signin`) en iOS y Android. Apple nativo en iOS (`expo-apple-authentication`, sesión con `identityToken`, `authorizationCode` enviado a la Edge Function `apple-token-exchange` que guarda el refresh token en `apple_tokens`); en Android, OAuth web de Apple con regreso por deep link. Sesión en `expo-secure-store`, nunca en SQLite.
- **Auth web:** `signInWithOAuth` con PKCE y redirección a la URL web para Google y Apple; sin SDK nativos ni `apple-token-exchange`. Sesión en `localStorage` mediante adaptador `.web.ts`; el bundle web no debe cargar `expo-secure-store` ni los SDK nativos.
- **Web y despliegue:** sitio estático (`npx expo export -p web`, `web.output: "static"`); Metro empaqueta `.wasm`. Cloudflare Pages (proyecto `dev` con vista previa por rama; `prod` en Épica 10) con encabezados `Cross-Origin-Opener-Policy: same-origin` y `Cross-Origin-Embedder-Policy: credentialless` (archivo `_headers`); `crossOriginIsolated` debe ser verdadero. La web siempre sirve la última versión (`min_supported_version` solo aplica a móvil). Riesgo a verificar: COOP/COEP pueden romper recursos de terceros (portadas de Google Books, PostHog).
- **Consentimiento:** Edge Function `accept-consent` recibe país y versión de la política y crea en una sola transacción `consents` (fecha, versión) y `profiles` (`id = auth.uid()`, `country`), ambas con FK a `auth.users`.
- **RLS:** `apple_tokens` y `consents` sin acceso de clientes (solo Edge Functions); `profiles` legible solo por su dueño y sin escritura directa del cliente. Pruebas SQL en `supabase/tests/`.
- **Base local:** un archivo SQLite por `uid` (`expo-sqlite`); en web, archivo por `uid` en OPFS con las mismas migraciones. Migraciones numeradas en `src/data/db/migrations/` con `PRAGMA user_version`; Postgres cambia solo con `supabase/migrations/` (aditivas). Un cambio a tabla sincronizada toca ambos en el mismo commit. En web, OPFS admite una sola conexión, de ahí el bloqueo de segunda pestaña. `withExclusiveTransactionAsync` no existe en web (la cola de escritura web es tema de la Épica 2).
- **Lectura y errores:** la UI lee solo de SQLite mediante hooks de `src/data/hooks` (Perfil incluido); solo auth, consentimiento, Catálogo y borrado de cuenta tocan la red. `src/data` devuelve `Result<T, AppError>` con `code` estable traducido por i18n y no lanza excepciones a las features.
- **Convenciones:** `snake_case` en BD, `PascalCase`/`camelCase` en TS con conversión solo en `src/data`; SQL directo sin ORM; componentes `PascalCase.tsx`, resto `kebab-case.ts`; todo control con etiqueta accesible. Pruebas unitarias obligatorias en `src/domain` (y conversiones de `src/data`).
- **Operación:** proyectos Supabase `dev` y `prod` separados, en una cuenta personal del fundador; migraciones primero a `dev`; secretos con `supabase secrets set`. Services ID de Apple registrado en el proveedor Apple; URLs de redirección (deep link y web) registradas en Supabase, Google y el Services ID.

## UX & Interaction Patterns

- No existe documento de UX; navegación y sistema de diseño quedan pendientes. Usar la accesibilidad de la arquitectura y diseñar pensando también en pantallas anchas.
- Flujo: bienvenida → entrada ("Continuar con Google" / "Continuar con Apple") → onboarding obligatorio (país + aceptar política con enlace a texto completo) → app. Sesión existente con consentimiento entra directo.
- En web, hasta la Historia 1.5, el botón de Google aparece deshabilitado con un mensaje.
- Cancelar un inicio: silencio/mensaje claro y seguir en la entrada; error de red: mensaje en español con código estable y opción de reintentar.

## Cross-Story Dependencies

- 1.1 es base de todas. 1.2 y 1.3 comparten la pantalla de entrada; el camino OAuth + PKCE de Apple en Android (1.3) se reutiliza en el login web (1.5).
- 1.4 (web base, adaptador de sesión `.web.ts`, despliegue) precede a 1.5; 1.5 requiere la guía en `docs/` para registrar URLs web en Supabase, Google y el Services ID de Apple.
- 1.6 necesita sesión (1.2/1.3/1.5) y crea `profiles`; 1.7 guarda ese `profile` en SQLite y Perfil pasa a leer el país desde la base local.
- Hacia adelante: la Épica 2 construye outbox, cola de escritura (con variante web) y sincronización sobre la base local de 1.7, y completa el cierre de sesión con cambios pendientes; la Épica 4 agrega cambiar el país desde Perfil; la Épica 10 agrega borrado de cuenta (usa `apple_tokens`) y el despliegue web de producción.
