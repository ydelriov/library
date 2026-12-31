---
title: 'Historia 2.10: Escanear el ISBN con la cámara (solo móvil)'
type: feature
created: '2026-12-31'
status: done
baseline_revision: e568a73b50887cb0843475bfec194014c8bb8f81
review_loop_iteration: 0
followup_review_recommended: false
context:
- '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
- '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-library-2026-12-29/EXPERIENCE.md'
deferred:
- summary: Probar el Escáner en iPhone y Android reales (permiso, cámara, linterna, dismissTo a la Ficha, Toasts sobre el modal).
  evidence: Solo Jest con cámara simulada; ver docs/dev-build.md.
  location: src/features/scanner
  severity: high
- summary: «Buscar» en el Escáner y en el permiso negado.
  evidence: Llega con la Historia 2.11.
  location: src/features/scanner/ScannerScreen.tsx
  severity: medium
- summary: Lectura de ISBN-10 impreso con la cámara.
  evidence: La cámara lee solo EAN-13; ISBN-10 solo por texto.
  location: src/features/scanner
  severity: low
- summary: Detección real de linterna.
  evidence: expo-camera no expone si hay linterna.
  location: src/features/scanner/ScannerCamera.tsx
  severity: low
---

<intent-contract>

## Intent

**Problem:** En una librería, el Lector tiene que escribir el ISBN a mano; la meta UJ-1 es guardar un Libro en menos de 10 s escaneando el código de barras.

**Approach:** En iPhone y Android, el Botón Agregar abre el Escáner a pantalla completa (`expo-camera`, `CameraView` con `barcodeScannerSettings: { barcodeTypes: ['ean13'] }`), pide permiso con texto en español la primera vez, acepta solo EAN-13 que sean ISBN válidos (978/979, dígito de control) y, al leer uno, reutiliza la consulta de la 2.2 (`lookupIsbn`) y el resultado de Agregar (portada, título, autor, Selector de Estado, Guardar). Ya en la Biblioteca → Toast «Ya está en tu Biblioteca» y abre su Ficha. Sin resultado → «No encontramos este ISBN» con «Crearlo a mano» prellenado (2.9) y evento `scan_unresolved`. Sin conexión → aviso y «Crearlo a mano» con el ISBN leído. Permiso negado → explicación, «Abrir ajustes» y escribir el ISBN / buscar. En web, Agregar sigue abriendo el ISBN escrito (sin entrada al Escáner).

## Boundaries & Constraints

**Always:** el Escáner es una superficie de pantalla completa en `app/` (p. ej. `app/escaner.tsx` o modo dentro de `app/agregar.tsx`) sin barra inferior; alternativa sin cámara siempre visible («Escribir ISBN», que abre el campo de la 2.2; «Buscar» queda para la 2.11 y no se muestra aún); un solo resultado a la vez: tras una lectura válida se pausa el escaneo (debounce, ignorar lecturas repetidas del mismo código durante el resultado) y se reanuda al cerrar el resultado; vibración háptica breve al leer si `expo-haptics` está disponible (si no, omitir); linterna opcional (botón de ícono con etiqueta) si `CameraView.enableTorch` está disponible; accesibilidad: cada control con etiqueta («Cerrar», «Linterna», «Escribir ISBN»), anuncio del ISBN leído y del resultado; textos de permiso en `app.json` (`expo-camera` plugin: `cameraPermission` en español, coherente con el de `expo-image-picker` de la 2.9); analítica sin PII: `scan_unresolved` (sin ISBN), `catalog_lookup_completed` sigue igual; la lógica de decisión (código leído → válido/no; resultado → mostrar / ya en Biblioteca / no encontrado / sin red) vive en una función pura probada con Jest; la cámara se aísla en un componente fino para poder simularlo en pruebas; instalar con `EXPO_OFFLINE=1 npx expo install expo-camera` (y `expo-haptics` si se usa); la web nunca importa el módulo de cámara (archivo `.web.tsx` o import condicional).

**Never:** escanear en web; OCR de la portada; búsqueda por título (2.11); guardar sin que el Lector elija Estado y toque Guardar.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Primer uso | Toca Agregar en móvil | Escáner; diálogo de permiso del sistema con texto en español | — |
| Lee ISBN | EAN-13 978/979 válido | Consulta y muestra resultado con Estado y Guardar; al guardar Toast y vuelve a la pestaña de origen | Error de red → aviso + «Crearlo a mano» con el ISBN |
| Código no ISBN | EAN-13 de otro producto | Se ignora con aviso breve «Ese código no es un ISBN.» y sigue escaneando | — |
| ISBN-10 impreso | (raro en EAN; si llega por texto) | Se convierte con `normalizeIsbn` | — |
| Ya en Biblioteca | ISBN de un Libro vivo propio | Toast «Ya está en tu Biblioteca» y abre su Ficha | — |
| No encontrado | `catalog_not_found` | «No encontramos este ISBN» + «Crearlo a mano» prellenado; evento `scan_unresolved` | — |
| Sin conexión | Sin red | Aviso «Sin conexión…» + «Crearlo a mano» con el ISBN leído | — |
| Permiso negado | Denegado / bloqueado | Explicación + «Abrir ajustes» (`Linking.openSettings`) + «Escribir ISBN» | — |
| Web | Toca Agregar | Campo de ISBN de la 2.2 (sin cambios) | — |

</intent-contract>

## Code Map

