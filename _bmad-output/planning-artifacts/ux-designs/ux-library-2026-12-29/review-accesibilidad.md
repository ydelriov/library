---
title: Revisión de accesibilidad — espinas UX de Readi
reviewed: DESIGN.md, EXPERIENCE.md, .memlog.md, .working/key-leyendo.html, key-biblioteca.html, key-ficha.html, key-sesion.html, key-descubrir.html
standard: WCAG 2.2 AA + guías de plataforma (iOS Dynamic Type/VoiceOver, Android escala de fuente/TalkBack, web teclado/lectores de pantalla)
date: 2026-12-30
---

# Revisión de accesibilidad — Readi

Revisión adversarial de las espinas y de las maquetas de pantallas clave. Público: lectores de todas las edades en Colombia, incluidos adultos mayores. Las espinas no se modificaron; cada hallazgo propone un cambio concreto para que lo aplique quien mantiene `DESIGN.md` / `EXPERIENCE.md`.

## Resumen

| Severidad | Cantidad |
|---|---|
| critical | 1 |
| high | 9 |
| medium | 14 |
| low | 10 |

**Lo que está bien:** todos los contrastes que declara `DESIGN.md` son correctos al recalcularlos (ninguna cifra declarada está mal). Los cinco Chips de Estado cumplen ≥ 5.15:1 en ambos modos y siempre llevan nombre. La regla del amarillo (solo relleno) está bien pensada. El Selector de Estado y los Chips de filtro marcan la selección con check y borde, no solo con color. Las Barras de progreso llevan el valor en texto. Hay alternativas a los gestos y al Escáner. El inicio de sesión con Google/Apple cumple 3.3.8 (sin prueba cognitiva). El contacto para consultas tiene un lugar fijo en Perfil (3.2.6).

**El problema de fondo:** la afirmación de `DESIGN.md` § Colors («Todo par de texto/fondo de esta tabla cumple WCAG AA») es cierta *para los pares de la tabla*, pero varios pares que sí aparecen en la interfaz no están en ella y fallan (ver §1). Y varias promesas del Accessibility Floor (48 px de área táctil, 200 % «sin truncar», barra inferior en dos líneas) no se pueden cumplir con los componentes tal como están especificados (§3 y §4).

## 0. Contrastes recalculados

Fórmula WCAG 2.x de luminancia relativa, a partir de los hex de `DESIGN.md`.

| Par | Claro | Oscuro | Declarado | Veredicto |
|---|---|---|---|---|
| `ink` / `background` | 17.40 | 16.64 | 17.40 / 16.64 | OK, coincide |
| `ink-secondary` / `surface` | 6.66 | 7.11 | 6.66 / 7.11 | OK |
| `ink-secondary` / `surface-raised` | 5.93 | 6.15 | «≥ 5.93» | OK |
| `ink-secondary` / `surface-lifted` (hojas) | 6.83 | **5.50** | «≥ 5.50» | OK |
| `on-primary` / `primary` | 11.46 | 12.98 | igual | OK |
| `accent` / `surface` | 5.57 | 8.09 | igual | OK |
| `accent` / `accent-tint` (botón secundario, pestaña activa) | **4.85** | 6.37 | igual | OK por poco en claro |
| `accent` / `surface-raised` (enlace dentro de Aviso en línea) | 4.96 | 7.00 | no declarado | OK |
| `on-racha` / `racha` | 5.72 | 6.48 | igual | OK |
| `success` / `surface` | 4.87 | 9.37 | «≥ 4.87» | OK por poco |
| `success` / `surface-raised` (Aviso en línea) | **4.34** | 8.12 | no declarado | **FALLA** 1.4.3 en claro |
| `error` / `surface-raised` | 4.98 | 6.78 | no declarado | OK |
| `field-border` / `surface` | 3.56 | 3.67 | igual | OK |
| `field-border` / `background` | 3.65 | 4.06 | no declarado | OK |
| `field-border` / `surface-lifted` (campo dentro de una hoja) | 3.65 | **2.84** | no declarado | **FALLA** 1.4.11 en oscuro |
| `field-border` / `surface-raised` | — | 3.18 | no declarado | OK por poco |
| Toast: texto | 17.40 | 15.80 | igual | OK |
| Toast: ícono | 11.46 | 5.19 | igual | OK |
| Anillo de foco (`accent`) / `background` | 5.72 | 8.94 | igual | OK |
| Anillo de foco / `toast-bg` (foco en «Deshacer») | **3.04** | **1.86** | no declarado | **FALLA** en oscuro, límite en claro |
| Barra de progreso: relleno / pista | 4.96 | 7.00 | igual | OK |
| Pista de progreso / `surface` (extremo de la barra dentro de tarjeta) | 1.12 | 1.16 | no declarado | ver L-1 |
| Pestaña activa vs inactiva (`accent` vs `ink-secondary`) | **1.20** | **1.14** | no declarado | solo tono, ver H-1 |
| Píldora activa (`accent-tint`) / `tab-bar-bg` | **1.18** | **1.27** | no declarado | ver H-1 |
| Anillo del Temporizador: `primary` / pista | 1.32 | 10.17 | «no necesita 3:1» | ver L-6 |
| Conteo del Chip de filtro seleccionado (maqueta, `opacity:.85`) | **3.80** | 5.08 | no declarado | **FALLA** 1.4.3 en claro |
| Conteo del Chip de filtro sin seleccionar (maqueta, `opacity:.85`) | 4.63 | 5.51 | no declarado | OK por poco |

