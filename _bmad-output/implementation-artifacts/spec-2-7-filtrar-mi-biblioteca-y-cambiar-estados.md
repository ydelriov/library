---
title: 'Historia 2.7: Filtrar mi Biblioteca y cambiar Estados'
type: feature
created: '2026-12-31'
status: done
baseline_revision: 1cd84b96f06fad08468c054c22959922f6ddc649
review_loop_iteration: 0
followup_review_recommended: false
context:
- '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
- '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-library-2026-12-29/DESIGN.md'
- '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-library-2026-12-29/EXPERIENCE.md'
deferred:
- summary: Probar el gesto de deslizar y el cierre por desplazamiento en dispositivos reales.
  evidence: Solo pruebas con PanResponder simulado.
  location: src/ui/BookRow.tsx
  severity: medium
- summary: StatusSelector de Agregar usa focusable (ignorado en web); Button deshabilitado deja de ser enfocable en web.
  evidence: Previos a 2.7.
  location: src/ui
  severity: low
- summary: Cuadrícula de Tarjetas desde 1024 px; Toast que no tape el foco en web.
  evidence: Opcional en la spec.
  location: src/features/library
  severity: low
- summary: Esc del Toast en web y tiempo de Android sin prueba.
  evidence: Rutas secundarias.
  location: src/ui/Toast.tsx
  severity: low
---

<intent-contract>

## Intent

**Problem:** La Biblioteca es una lista plana sin filtros, y el Estado de un Libro solo se cambia volviendo a buscarlo en Agregar.

**Approach:** Agregar a Biblioteca los Chips de filtro por Estado con conteos («Todos» por defecto) según EXPERIENCE, y una acción "Cambiar Estado" por Libro: deslizar en móvil, Botón de ícono «…» en web y acción accesible en lectores de pantalla; abre la Hoja de Estado (Selector de Estado como lista de botones con `aria-pressed`, elegir guarda al instante), con Toast «Guardado en {Estado}.» con «Deshacer». Funciona sin conexión (cola local) y en modo solo con conexión (repositorio online).

## Boundaries & Constraints

**Always:** EXPERIENCE § Chip de filtro (grupo de radios de selección única, flechas mueven la selección, etiqueta «Quiero, 14 Libros», conteo en vivo, resultado anunciado «14 Libros en Quiero», filtro recordado al volver a la pestaña, salto de línea desde 130 % de letra) y § Fila de libro (deslizar revela «Cambiar Estado»; web «…»; acción accesible); § Selector de Estado en la Hoja (lista de botones, `aria-pressed`, flechas mueven foco, elegir guarda y cierra); Toast con «Deshacer» al menos 10 s, no se oculta con foco o puntero encima ni con lector de pantalla activo, Ctrl/Cmd+Z en web deshace; cada Fila anuncia título, autor y Estado (NFR-7); cambios por `setStatus` del repositorio (cola local u online), sin SQL en features; conteos desde el mismo origen que la lista (sin consultas extra divergentes); Prestado como filtro queda fuera (Épica 3); usar la Hoja (`src/ui/Sheet.tsx`) de la 2.6.

**Never:** Ficha del libro (2.8); Listas (Épica 3); buscador dentro de la Biblioteca; quitar de la Biblioteca; cuadrícula desde 1024 px (opcional: mantener lista).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Abrir Biblioteca | Libros en varios Estados | Chips «Todos, N» y uno por Estado con conteo (los de 0 se muestran con 0); «Todos» seleccionado o el último filtro usado | — |
| Filtrar | Toca «Leído» | Lista filtrada; se anuncia «N Libros en Leído» | Filtro sin Libros → mensaje vacío del filtro con «Ver todos» |
| Cambiar Estado (móvil) | Desliza la Fila → «Cambiar Estado» → elige Leyendo | Hoja se cierra, Estado cambia al instante, conteos se actualizan, Toast «Guardado en Leyendo.» con «Deshacer» | Error → Aviso en línea con Reintentar |
| Cambiar Estado (web) | «…» de la Fila → Hoja | Igual | — |
| Lector de pantalla | VoiceOver/TalkBack | Fila: «Título, de Autor, Estado: Tengo»; acción accesible «Cambiar Estado» | — |
| Deshacer | Toca «Deshacer» o Ctrl/Cmd+Z | Vuelve al Estado anterior (otra escritura por la cola) | — |
| Sin conexión | Modo avión | Filtrar y cambiar funcionan (local) | Modo online sin red → acción deshabilitada con motivo |
| Libro sale del filtro | En «Quiero» cambia a «Leído» | Desaparece de la lista filtrada; el Toast sigue permitiendo deshacer | — |

</intent-contract>

## Code Map

- `src/features/library/LibraryScreen.tsx` -- lista actual con avisos de sync y primera bajada.
- `src/data/hooks/{use-library,use-user-book}.ts`, `src/data/repositories/user-book-repository.ts` (+ `.online.ts`) -- `listLibrary`, `setStatus`, `useSaveBook`.
- `src/ui/{BookRow,StatusChip,StatusSelector,Toast,Sheet,IconButton,Button}.tsx`, `tokens.ts` -- componentes existentes; Toast hoy sin acción; StatusSelector hoy grupo de radios (para Agregar).
- `src/domain/reading-status.ts` -- códigos y orden.
- `src/i18n/locales/es-CO.json` -- etiquetas de Estado.
- `tests/web/web-smoke.test.mjs` -- Biblioteca con OPFS y online.

