# Epic 1 Context: Entrar a la app y crear mi cuenta

<!-- Generated from planning artifacts. Regenerate with compile-epic-context if planning docs change. -->

## Goal

El Lector instala la app en iPhone o Android, o la abre en el navegador web, entra con Apple o Google, elige su país y acepta el tratamiento de datos (Ley 1581); la sesión persiste entre aperturas. La épica deja la base sobre la que se construye todo lo demás: proyecto Expo con capas y reglas de importación, autenticación en las tres plataformas, consentimiento demostrable y una base local SQLite separada por Lector. Al cerrarla, el fundador tiene la app corriendo en sus dos teléfonos y en la web con una cuenta real en el proyecto Supabase `dev` (cuenta personal, nunca la institucional).

## Stories

- Story 1.1: Crear el proyecto base de la app
- Story 1.2: Iniciar sesión con Google
- Story 1.3: Iniciar sesión con Apple
- Story 1.4: Versión web base y despliegue
- Story 1.5: Iniciar sesión en la web con Google y Apple
- Story 1.6: Onboarding con país y consentimiento de datos
- Story 1.7: Base local por Lector

## Requirements & Constraints

- **Cuenta:** entrar con Apple o Google en iPhone, Android y web; la sesión persiste al cerrar y reabrir; la misma cuenta recupera el mismo `uid` en cualquier plataforma. Cancelar el inicio vuelve a la entrada en silencio; un error de red muestra mensaje en español con código estable y permite reintentar. Cuentas Apple y Google del mismo Lector no se vinculan (son cuentas distintas en el MVP).
- **Cerrar sesión:** borra la sesión guardada y vuelve a la entrada. El caso "cambios sin sincronizar" se completa en la Épica 2, cuando exista el outbox.
- **Consentimiento:** sin aceptación registrada (fecha y versión de la política) no se crea la cuenta ni se sale del onboarding. Requiere conexión; sin ella se avisa y no se da por registrado. Quien ya aceptó no vuelve a ver el onboarding, tampoco en otro dispositivo.
- **Política de privacidad:** por ahora es un **borrador dentro de la app** (pantalla y ruta web `/privacidad`, versión `2026-12-borrador`) hasta la revisión legal previa al lanzamiento. Perfil enlaza la política, un canal de contacto para consultas y reclamos y "Cerrar sesión".
- **Contacto:** el correo de contacto es configurable con `EXPO_PUBLIC_PRIVACY_CONTACT_EMAIL`.
- **País:** se elige en el onboarding (Colombia preseleccionada); define las Librerías que se mostrarán. Cambiarlo desde Perfil es de la Épica 4.
- **Plataformas:** una sola base de código para iPhone, Android y web; en web, últimas dos versiones de Safari, Chrome, Edge y Firefox. Cada historia con UI se verifica también en web.
- **Accesibilidad e idioma:** textos en español (`es-CO`) vía i18n, preparados para traducción; respetan el tamaño de letra del sistema; todo control con etiqueta accesible; en web todo usable solo con teclado y lector de pantalla; contraste WCAG AA.
- **Privacidad:** ningún dato del Lector es visible para otros; la analítica no lleva PII (solo ids y códigos).
- **Costo:** USD 0/mes (Supabase, EAS, hosting web y PostHog en planes gratuitos).

## Technical Decisions