---

## 1. Contraste y color

### [critical] C-1 — La web se publica con `<html lang="en">`
- **Dónde:** `dist/index.html`, `dist/+not-found.html`, `dist/_sitemap.html` (build actual); no existe `app/+html.tsx`. `EXPERIENCE.md` § Foundation dice «Idioma: español (`es-CO`)» pero no lo exige en el documento web.
- **Problema:** WCAG 3.1.1 (nivel A). NVDA, JAWS, VoiceOver de macOS y TalkBack en Chrome leen toda la interfaz en español con voz y reglas de pronunciación inglesas («Empezar a leer» sale ininteligible). Afecta a todas las pantallas web de una vez.
- **Arreglo:** crear `app/+html.tsx` con `<html lang="es-CO">` (o fijarlo en tiempo de ejecución desde `expo-localization` si algún día hay más idiomas) y añadir a `EXPERIENCE.md` § Accessibility Floor: «Web: `<html lang="es-CO">` en todo documento; `document.title` por ruta». Añadir una prueba que falle si el HTML exportado no lleva `lang="es`.

### [high] H-1 — La pestaña activa se distingue solo por el tono
- **Dónde:** `DESIGN.md` § Components → Barra inferior; todas las maquetas (`.tab.on`).
- **Problema:** activo `accent` vs inactivo `ink-secondary` = 1.20:1 (claro) / 1.14:1 (oscuro): para una persona con daltonismo, o con baja visión, son el mismo gris oscuro. La única otra señal es la píldora `accent-tint`, que contra la barra da 1.18:1 / 1.27:1 (no alcanza el 3:1 de 1.4.11). Falla 1.4.1 (uso del color) y 1.4.11. Los adultos mayores son quienes más dependen de saber «dónde estoy».
- **Arreglo:** que la píldora activa sea un indicador con ≥ 3:1 contra la barra: p. ej. píldora rellena `{colors.accent}` con el ícono en `{colors.on-racha}` (5.72:1 en claro; en oscuro, `#C4A6FF` con ícono `#15112A`), o un borde de 2 px `{colors.accent}` alrededor de la píldora tintada (5.72 / 8.09 contra la barra). Opcional: el ícono activo relleno al 100 % y los inactivos solo con trazo. Mantener `aria-current="page"` / `accessibilityState={{selected:true}}`.

### [high] H-9 — El borde de los campos desaparece dentro de una hoja de noche
- **Dónde:** `DESIGN.md` § Colors (`field-border-dark #7A7199`) + § Components → Hoja (`surface-lifted-dark #342C55`). Hojas con campos: «Crear una Lista» (UJ-3), confirmaciones, nombre de Lista.
- **Problema:** `#7A7199` sobre `#342C55` = **2.84:1**: el límite del campo no cumple 1.4.11 y el Lector mayor no ve dónde escribir. La tabla solo declara el borde contra `surface` (3.67).
- **Arreglo:** subir `field-border-dark` a un tono que dé ≥ 3:1 sobre `#342C55` y sobre `#201A38` (p. ej. `#8F86B3`: 3.80:1 sobre `#342C55` y 4.92:1 sobre `#201A38`), o dar a los campos dentro de hojas fondo `surface-dark` (donde sí cumple). Añadir el par «`field-border` / `surface-lifted`» a la tabla de Colors en ambos modos.

### [high] H-7 — El anillo de foco no se ve sobre el Toast
- **Dónde:** `DESIGN.md` § Components → Anillo de foco y Toast; `EXPERIENCE.md` § Component Patterns → Toast («Deshacer»).
- **Problema:** el anillo `accent` sobre `toast-bg` da 3.04:1 en claro (límite) y **1.86:1 en oscuro** (`#C4A6FF` sobre `#F6F2FF`). La acción más sensible al tiempo de la app («Deshacer» en 5 s) es justo la que tiene el foco invisible para quien usa teclado. Falla 1.4.11 y 2.4.7 en la práctica.
- **Arreglo:** token `focus-ring-on-inverse`: en el Toast claro usar `{colors.primary}` (`#FFCB2E` sobre `#1D1729` = 11.46:1); en el Toast oscuro usar `{colors.accent}` claro `#7B3FE4` (5.19:1 sobre `#F6F2FF`). Regla general en § Components: «el anillo de foco debe dar ≥ 3:1 contra el color sobre el que se dibuja (el de la separación de 2 px); en superficies invertidas se usa `focus-ring-on-inverse`».

