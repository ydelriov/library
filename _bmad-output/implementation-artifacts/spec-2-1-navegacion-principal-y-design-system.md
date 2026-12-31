---
title: 'Historia 2.1: Navegación principal y design system'
type: 'feature'
created: '2026-12-31'
status: 'in-progress'
baseline_revision: '47591ea7e5edceaa20843b131e9bc004b7228a0b'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-library-2026-12-29/DESIGN.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-library-2026-12-29/EXPERIENCE.md'
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Problem:** La app usa un tema provisional en blanco y negro y no tiene navegación: tras el onboarding solo hay un inicio con enlace a Perfil. El design system de Readi (DESIGN.md / EXPERIENCE.md finales) y la barra principal no existen en el código.

**Approach:** Llevar los tokens de DESIGN.md a `src/ui` (colores claro/oscuro, tipografía Literata + Nunito, espaciado, radios, sombras), crear los componentes base y la navegación de cinco destinos de EXPERIENCE.md — barra inferior con Agregar central destacado por debajo de 1024 px y riel lateral desde 1024 px —, con Leyendo, Biblioteca y Descubrir en sus estados vacíos o "Pronto", y Agregar como flujo modal aún vacío; y reestilizar las pantallas de la Épica 1 con el sistema.

## Boundaries & Constraints

**Always:** DESIGN.md y EXPERIENCE.md mandan sobre las maquetas; valores exactos de sus tokens (incluidos los pares `-dark`); la app sigue el modo claro/oscuro del sistema; textos por i18n, tuteo, tono cálido y sobrio; piso de accesibilidad de EXPERIENCE (áreas táctiles de 48, roles y nombres accesibles, `aria-current`/`accessibilityState.selected` en el destino activo, foco visible, `maxFontSizeMultiplier` 1.3 en etiquetas de la barra, respeta movimiento reducido); iPhone, Android y web (incluida la subruta `/library` de GitHub Pages); nombre visible "Readi" (nombre de trabajo).

**Never:** funciones de las historias 2.2 en adelante (Catálogo, guardar Libros, sync, Ficha, Escáner, búsqueda real); contenido real de Descubrir (Épica 11); estadísticas reales (Épica 7); íconos de una librería que no permita el estilo de dos tonos de DESIGN; colores fuera de los tokens.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Teléfono | Sesión + onboarding hecho, ancho < 1024 | Barra inferior: Leyendo · Biblioteca · Agregar (central, destacado) · Descubrir · Perfil; píldora solo en el ícono y nombre debajo en `accent` | — |
| Pantalla ancha | Ancho ≥ 1024 (web, iPad horizontal) | Riel lateral con Agregar arriba y los cuatro destinos; sin barra inferior | Al cambiar el ancho en vivo, cambia sin perder la pestaña |
| Destino activo | Toca Biblioteca | Biblioteca visible; su ítem marcado y anunciado como seleccionado | — |
| Agregar | Toca Agregar | Abre el flujo modal con su estado provisional; al cerrar vuelve a la pestaña de origen | — |
| Leyendo vacío | Sin Libros | "Aún no estás leyendo nada." + "Agregar un libro" que abre Agregar | — |
| Biblioteca vacía | Sin Libros | Estado vacío de EXPERIENCE con acción a Agregar | — |
| Descubrir antes de H3 | Abre Descubrir | Estado "Pronto" | — |
| Modo oscuro | Sistema en oscuro | Todas las pantallas usan los pares `-dark` | — |
| Fuentes | Antes de cargar Literata/Nunito | El splash se mantiene hasta cargar | Si fallan, se usa la fuente del sistema y la app sigue |
| Pantallas de la Épica 1 | Entrada, onboarding, Perfil, privacidad, pestaña bloqueada, callback | Con tokens, tipografía y componentes de DESIGN, en claro y oscuro | — |

</intent-contract>

## Code Map