- **Stack:** Expo SDK 58.1.x, Expo Router, TypeScript ~6.0.3, dependencias con `npx expo install`; development build (Expo Go no soportado); perfiles EAS `development`, `preview`, `production`. `react-native-web` y `react-dom` se quedan.
- **Capas:** `app/` → `src/features/*` → `src/data` → `src/domain`, más `src/ui` e `src/i18n`. Una feature no importa de otra; `src/domain` no importa React, Expo ni Supabase (regla de lint). Diferencias de plataforma solo en archivos `*.web.ts`/`*.native.ts` dentro de `src/data` (o `src/ui` si es visual), nunca `Platform.OS` en features.
- **Claves:** la app usa solo URL de Supabase y clave publishable (`sb_publishable_…`) vía `EXPO_PUBLIC_*`. Clave secret y `.p8` de Apple solo como secretos de Edge Functions. Nunca claves `anon`/`service_role`. `.env.local` fuera de git; `.env.example` lista solo variables `EXPO_PUBLIC_*` sin valores. Las Edge Functions validan el JWT en código (401 sin JWT válido).
- **Auth nativa:** Google con SDK nativo (`@react-native-google-signin/google-signin`) en ambos teléfonos. Apple nativo en iOS (`expo-apple-authentication`, sesión con `identityToken`) y OAuth web con deep link en Android. En iOS, el `authorizationCode` va a la Edge Function `apple-token-exchange`, que guarda el refresh token en `apple_tokens`. Sesión en `expo-secure-store`, nunca en SQLite.
- **Auth web:** `signInWithOAuth` con PKCE y redirección a la URL web, canje del código al volver; sin SDK nativos ni `apple-token-exchange` en el bundle web. Sesión en `localStorage` mediante adaptador `.web.ts`.
- **Web y hosting:** sitio estático (`expo export -p web`, `web.output: "static"`, Metro empaqueta `.wasm`). Hoy se publica en **GitHub Pages bajo la subruta `/library`** (`EXPO_PUBLIC_BASE_URL=/library`; vacía en raíz o Cloudflare Pages). Las URLs de redirección OAuth deben incluir la subruta y estar registradas en Supabase, Google y el Services ID de Apple. Cloudflare Pages (con `_headers` COOP `same-origin` / COEP `credentialless`) sigue siendo la opción para tener `crossOriginIsolated`; la web siempre sirve la última versión (`min_supported_version` no aplica).
- **Web sin `crossOriginIsolated`** (Safari/WebKit, todo iPad/iPhone, y GitHub Pages porque no puede enviar COOP/COEP): la web funciona **solo con conexión**, sin abrir SQLite. `src/data` usa una variante de repositorios que lee con RLS y escribe directo en Supabase (escrituras de datos del Lector por `sync_push`), y la UI muestra un aviso discreto de "sin modo sin conexión en este navegador". Las features no ven la diferencia. Chrome, Edge y Firefox con aislamiento mantienen SQLite en OPFS. Se aplica en la Historia 1.7.
- **Consentimiento:** Edge Function `accept-consent` recibe país y versión de la política y crea en una transacción `consents` (fecha, versión) y `profiles` (`id = auth.uid()`, `country`), ambas con FK a `auth.users`. RLS: clientes no escriben ninguna; `consents` no es legible por clientes; `profiles` solo por su dueño; `apple_tokens` sin acceso de cliente. Pruebas SQL en `supabase/tests/`.
- **Base local:** un archivo SQLite por `uid` (en web, en OPFS); migraciones numeradas en `src/data/db/migrations/` con `PRAGMA user_version`; misma migración para nativo y web. La UI lee solo de SQLite vía hooks de `src/data/hooks` refrescados por un bus de cambios por tabla (Perfil incluido). En web, una sola pestaña activa: la segunda muestra aviso y no escribe.
- **Esquema:** Postgres solo con `supabase/migrations/` y aditivo; aplicar primero a `dev`. Tablas/columnas `snake_case`, TS `camelCase`/`PascalCase`, conversión solo en `src/data` (con pruebas unitarias). Fechas ISO 8601 UTC.
- **Errores:** `src/data` devuelve `Result<T, AppError>` con `code` estable traducido por i18n; no lanza excepciones a las features.
- **Pruebas:** unitarias obligatorias en `src/domain` (y luego en sync); SQL para RLS.

## UX & Interaction Patterns

- No hay documento de UX; navegación y sistema de diseño quedan para `bmad-ux`. Usar pantallas simples coherentes con el resto: bienvenida → entrada ("Continuar con Google", "Continuar con Apple") → onboarding (país + aceptar política con enlace para leerla) → app; Perfil con política, contacto y "Cerrar sesión".
- El onboarding bloquea toda otra pantalla hasta terminarse.
- En pantallas anchas el contenido va centrado con ancho máximo legible.
- Mensajes de error en español, sin textos sin traducir; cancelar el login no muestra error.

## Cross-Story Dependencies

- 1.1 es la base de todas. 1.2 y 1.3 (móvil) preceden a 1.5, que reutiliza el camino OAuth + PKCE de Android de la 1.3. 1.4 deja el sitio web y los adaptadores `.web.ts` que usa la 1.5.
- 1.6 necesita una sesión (1.2/1.3/1.5) y crea `profiles`; 1.7 baja ese perfil (país incluido) a SQLite y Perfil pasa a leerlo de ahí. 1.7 también implementa la variante solo-en-línea para navegadores sin `crossOriginIsolated`.
- Épica 2 completa el cierre de sesión con cambios pendientes (outbox) y construye la cola de escritura sobre la base de 1.7; Épica 4 agrega cambiar país desde Perfil; Épica 10 agrega borrar cuenta (usa `apple_tokens`) y la revisión legal de la política.
- Externos: proyecto Supabase `dev` personal (ya existe), proveedores Google y Apple configurados (Services ID, deep link, URLs web con subruta `/library`), workflow de GitHub Pages.