### [medium] M-1 — Texto de éxito sobre Aviso en línea no llega a 4.5:1
- **Dónde:** `DESIGN.md` § Colors (`success #1E7F4F`) + Aviso en línea (`surface-raised #F1EDFA`).
- **Problema:** 4.34:1 en claro. Si un Aviso en línea muestra un mensaje en `success` (p. ej. «Tus cambios se subieron»), falla 1.4.3. La regla actual dice «sobre `surface`», pero los Avisos usan `surface-raised`.
- **Arreglo:** oscurecer `success` a `#1A7346` (5.09:1 sobre `#F1EDFA`, 5.71:1 sobre `#FFFCF2`) o prohibir explícitamente texto `success`/`warning`/`error` sobre `surface-raised` y usar `ink` + ícono de estado.

### [medium] M-2 — Texto con opacidad en los conteos de los chips
- **Dónde:** maquetas `key-biblioteca.html`, `key-leyendo.html` (`.fchip b{opacity:.85}`); la espina no lo prohíbe.
- **Problema:** el conteo del chip seleccionado queda en 3.80:1 (14 px) en claro: falla 1.4.3. El sin seleccionar queda en 4.63:1, al límite.
- **Arreglo:** añadir a `DESIGN.md` § Colors: «Nunca bajar la opacidad de un texto; la jerarquía se hace con `ink` / `ink-secondary`». Conteo en el mismo color del chip.

### [medium] M-3 — Gráfica de Estadísticas: «hoy» solo por color y sin alternativa accesible
- **Dónde:** `key-leyendo.html` (`.bar.today span{color:var(--acc)}`, `aria-label` sobre un `div` sin rol); `DESIGN.md` § Tarjeta de estadística.
- **Problema:** el día de hoy se marca solo con color (1.4.1). El `aria-label` en un `div` genérico no lo expone ningún lector de pantalla (ARIA lo prohíbe en `generic`), y además solo nombra 3 de 7 días. Las etiquetas «L M M J V S D» repiten «M» (martes/miércoles) y un lector las deletrea.
- **Arreglo:** marcar hoy también con forma (punto bajo la barra o etiqueta «Hoy»); usar «Lu Ma Mi Ju Vi Sá Do» o «L M X J V S D». Exponer la gráfica como imagen con resumen completo (`role="img"` / `accessibilityRole="image"` con «Minutos por día esta semana: lunes 20, martes 35, miércoles (hoy) 30, jueves a domingo 0») o como lista oculta; en web, ofrecer la tabla de datos.

### [low] L-1 — La pista de progreso no se distingue de la tarjeta
- **Dónde:** Barra de progreso dentro de Tarjeta de libro, Ficha, Metas; barras de la gráfica.
- **Problema:** pista `surface-raised` vs `surface` = 1.12 / 1.16: no se ve dónde termina el 100 %, así que la longitud del relleno no se puede juzgar. Mitigado porque siempre hay valor en texto; las barras de días en 0 son invisibles.
- **Arreglo:** borde de 1 px `{colors.field-border}` en la pista, o pista en un tono que dé ≥ 3:1 contra `surface` en ambos modos. En la gráfica, mostrar «0» o una marca base en días vacíos.

### [low] L-6 — El anillo del Temporizador contradice la regla del amarillo
- **Dónde:** `DESIGN.md` § Temporizador vs § Do's and Don'ts («Amarillo como … borde sobre fondo claro»).
- **Problema:** el avance del anillo es trazo amarillo sobre pista clara (1.32:1) y fondo blanco (1.52:1). La espina lo justifica como redundante; es aceptable para 1.4.11, pero el Don't queda contradicho y quien lo implemente no sabrá qué regla gana.
- **Arreglo:** añadir la excepción explícita al Don't («salvo el anillo del Temporizador, redundante con las cifras») o, mejor, en claro usar avance `{colors.accent}` (4.96:1 sobre la pista) y reservar el amarillo para la noche.

---

## 2. Significado por color, Estado y Racha

- Chips de Estado: correctos (texto + color). El Selector marca el actual con check y borde de 2 px. Sin hallazgo.
- Racha: el número va en texto. Ver L-10 por su semántica.
- Pestaña activa: ver H-1. Día de hoy en la gráfica: ver M-3.

---

## 3. Tamaño de texto hasta 200 % (y más)