- `app/agregar.tsx`, `src/features/add-book/{IsbnLookup,BookResult,SaveToLibrary,SaveCatalogBook,CreateBookForm}.tsx` -- flujo de Agregar, resultado, crear a mano con `?crear=1&isbn=`.
- `src/data/catalog/catalog.ts` (`lookupIsbn`), `src/domain/isbn.ts` (`normalizeIsbn`), `src/data/analytics/events.ts`.
- `src/data/hooks/use-user-book.ts` (saber si ya está en la Biblioteca), `src/ui/Toast.tsx`, `src/ui/navigation/*` (barra oculta en pantalla completa).
- `app.json` (plugins y textos de permisos), `package.json`.

## Tasks & Acceptance

**Execution:**
- [x] dependencia `expo-camera` (y `expo-haptics` opcional) con `EXPO_OFFLINE=1 npx expo install`; plugin y texto de permiso en `app.json` -- cámara
- [x] `src/features/scanner/scan-decision.ts` + pruebas -- código → ISBN válido o no; resultado de la consulta + estado de la Biblioteca → acción (mostrar, ya en Biblioteca, no encontrado, sin red) -- lógica
- [x] `src/features/scanner/ScannerCamera.tsx` (+ `.web.tsx` vacío) -- envoltorio fino de `CameraView` con permiso, linterna y pausa -- cámara
- [x] `src/features/scanner/ScannerScreen.tsx` + ruta de pantalla completa -- superposición con guía, controles accesibles, resultado en Hoja, estados de permiso, sin red y no encontrado; navegación a Ficha y a crear a mano -- UI
- [x] Botón Agregar en móvil abre el Escáner; web sin cambios -- navegación
- [x] `scan_unresolved` en `events.ts`; i18n -- analítica y textos
- [x] pruebas Jest del Escáner con la cámara simulada (lectura válida, código no ISBN, ya en Biblioteca, no encontrado con evento, sin red, permiso negado con «Abrir ajustes») y verificación de que la web no carga `expo-camera` (export web sin el módulo) -- verificación

**Acceptance Criteria:**
- Given `npm run lint`, `npm test`, `npm run typecheck`, `npm run test:functions`, `npm run test:web`, when se ejecutan, then pasan.
- Given `EXPO_OFFLINE=1 npx expo export --platform android`, `--platform ios` y `npm run web:build`, when se ejecutan, then compilan.

## Spec Change Log

## Review Triage Log

### 2026-12-31 — Review pass
- verdicts: 36 findings — high 2, medium 14, low 9, false 0, descriptive 11 (+4 deferred)
- findings:
  - `[high]` `[patch]` Escáner en pausa para siempre tras abrir la Ficha (BH, EC) — dismissTo a la Ficha y red de seguridad al recuperar el foco.
  - `[high]` `[patch]` Chequeo de bundle web inútil (VG) — cadenas que sobreviven a la minificación; probado que falla al quitar los stubs.
  - `[medium]` `[patch]` Cámara y linterna activas sin foco (BH) — active por foco y AppState; linterna se apaga.
  - `[medium]` `[patch]` readUserBook sin guarda; fallo tratado como «no está» (BH, EC) — error explícito.
  - `[medium]` `[patch]` Rechazos de permiso sin capturar; Android «puede volver a pedir» (BH, EC) — «Permitir cámara» y capturas.
  - `[medium]` `[patch]` SM-5 sin denominador y con duplicados (BH) — scan_completed, dedupe, trigger en catalog_lookup_completed.
  - `[medium]` `[patch]` Dos «Cerrar», sesión sin título propio ni ISBN, in_library sin anuncio, aviso repetido (BH, EC) — corregidos.
  - `[medium]` `[patch]` Guardas de salida incompletas; redirección web en el bundle (BH, EC) — guarda única; escaner.web.tsx.
  - `[medium]` `[patch]` Entradas móviles que no abren el Escáner (IA, VG) — addFlowPath en barra, Leyendo y Biblioteca; «Escanear código ISBN».
  - `[medium]` `[patch]` Pruebas faltantes: barra Agregar por plataforma, rutas de escaner.tsx, permiso al volver de Ajustes, Reintentar/sesión/error/respuesta tardía (VG) — agregadas.
  - `[low]` `[patch]` Colores fijos; doc del build de desarrollo; comentario de agregar.tsx (BH) — tokens scanner-*, docs/dev-build.md.
  - `[low]` `[defer]` Dispositivos reales, Buscar, ISBN-10 por cámara, detección de linterna.
  - descriptivos de alineación (IA, 11): sin acción adicional.

## Design Notes

El Escáner no se puede probar con cámara real en este entorno: la decisión es una función pura y la cámara un componente fino simulado en Jest. La prueba en dispositivo queda para el fundador con un development build en su Mac.

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: verdes
- `npm run typecheck` -- expected: 0 errores
- `npm run test:functions` -- expected: verdes
- `npm run test:web` -- expected: verdes (Agregar en web sin cambios)
- `EXPO_OFFLINE=1 npx expo export --platform android` y `--platform ios`, y `npm run web:build` -- expected: compilan

## Auto Run Result

- **Cambio:** Escáner a pantalla completa en iPhone/Android (expo-camera EAN-13, permiso en español, linterna, vibración), decisión pura probada, resultado con Estado y Guardar, ya en Biblioteca → Ficha, no encontrado / sin red → crear a mano prellenado, eventos SM-5; web sin cambios y sin módulos de cámara.
- **Revisión:** 2 high, 14 medium y 9 low corregidos; 4 diferidos.
- **Verificación:** lint, typecheck, `npm test` (1029), `test:functions` (186), `test:web` (79), export Android, iOS y web: verdes.
- **Riesgo residual:** sin prueba en dispositivo real (alto).