## Tasks & Acceptance

**Execution:**
- [x] `src/data/hooks/use-library.ts` (o selector puro en `src/features/library/`) -- conteos por Estado y lista filtrada a partir de la misma lectura -- conteos
- [x] `src/ui/FilterChips.tsx` -- grupo de radios accesible con conteos y anuncio del resultado -- chips
- [x] `src/ui/StatusSheet.tsx` (lista de botones con `aria-pressed`, flechas mueven foco) sobre `Sheet` -- Hoja de Estado
- [x] `src/ui/BookRow.tsx` -- acción «Cambiar Estado»: deslizar (react-native-gesture-handler `Swipeable` si ya está; si no, `PanResponder` simple), Botón de ícono «…» en web, `accessibilityActions` + etiqueta completa -- Fila
- [x] `src/ui/Toast.tsx` -- acción opcional (Deshacer) con duración ≥ 10 s, pausa con foco/puntero, sin ocultarse solo con lector de pantalla activo, Ctrl/Cmd+Z en web -- Toast
- [x] `src/features/library/LibraryScreen.tsx` -- chips, filtro recordado (estado de sesión por Lector), lista filtrada, vacío del filtro, Hoja y Toast con Deshacer -- pantalla
- [x] `src/i18n/locales/es-CO.json` -- textos -- i18n
- [x] pruebas Jest de conteos/filtro, StatusSheet y Toast con acción; `tests/web/web-smoke.test.mjs` (OPFS y online): filtrar, cambiar Estado por «…», conteos actualizados, Deshacer, filtro recordado -- verificación

**Acceptance Criteria:**
- Given `npm run lint`, `npm test`, `npm run typecheck`, `npm run test:functions`, `npm run test:web`, when se ejecutan, then pasan.
- Given `EXPO_OFFLINE=1 npx expo export --platform android`, `--platform ios` y `npm run web:build`, when se ejecutan, then compilan.

## Spec Change Log

## Review Triage Log

### 2026-12-31 — Review pass
- verdicts: 34 findings — high 2, medium 12, low 9, false 1, descriptive 10 (+4 deferred)
- findings:
  - `[high]` `[patch]` setStatus podía revivir un Libro borrado (EC) — solo actualiza filas vigentes; library_row_missing.
  - `[high]` `[patch]` Deshacer sobrescribía cambios más nuevos y no estaba ligado al Lector (BH, EC) — verifica el Estado actual, secuencia de escrituras, Toast con alcance.
  - `[medium]` `[patch]` Esc y Ctrl/Cmd+Z globales (BH, EC, VG) — respetan modales y alcance; atajo anunciado en web.
  - `[medium]` `[patch]` Reintentar sin guarda offline y para errores no reintentables; avisos ocultos con lista vacía (EC) — corregidos.
  - `[medium]` `[patch]` Fallo de deshacer tras desmontar perdido (BH, EC) — Toast con el error.
  - `[medium]` `[patch]` Foco perdido cuando la fila sale del filtro (BH) — foco al chip; anuncio en nativo.
  - `[medium]` `[patch]` Acción deshabilitada muda en lectores nativos (BH) — anuncia el motivo.
  - `[medium]` `[patch]` Deslizar sin pruebas y varias filas abiertas (BH, EC, VG) — BookRowList y pruebas del PanResponder.
  - `[medium]` `[patch]` Chip recordado fuera de vista, anuncios repetidos mudos, opciones vacías; teclado sin pruebas (BH, EC) — corregidos con pruebas.
  - `[medium]` `[patch]` Cambio de Lector con la pantalla montada (VG) — prueba.
  - `[medium]` `[patch]` Banner duplicado bajo Agregar (BH) — pantalla inert/aria-hidden cuando no tiene foco.
  - `[low]` `[patch]` Claves i18n duplicadas; autores inconsistentes; resultado unchanged sin prueba (BH, VG) — corregidos.
  - `[low]` `[defer]` Gesto en dispositivo, StatusSelector previo, cuadrícula, Esc/Android del Toast.
  - `[false]` `[reject]` «Ver todos» en el filtro vacío contra EXPERIENCE (IA) — lo pide la matriz de la spec; se mantiene.
  - descriptivos de alineación (IA, 10): sin acción adicional.

## Design Notes

Deshacer guarda el Estado anterior en el Toast y llama de nuevo a `setStatus`; no hay operación especial de reversión. El filtro recordado vive en memoria por Lector durante la sesión de la app.

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: verdes
- `npm run typecheck` -- expected: 0 errores
- `npm run test:functions` -- expected: verdes
- `npm run test:web` -- expected: verdes
- `EXPO_OFFLINE=1 npx expo export --platform android` y `--platform ios`, y `npm run web:build` -- expected: compilan

## Auto Run Result

- **Cambio:** Chips de filtro con conteos y filtro recordado, Hoja de Estado con botones `aria-pressed`, cambiar Estado por deslizar / «…» / acción accesible, Toast con Deshacer seguro (≥ 10 s, Ctrl/Cmd+Z), funciona sin conexión y en modo online.
- **Revisión:** 2 high, 12 medium y 9 low corregidos; 4 diferidos.
- **Verificación:** lint, typecheck, `npm test` (833), `test:functions` (144), `test:web` (71), export Android, iOS y web: verdes.
- **Riesgo residual:** gesto de deslizar sin probar en dispositivo.