### [high] H-3 — Las etiquetas de la barra inferior no caben, ni en dos líneas
- **Dónde:** `EXPERIENCE.md` § Accessibility Floor («la barra inferior conserva ícono + etiqueta en hasta dos líneas»); `DESIGN.md` § Barra inferior; maquetas (`.tl{white-space:nowrap}`).
- **Problema:** «Biblioteca» y «Descubrir» son una sola palabra: no se pueden partir en dos líneas. Cada columna mide ≈ 67 px en un teléfono de 360 px (≈ 60 px en uno de 320 pt). A 13 px, «Biblioteca» en Varela Round ocupa ≈ 70 px (estimado con ancho medio ≈ 0.55 em): ya está al límite al 100 %. A 200 % (26 px) ocupa ≈ 140 px, más del doble de la columna. La promesa de la espina no se puede cumplir; el resultado real sería corte, solapamiento o desbordamiento.
- **Arreglo:** definir el comportamiento real: (a) en iOS, limitar la escala de las etiquetas de la barra (`maxFontSizeMultiplier` ≈ 1.3) y mostrar el **Large Content Viewer** al mantener pulsado (el patrón del sistema para barras de pestañas); (b) en Android, el mismo límite más una etiqueta emergente al mantener pulsado; (c) en web con zoom, a partir de un ancho mínimo por pestaña, pasar a solo ícono con `aria-label` + nombre visible al enfocar, o al riel lateral. Medir con la fuente real en 320, 360 y 390 px de ancho y documentar los cortes.

### [high] H-4 — No hay reglas por componente para letra grande; varios desbordan
- **Dónde:** `EXPERIENCE.md` § Accessibility Floor; maquetas: `.top` (wordmark + Chip de Racha, `nowrap`), `.tiles.three .fig{white-space:nowrap}`, `.timer` 56 px dentro de un anillo de 236 px, `.ses-btns{position:absolute}`.
- **Problema:**
  - iOS Dynamic Type con tamaños de accesibilidad llega a AX5 (≈ 310 % para `body`: 17 → 53 pt) y Android 14 escala hasta 200 % de forma no lineal; la espina solo habla de «hasta 200 %».
  - Fila de cabecera: «Racha de 5 días» a 28 px (≈ 200 px) + wordmark a 52 px (≈ 130 px) no caben en 320 px útiles.
  - Tres Tarjetas de estadística en fila: cada cifra tiene ≈ 76 px útiles; «1 h 25» a 40 px no cabe y no puede saltar de línea.
  - Temporizador: «18:24» a 112 px mide ≈ 300 px y el hueco del anillo ≈ 200 px.
  - Sesión/Resumen: los botones posicionados en absoluto taparían el campo de página y la Racha al crecer el texto.
- **Arreglo:** añadir una tabla «Letra grande» en `EXPERIENCE.md` § Accessibility Floor, por componente: cabecera de Leyendo → el Chip de Racha baja a su propia línea; Tarjetas de estadística → una columna desde 130 %; cifras del Temporizador → `maxFontSizeMultiplier` ≈ 1.5 (ya son grandes, 1.4.4 se cumple) y el anillo crece o las cifras salen debajo; botones de Sesión → en el flujo del documento, apilados verticalmente desde 150 %; definir qué se hace de 200 % a AX5 (todo sigue creciendo salvo los componentes con tope listados). Probar en iPhone SE (375 pt) con AX3 y en Android 360 dp con 200 %.

### [medium] M-13 — La tira de Chips de filtro esconde Estados
- **Dónde:** `key-biblioteca.html`, `key-leyendo.html` (`.chips{overflow:hidden; mask-image}`); `EXPERIENCE.md` § Chip de filtro.
- **Problema:** con 7 chips («Todos», cinco Estados, «Prestado»), «Leído», «Abandonado» y «Prestado» quedan fuera de la vista con un degradado; desplazar horizontalmente es poco descubrible para adultos mayores, y a 200 % solo se ve uno o dos chips. En la maqueta el contenedor ni siquiera desplaza.
- **Arreglo:** chips en varias líneas (`flex-wrap`) cuando el texto supera 130 % o el ancho no alcanza; si se mantiene desplazamiento horizontal, que sea desplazable con teclado (el chip enfocado entra en la vista) y anunciar «7 filtros».

### [medium] M-14 — Títulos de libro cortados a 2 líneas en filas
- **Dónde:** `DESIGN.md` § Typography («en filas se permiten 2 líneas y luego elipsis»).
- **Problema:** a 200 %, «Un lugar soleado para gente sombría» queda en «Un lugar soleado…». Para un adulto mayor que justo agrandó la letra para leer el título, la elipsis le quita la información (1.4.4 / 1.4.10 piden no perder contenido).
- **Arreglo:** sin límite de líneas cuando la escala de texto ≥ 150 % (la fila crece en alto, como ya dice la espina); con menos escala, 3 líneas. El nombre accesible de la fila siempre lleva el título completo.

