---
title: 'Historia 1.1: Crear el proyecto base de la app'
type: 'chore'
created: '2026-12-16'
status: 'draft'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-1-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** El repositorio solo tiene la planificación; no existe app. Cada historia siguiente necesita la misma base Expo con las capas, reglas de importación, pruebas, i18n y perfiles EAS que fija la arquitectura.

**Approach:** Crear el proyecto con la plantilla por defecto de `create-expo-app` (SDK 58.1.x, Expo Router, TypeScript) en la raíz del repo, limpiar las pantallas de ejemplo, crear el árbol de carpetas de la arquitectura, y agregar lint de límites, Jest, i18n `es-CO`, una pantalla de bienvenida y `eas.json`.

## Boundaries & Constraints

**Always:** dependencias de Expo instaladas con `npx expo install`; `src/domain` sin React/Expo/Supabase; toda cadena visible por i18n; textos respetan el tamaño de letra del sistema y controles con etiqueta accesible; `.env.local` ignorado por git; conservar `README.md`, `.claude/`, `_bmad/` y `_bmad-output/`.

**Decisiones del fundador:** nombre visible "Biblioteca" (nombre de trabajo, cambiable en `app.json` e i18n); identificador `com.ydelriov.library` para `ios.bundleIdentifier` y `android.package`.

**Never:** Supabase, autenticación, SQLite ni PostHog (historias posteriores); `eas init`/`eas build` ni cuentas externas; Expo Go como objetivo; claves reales en el repo; SDK 59.

</frozen-after-approval>

## Code Map

- `README.md`, `.claude/`, `_bmad/`, `_bmad-output/` -- existentes; no tocar salvo agregar sección de comandos al README.
- Raíz vacía de código: `create-expo-app` no escribe en directorios no vacíos → generar en un directorio temporal y mover el contenido a la raíz.
- Plantilla `default@sdk-58` trae `app/(tabs)`, `components/`, `hooks/`, `constants/`, `scripts/reset-project.js` de ejemplo → eliminarlos; los componentes compartidos van en `src/ui`.
- Versiones verificadas en npm hoy: `expo` 58.1.4, `jest-expo` 58.0.17, `expo-localization` 58.0.5, `eslint-plugin-boundaries` 7.4.5, `i18next` 27.2.13, `react-i18next` 18.0.3. Node 22.23 en el contenedor.

## Tasks & Acceptance

**Execution:**
- [ ] raíz -- generar con `npx create-expo-app@latest --template default@sdk-58` en temporal y mover; quitar ejemplos -- base oficial SDK 58
- [ ] `app.json` -- nombre, `slug`, `scheme`, `bundleIdentifier`/`package` según respuestas; `userInterfaceStyle: automatic` -- identidad de la app
- [ ] `app/_layout.tsx`, `app/index.tsx` -- layout raíz que inicializa i18n y pantalla de bienvenida con título y texto accesibles -- AC de bienvenida
- [ ] `src/{features,ui,domain,data/{db,repositories,hooks,sync,supabase,analytics},i18n}/`, `supabase/{migrations,functions,tests}/` -- carpetas con `README.md` de una línea sobre su responsabilidad -- estructura de la arquitectura
- [ ] `src/i18n/index.ts`, `src/i18n/locales/es-CO.json` -- i18next + react-i18next, idioma `es-CO` por defecto y respaldo -- NFR-4
- [ ] `src/domain/greeting.ts` + `src/domain/__tests__/greeting.test.ts` -- función pura de ejemplo y su prueba -- prueba que el runner corre en `src/domain`
- [ ] `eslint.config.js` -- `eslint-config-expo` + `eslint-plugin-boundaries` con tipos app/feature/ui/data/domain y la matriz de dependencias de la arquitectura; `no-restricted-imports` de react/expo/@supabase en `src/domain` -- regla de límites
- [ ] `jest.config.js`, scripts `test`, `lint`, `typecheck` en `package.json` -- verificación local
- [ ] `eas.json` -- perfiles `development` (developmentClient, distribución interna), `preview` (interna; APK en Android), `production` -- builds
- [ ] `.gitignore`, `.env.example` -- ignorar `.env*.local`; listar `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_POSTHOG_KEY` sin valores -- AD-13
- [ ] `README.md` -- sección "Cómo correr la app" (development build, `npx expo run:ios` / `run:android`, lint, test) -- el fundador la abre en su Mac

**Acceptance Criteria:**
- Given el repo, when se corre `npm run lint`, then pasa; y si se agrega un import de una feature a otra, o de `expo`/`react` en `src/domain`, el lint falla.
- Given el repo, when se corre `npm test`, then pasa la prueba de `src/domain`.
- Given el repo, when se corre `npm run typecheck`, then pasa sin errores.
- Given `npx expo install --check`, when se ejecuta, then no reporta dependencias fuera de versión del SDK 58.
- Given un development build en simulador iOS y emulador Android, when se abre, then se ve la bienvenida en español (verificación manual del fundador en su Mac).

## Implementation Notes

## Spec Change Log

## Review Triage Log

## Design Notes

Matriz de límites (quién puede importar a quién): `app` → feature, ui, data, domain, i18n; `feature` → ui, data, domain, i18n (nunca otra feature); `ui` → domain, i18n; `data` → domain; `domain` → nada del proyecto. Se prueba el lint con un archivo temporal que viola la regla y se borra después.

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: pruebas verdes
- `npm run typecheck` -- expected: 0 errores
- `npx expo install --check` -- expected: dependencias al día
- `npx expo export --platform android --output-dir /tmp/x` -- expected: el bundle compila (sustituye al simulador en este contenedor)

**Manual checks (if no CLI):**
- En el Mac: `npx expo run:ios` y `npx expo run:android` muestran la bienvenida en español con texto que crece con el tamaño de letra del sistema.