- `src/ui/theme.ts` -- tema provisional (paleta blanco/negro, `useColors`, `focusStyles`); reemplazar por los tokens de DESIGN.md manteniendo una API de hook (`useTheme`/`useColors`) para no romper a sus usuarios.
- `src/ui/Button.tsx`, `Screen.tsx`, `TextLink.tsx` -- componentes compartidos de la 1.6; adaptarlos a los componentes de DESIGN (Botón primario amarillo con texto oscuro, secundario, enlace, pantalla con columna máxima).
- `src/features/auth/{SignInScreen,ProviderButton,SignOutButton,AppleSignInButton}.tsx`, `src/features/onboarding/{OnboardingScreen,CountryPicker}.tsx`, `src/features/profile/ProfileScreen.tsx`, `src/features/legal/PrivacyPolicy.tsx`, `src/features/session/TabLockedScreen.tsx`, `app/auth-callback.tsx` -- pantallas de la Épica 1 a reestilizar; su comportamiento y pruebas no cambian.
- `app/_layout.tsx` -- `Stack.Protected` por sesión/onboarding/bloqueo de pestaña; ahí entra el grupo de pestañas para el Lector con onboarding hecho.
- `app/index.tsx`, `app/profile.tsx` -- inicio provisional y Perfil; pasan a destinos del grupo de pestañas (Leyendo y Perfil).
- `src/i18n/locales/es-CO.json` -- textos; `welcome.title` y `signIn.title` dicen "Biblioteca".
- `app.json` -- `name: "Biblioteca"`.
- `tests/web/web-smoke.test.mjs` -- prueba Chromium que busca textos y roles de la entrada, onboarding y Perfil; ajustarla a los nuevos textos sin perder casos.
- Maquetas de referencia: `ux-designs/ux-library-2026-12-29/mockups/key-leyendo.html`, `key-ancho.html`, `key-estados.html`, `components-1.html`.

## Tasks & Acceptance

**Execution:**
- [ ] dependencias -- `EXPO_OFFLINE=1 npx expo install expo-font @expo-google-fonts/literata @expo-google-fonts/nunito` (y `react-native-svg` si los íconos lo necesitan) -- tipografía e íconos
- [ ] `src/ui/tokens.ts` + prueba -- colores (claro y `-dark`), tipografía, espaciado, radios, sombras y brillos exactamente de DESIGN.md; la prueba verifica que cada color tenga su par oscuro y que los pares de contraste declarados en DESIGN cumplan AA -- design system en código
- [ ] `src/ui/theme.ts` -- hook que entrega el tema según `useColorScheme`, conservando la API que usan las pantallas -- modo claro/oscuro
- [ ] `src/ui/fonts.ts` + `app/_layout.tsx` -- carga de Literata y Nunito con el splash hasta cargar o fallar -- matriz "Fuentes"
- [ ] `src/ui/` componentes -- Texto (escala tipográfica), Botón primario/secundario, Enlace, Botón de ícono, Pantalla (columna máxima), Estado vacío, Wordmark "Readi", Íconos de dos tonos (SVG propios de Leyendo, Biblioteca, Agregar, Descubrir, Perfil) -- componentes de DESIGN
- [ ] `src/ui/navigation/TabBar.tsx`, `SideRail.tsx` + `app/(tabs)/_layout.tsx` y rutas `index` (Leyendo), `biblioteca`, `descubrir`, `perfil` + `app/agregar.tsx` (modal) -- navegación de EXPERIENCE con corte en 1024 px, Agregar como flujo modal que vuelve a la pestaña de origen
- [ ] pantallas de destino -- Leyendo vacío con "Agregar un libro"; Biblioteca vacía; Descubrir "Pronto"; Agregar provisional; Perfil movido a su pestaña -- matriz
- [ ] pantallas de la Épica 1 -- reestilizadas con los componentes y tokens, sin cambiar su comportamiento -- AC de la historia
- [ ] `src/i18n/locales/es-CO.json`, `app.json` -- textos de navegación y estados; nombre visible "Readi" -- i18n
- [ ] `tests/web/web-smoke.test.mjs` -- casos nuevos en Chromium: barra a 390 px con cinco destinos y Agregar destacado, riel a 1280 px, destino activo anunciado, Agregar abre y cierra volviendo a la pestaña, Descubrir "Pronto", Leyendo vacío lleva a Agregar, modo oscuro aplica los pares `-dark`; los casos existentes siguen pasando con los textos nuevos -- matriz en navegador

**Acceptance Criteria:**
- Given `npm run lint`, `npm test`, `npm run typecheck`, `npm run test:functions`, `npm run test:web`, when se ejecutan, then pasan.
- Given `EXPO_OFFLINE=1 npx expo export --platform android`, `--platform ios` y `npm run web:build`, when se ejecutan, then compilan.

## Spec Change Log

## Review Triage Log

## Design Notes

El grupo `app/(tabs)` vive dentro del guard de "sesión + onboarding hecho" de `_layout.tsx`; entrada, onboarding, privacidad y callback quedan fuera. El riel y la barra son dos presentaciones del mismo conjunto de destinos: un solo arreglo de destinos alimenta ambos, para que no diverjan.

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: verdes, incluida la prueba de tokens
- `npm run typecheck` -- expected: 0 errores
- `npm run test:functions` -- expected: verdes
- `npm run test:web` -- expected: verdes, con los casos nuevos de navegación
- `EXPO_OFFLINE=1 npx expo export --platform android` y `--platform ios`, y `npm run web:build` -- expected: compilan