### [medium] M-19 — El buscador solo tiene placeholder como etiqueta
- **Dónde:** `DESIGN.md` § Buscador; `key-biblioteca.html` (`<label class="search">` sin `input`, texto con `text-overflow:ellipsis`).
- **Problema:** contradice la regla propia («Etiqueta visible siempre, no solo placeholder»). El placeholder desaparece al escribir y a 200 % queda cortado («Buscar por títul…»).
- **Arreglo:** nombre accesible explícito («Buscar en tu Biblioteca»), placeholder que puede hacer salto de línea o acortarse a «Título, autor o ISBN», y un texto de ayuda debajo si hace falta. El botón de borrar con etiqueta «Borrar búsqueda» y ≥ 48 px.

---

## 4. Áreas táctiles

### [high] H-2 — Varios controles quedan por debajo del mínimo que la propia espina fija
- **Dónde:** `EXPERIENCE.md` § Accessibility Floor («`{spacing.target-min}` 48 en todas las plataformas») vs `DESIGN.md` § Components y maquetas.
- **Problema:** (alto real calculado de la maqueta)
  - Chip de Estado en la Ficha (es botón: abre el Selector): 14 px × 1.2 + 10 px ≈ **27 px**.
  - Chip de Racha (es botón: desplaza a Estadísticas): ≈ **31 px**.
  - Chips de filtro y Chip de Lista: **36 px** (`minHeight: 36px`).
  - Enlace de autor en la Ficha: **32 px** (`min-height:32px`), aunque la espina pide ≥ 48 para enlaces.
  - Estrellas de Calificación: **28 px** cada una, contiguas.
  Pasan el mínimo de WCAG 2.5.8 (24 px), pero no los 44 pt de iOS, los 48 dp de Android ni la regla propia; para adultos mayores con temblor, son los controles más difíciles de acertar.
- **Arreglo:** mantener el tamaño visual pero ampliar el área táctil a 48 × 48 (`hitSlop` en RN, `::before` invisible en web) para Chip de Estado, Racha, filtros y Lista; enlace de autor con `min-height: 48px`; estrellas a 40 px visibles con área de 48 y 0 px de hueco tocable entre ellas. Escribir en `DESIGN.md` qué componentes usan «área ampliada». Para la Calificación, además: `accessibilityRole="adjustable"` con subir/bajar (VoiceOver/TalkBack) y flechas en web, valor «3 de 5 estrellas».

---

## 5. Teclado, foco y orden (web)

### [high] H-5 — Flechas en el Selector de Estado guardarían y cerrarían la hoja
- **Dónde:** `EXPERIENCE.md` § Interaction Primitives («flechas mueven la selección … dentro del Selector de Estado») + § Selector de Estado («un toque guarda y cierra»); `key-ficha.html` (`role="radiogroup"`, `aria-checked` en `span` sin `role="radio"`).
- **Problema:** con semántica de grupo de radio, la flecha *selecciona*; si seleccionar guarda y cierra, pasar de «Leyendo» a «Leído» con el teclado guarda «Abandonado» por el camino (o el primer vecino), cierra la hoja y lanza un Toast. Cambio de contexto al operar un control: falla 3.2.2, y UJ-1 paso 7 no se puede completar bien con teclado. VoiceOver/TalkBack anunciarían «botón de radio» con un comportamiento que no es de radio.
- **Arreglo:** modelar el Selector como **lista de botones** (`role="button"` + `aria-pressed` o `accessibilityState.selected` en el actual) con foco itinerante: flechas mueven *solo el foco*, Enter/Espacio guarda y cierra. Quitar «flechas mueven la selección dentro del Selector de Estado» de la espina y dejarlo para los Chips de filtro (donde filtrar al mover sí es aceptable). Añadir `aria-modal="true"` a la hoja.

### [medium] M-7 — La barra inferior fija, el botón Agregar y el Toast pueden tapar el foco
- **Dónde:** `EXPERIENCE.md` § Barra inferior y Toast; `DESIGN.md` § Botón Agregar (elevado 34 px sobre la barra).
- **Problema:** WCAG 2.2 · 2.4.11 (Focus Not Obscured, AA): al tabular por una lista larga en web, el elemento enfocado puede quedar debajo de la barra fija, del círculo de Agregar que sobresale o del Toast, y más a 200 %.
- **Arreglo:** en web, `scroll-padding-bottom` igual a alto de barra + saliente de Agregar + Toast visible; el Toast no se coloca sobre el elemento enfocado (se desplaza o se ubica arriba si hace falta). Documentarlo en § Responsive & Platform.

### [medium] M-8 — Hojas: falta salida accesible en móvil
- **Dónde:** `EXPERIENCE.md` § Hoja («se cierra deslizando abajo, tocando fuera o con Esc»).
- **Problema:** con VoiceOver/TalkBack, «tocar fuera» no es un elemento alcanzable y arrastrar no está disponible. 2.5.7 (Dragging Movements, AA) se cumple a medias con «tocar fuera», pero no hay salida explícita para lectores de pantalla.
- **Arreglo:** botón visible «Cerrar» (≥ 48) en toda hoja; `accessibilityViewIsModal` + `onAccessibilityEscape` (gesto Z de VoiceOver) en iOS; botón atrás en Android cierra la hoja; foco al título de la hoja al abrir (ya pedido: devolverlo al origen al cerrar).

---

## 6. Lectores de pantalla y anuncios

### [high] H-6 — «Deshacer» en 5 s es inalcanzable para muchos (2.2.1)
- **Dónde:** `EXPERIENCE.md` § Selector de Estado y § Toast («4 s, o 5 s si trae Deshacer»); aviso de «Prestado oculto» solo en el Toast.
- **Problema:** el Toast con acción es un límite de tiempo (2.2.1, nivel A). Con lector de pantalla, el anuncio de `role="status"` ya consume parte de los 5 s, y llegar al botón (al final del árbol, sobre la barra) toma más. Con teclado, el foco no está en el Toast. Un adulto mayor lee más despacio. Además, el aviso de que la marca Prestado quedó oculta vive solo en un Toast efímero: información importante que se pierde.
- **Arreglo:** (a) el Toast con «Deshacer» no se oculta mientras tenga foco o puntero encima, ni mientras haya un lector de pantalla activo (en ese caso dura ≥ 10 s o hasta cerrarlo); en Android, respetar `AccessibilityManager.getRecommendedTimeoutMillis` («Tiempo para actuar»); (b) el anuncio dice la acción: «Guardado en Tengo. Deshacer disponible.»; (c) atajo de teclado documentado (p. ej. Ctrl/Cmd+Z mientras el Toast es visible); (d) que deshacer no dependa solo del Toast: el Selector de Estado permite volver al Estado anterior y la Ficha muestra «Prestado a … (oculto en este Estado)» de forma persistente.

### [medium] M-6 — Faltan mensajes de estado para cambios que no mueven el foco (4.1.3)
- **Dónde:** `EXPERIENCE.md` § Chip de filtro («el conteo se actualiza en vivo»), § Buscador, § State Patterns (Sin conexión, Solo con conexión).
- **Problema:** al filtrar o buscar, el lector de pantalla no sabe cuántos resultados hay; al perder o recuperar conexión, el Toast único se anuncia, pero en web sin modo sin conexión las acciones se deshabilitan en silencio.
- **Arreglo:** región `polite` (o `announceForAccessibility`) con «14 Libros en Quiero», «8 resultados para "García"», «Sin conexión: no puedes guardar cambios ahora», «Conexión recuperada». Etiquetas de chips como «Quiero, 14 Libros».

### [medium] M-9 — Leyendo no tiene título de pantalla
- **Dónde:** `key-leyendo.html` (el `h1` es el título del libro; «Lo que estoy leyendo» es un `p`; el wordmark es un `span` con `aria-label`); `EXPERIENCE.md` § Accessibility Floor («Cambiar de pestaña anuncia la pantalla»).
- **Problema:** al llegar por la pestaña, el lector anuncia «El olvido que seremos, encabezado» y no «Leyendo». La navegación por encabezados (rotor de VoiceOver, H en NVDA) no encuentra la pantalla. 2.4.6 / 1.3.1. En web falta además `document.title` por ruta (2.4.2).
- **Arreglo:** encabezado de nivel 1 «Leyendo» (puede ser visualmente oculto junto al wordmark) y el título del libro como nivel 2; el texto de sección «Lo que estás leyendo» (tuteo, como manda Voice and Tone) como encabezado. `document.title` = «Leyendo · Readi», «Biblioteca · Readi», «El olvido que seremos · Readi», etc.

### [medium] M-10 — Etiquetas ambiguas o incompletas en Descubrir y enlaces externos
- **Dónde:** `key-descubrir.html` (varios botones `aria-label="Guardar en Quiero"`; filas de eventos `a.ev` sin aviso de salida); `EXPERIENCE.md` § Enlace.
- **Problema:** en la lista de botones del lector aparecen varios «Guardar en Quiero» indistinguibles (2.4.6, 2.4.4). Los eventos de Librerías abren fuera de la app, pero solo un ícono lo indica.
- **Arreglo:** «Guardar Los nombres de Feliza en Quiero» (empezando por la palabra visible no es obligatorio, pero debe contenerla). Filas de eventos: «Lerner, Bogotá: Club de lectura…, sábado 17 de enero, 4 p. m., abre en el navegador». Ranking: «Puesto 1, La perra, Pilar Quintana, guardado por 1.240 lectores este mes».

### [low] L-2 — Temporizador: anuncios y abreviaturas
- **Dónde:** `EXPERIENCE.md` § Temporizador y § Accessibility Floor; `key-sesion.html` (`role="timer"` con `aria-label` fijo).
- **Problema:** la espina pide anunciar al pausar y al terminar, pero no dice cómo; `role="timer"` no anuncia nada por sí mismo (bien) y el `aria-label` debe actualizarse para quien enfoque el elemento. Las cifras «1 h 25» de las Tarjetas de estadística se leen «uno hache veinticinco». La Live Activity (FR-21) no tiene especificación accesible.
- **Arreglo:** `announceForAccessibility("Sesión en pausa: 18 minutos")` / «Sesión terminada: 30 minutos»; el botón alterna nombre «Pausar» ↔ «Reanudar» y se anuncia; anuncio opcional al cumplir la Meta del día. Etiquetas accesibles en palabras («1 hora 25 minutos»). Live Activity con etiqueta «Leyendo El olvido que seremos, 18 minutos».

### [low] L-7 — Wordmark con `aria-label` que no se expone
- **Dónde:** maquetas (`<span class="wordmark" aria-label="Readi">`); `EXPERIENCE.md` § Wordmark.
- **Problema:** `aria-label` en un `span` genérico se ignora; el lector lee «Read» + «i» por separado o nada coherente. «Readi» con voz española suena «re-a-di».
- **Arreglo:** `role="img"` + `aria-label="Readi"` en web; en RN, `accessible` + `accessibilityLabel` en el contenedor. Decidir la pronunciación de marca (si es «ready», considerar etiqueta fonética o aceptarlo).

### [low] L-10 — El Chip de Racha no parece botón
- **Dónde:** `EXPERIENCE.md` § Chip de Racha («Toca → se desplaza a Estadísticas»).
- **Problema:** visualmente es una insignia; nada indica que se puede tocar, y sin rol de botón el lector no lo ofrece.
- **Arreglo:** rol botón, etiqueta «Racha de 5 días. Ver Estadísticas»; o quitarle la acción (las Estadísticas ya están debajo en la misma pantalla).

---

## 7. Movimiento

### [low] L-3 — «Reducir movimiento» no cubre todo
- **Dónde:** `EXPERIENCE.md` § Accessibility Floor → Movimiento reducido.
- **Problema:** cubre resplandores, Racha y Esqueleto, pero no el desplazamiento suave del Chip de Racha a Estadísticas, la entrada deslizante del Toast y de las hojas, ni el avance animado del anillo y las barras.
- **Arreglo:** con `AccessibilityInfo.isReduceMotionEnabled` / `prefers-reduced-motion`: desplazamiento instantáneo, Toast y hojas aparecen con fundido corto (≤ 100 ms) o sin animación, anillo y barras sin interpolar. Cambiar «fundido instantáneo» por una regla medible.

---

## 8. Legibilidad para adultos mayores y tipografía

### [medium] M-11 — 13 px lleva información importante
- **Dónde:** `DESIGN.md` § Typography (`label` 13 px) usado para «Página X de Y · N %», autor · año en filas, etiquetas de Tarjetas de estadística, etiquetas de campos («¿En qué página quedaste?»), etiquetas de la barra.
- **Problema:** cumple WCAG (no hay mínimo), pero para lectores mayores 13 px con `ink-secondary` es el texto más difícil de la app, y justo es el que dice el progreso y el autor.
- **Arreglo:** `label` solo para la barra inferior y marcas secundarias; autor en filas, progreso y etiquetas de campo en `{typography.meta}` 15 px como mínimo. Probar con usuarios de 60+ años a 100 % sin agrandar.

### [medium] M-12 — Varela Round ignora «Texto en negrita» del sistema
- **Dónde:** `DESIGN.md` § Typography («Varela Round (400, un único peso)», «Sin negrita en la interfaz»).
- **Problema:** iOS («Texto en negrita») y Android 12+ («Texto en negrita») son ajustes muy usados por adultos mayores y personas con baja visión. Con una fuente de un solo peso, el ajuste no hace nada o el sistema la engruesa artificialmente (lo que la espina prohíbe en web). Tampoco hay forma de enfatizar «Guardado en **Quiero**» como pide el Toast.
- **Arreglo:** detectar el ajuste (`AccessibilityInfo.isBoldTextEnabled` en iOS; `fontWeightAdjustment` en Android; en web no aplica) y cambiar la interfaz a una redondeada con pesos (p. ej. Nunito 400/700, también OFL) o a la del sistema; o elegir desde ya una redondeada con pesos. Reemplazar la negrita del Toast por color o comillas.

### Longitud de línea e interlineado
- `column-max` 480 px a 17 px ≈ 60–65 caracteres por línea y `body` 1.45: correcto. Sin hallazgo. Recordar que 1.4.12 exige que no se corte texto si el usuario aumenta interlineado/espaciado: evitar alturas fijas en tarjetas, chips y celdas de estadística (ver H-4).

---

## 9. Idioma

- C-1 cubre el `lang` del documento web.

### [low] L-4 — Idioma de partes y abreviaturas
- **Dónde:** títulos de libro del Catálogo e importados de Goodreads; abreviaturas «L M M J…», «h», «p. m.».
- **Problema:** un título en inglés («The Remains of the Day») se lee con fonética española (3.1.2). Abreviaturas se deletrean.
- **Arreglo:** si el Catálogo trae idioma del libro, aplicarlo (`lang` en web, `accessibilityLanguage` en iOS); etiquetas accesibles sin abreviaturas.

---

## 10. Plataforma y avisos web

### [high] H-8 — La app está bloqueada en vertical
- **Dónde:** `app.json` (`"orientation": "portrait"`); `EXPERIENCE.md` § Responsive & Platform describe iPad y pantallas anchas.
- **Problema:** 1.3.4 (Orientación, AA): quien tiene el iPad o el teléfono montado en horizontal (soporte de silla de ruedas, atril, adultos mayores con tablet en base) no puede usar la app. Además contradice el diseño para iPad.
- **Arreglo:** permitir ambas orientaciones (al menos en iPad y Android tablet), y especificar en § Responsive & Platform el layout horizontal del teléfono (como mínimo, una columna centrada). Si el Escáner necesita vertical, limitar solo esa pantalla.

### [medium] M-15 — Aviso «solo con conexión» demasiado discreto para lo que implica
- **Dónde:** `EXPERIENCE.md` § State Patterns → Solo con conexión (web); § Componentes → Botón primario («Deshabilitado … el motivo se dice en texto cerca»).
- **Problema:** el aviso aparece en Perfil y una vez por sesión en Leyendo; si se pierde la conexión, las acciones de escritura quedan deshabilitadas. Los botones deshabilitados nativos no reciben foco: un usuario de teclado o lector de pantalla no los encuentra ni oye el motivo. El cambio de conectividad no se anuncia (ver M-6).
- **Arreglo:** usar `aria-disabled="true"` (enfocable) con `aria-describedby` al motivo; anunciar el cambio de conectividad en región `polite`; el Aviso en línea al inicio del contenido de cada pantalla afectada y en el orden de foco (no solo visual).

### [low] L-5 — Pantalla «La app ya está abierta en otra pestaña»
- **Dónde:** `EXPERIENCE.md` § Pestaña bloqueada.
- **Problema:** sin especificar foco ni título: el lector puede quedarse en silencio o leer la pantalla anterior; «Recargar» no explica que primero hay que cerrar la otra pestaña.
- **Arreglo:** `document.title` = «Readi ya está abierta en otra pestaña»; foco al encabezado al montar; texto: «Cierra la otra pestaña y toca Recargar».

---

## 11. Maquetas como referencia de semántica

### [low] L-8 — Las maquetas no sirven como referencia de roles
- **Dónde:** las cinco maquetas `key-*.html`.
- **Problema:** `<a>` sin `href` (no enfocables), `span role="button"` sin `tabindex`, `aria-checked` en `span` sin rol, `role="radiogroup"` sin radios, filas de libro como `div` sin acción, `aria-label` en `div` genérico. Quien construya copiando la maqueta heredará los errores.
- **Arreglo:** añadir en `EXPERIENCE.md` § Accessibility Floor una tabla de rol/nombre/estado por componente (Fila de libro = botón con nombre combinado + acciones accesibles; Chip de Estado de la Ficha = botón; Chip de filtro = radio en grupo; Selector = botones con `selected`; Toast = `status`; Temporizador = texto con anuncios). Nota en cada maqueta: «semántica no normativa».

### [low] L-9 — Portadas: texto pequeño y redundante
- **Dónde:** maquetas (`.cover .ca` 11 px); `DESIGN.md` § Portada (portada de texto sin imagen).
- **Problema:** el texto de la portada repite título y autor y, si escala, se recorta dentro de una caja fija; si no se oculta, el lector lo lee dos veces.
- **Arreglo:** portadas `accessibilityElementsHidden` / `aria-hidden` (el título está al lado); el texto de la portada de respaldo no escala con la letra del sistema (es imagen), y nunca es la única vía para conocer el título.

---

## Prioridad sugerida

1. C-1 (`lang`) — una línea de código, efecto en toda la web.
2. H-5, H-6 — afectan UJ-1 y la confianza en cambios de Estado.
3. H-1, H-2, H-3, H-4 — redefinir barra inferior, áreas táctiles y reglas de letra grande antes de construir las pantallas.
4. H-7, H-9, M-1, M-2 — ajustes de tokens; añadir a la tabla de Colors los pares que faltan (campo en hoja, foco en Toast, éxito en Aviso, pestaña activa).
5. H-8 y el resto de medium.
