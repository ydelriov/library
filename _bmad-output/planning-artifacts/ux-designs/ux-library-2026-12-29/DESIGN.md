---
name: Readi
description: App de biblioteca personal y registro de lectura para lectores de Colombia (iPhone, Android y web). Personalidad «Nocturno · Luz de lámpara» con paleta «Sol y ciruela», Literata + Varela Round y formas «Burbuja».
status: draft
created: 2026-12-29
updated: 2026-12-30
sources:
  - _bmad-output/planning-artifacts/prds/prd-library-2026-10-22/prd.md
  - _bmad-output/planning-artifacts/architecture/architecture-library-2026-12-15/ARCHITECTURE-SPINE.md
  - _bmad-output/planning-artifacts/epics.md
colors:
  # Modo claro (día). Cada token tiene su par «-dark» (noche). La app sigue el ajuste del sistema.
  background: '#FFFFFF'
  surface: '#FFFCF2'
  surface-raised: '#F1EDFA'
  surface-lifted: '#FFFFFF'
  ink: '#1D1729'
  ink-secondary: '#5E5770'
  primary: '#FFCB2E'
  on-primary: '#1D1729'
  accent: '#7B3FE4'
  accent-tint: '#F1E9FE'
  racha: '#7B3FE4'
  on-racha: '#FFFFFF'
  wordmark-i: '#7B3FE4'
  success: '#1E7F4F'
  warning: '#8A5A00'
  error: '#C4262E'
  border: '#EEE6D2'
  field-border: '#8A829C'
  tab-bar-bg: '#FFFFFF'
  toast-bg: '#1D1729'
  toast-text: '#FFFFFF'
  toast-icon: '#FFCB2E'
  estado-quiero: '#6B2FD6'
  estado-quiero-bg: '#F1E9FE'
  estado-tengo: '#0B6680'
  estado-tengo-bg: '#E2F3F8'
  estado-leyendo: '#7A4E00'
  estado-leyendo-bg: '#FFF0BF'
  estado-leido: '#1B7347'
  estado-leido-bg: '#E2F5E9'
  estado-abandonado: '#9A3550'
  estado-abandonado-bg: '#FBE7EC'
  # Modo oscuro (noche · Nocturno)
  background-dark: '#15112A'
  surface-dark: '#201A38'
  surface-raised-dark: '#2C2547'
  surface-lifted-dark: '#342C55'
  ink-dark: '#F6F2FF'
  ink-secondary-dark: '#ADA5C9'
  primary-dark: '#FFD54A'
  on-primary-dark: '#15112A'
  accent-dark: '#C4A6FF'
  accent-tint-dark: '#342B50'
  racha-dark: '#A685FF'
  on-racha-dark: '#15112A'
  wordmark-i-dark: '#FFD54A'
  success-dark: '#7FD4A6'
  warning-dark: '#FFD66B'
  error-dark: '#FF9494'
  border-dark: '#3A3259'
  field-border-dark: '#7A7199'
  tab-bar-bg-dark: '#201A38'
  toast-bg-dark: '#F6F2FF'
  toast-text-dark: '#1D1729'
  toast-icon-dark: '#7B3FE4'
  estado-quiero-dark: '#C4A6FF'
  estado-quiero-bg-dark: '#342B50'
  estado-tengo-dark: '#8ED6EC'
  estado-tengo-bg-dark: '#1B3345'
  estado-leyendo-dark: '#FFD66B'
  estado-leyendo-bg-dark: '#3A3020'
  estado-leido-dark: '#7FD4A6'
  estado-leido-bg-dark: '#1B3A2F'
  estado-abandonado-dark: '#F5A3B7'
  estado-abandonado-bg-dark: '#41243A'
  # Resplandores: solo decorativos y solo en modo oscuro (8 dígitos = con alfa).
  glow-primary-dark: '#FFD54A44'
  glow-add-dark: '#FFD54A55'
  glow-racha-dark: '#A685FF44'
typography:
  # Tamaños base al 100 %; todos escalan con el tamaño de letra del sistema (Dynamic Type / escala de fuente de Android / zoom del navegador).
  wordmark:
    fontFamily: Literata
    fontSize: 26px
    fontWeight: '700'
    lineHeight: '1.1'
    letterSpacing: -0.01em
  headline-lg:
    fontFamily: Literata
    fontSize: 32px
    fontWeight: '600'
    lineHeight: '1.15'
  headline:
    fontFamily: Literata
    fontSize: 24px
    fontWeight: '600'
    lineHeight: '1.2'
  book-title:
    fontFamily: Literata
    fontSize: 20px
    fontWeight: '600'
    lineHeight: '1.2'
  book-title-sm:
    fontFamily: Literata
    fontSize: 17px
    fontWeight: '600'
    lineHeight: '1.2'
  title:
    fontFamily: Varela Round
    fontSize: 20px
    fontWeight: '400'
    lineHeight: '1.25'
  body:
    fontFamily: Varela Round
    fontSize: 17px
    fontWeight: '400'
    lineHeight: '1.45'
  body-sm:
    fontFamily: Varela Round
    fontSize: 16px
    fontWeight: '400'
    lineHeight: '1.45'
  meta:
    fontFamily: Varela Round
    fontSize: 15px
    fontWeight: '400'
    lineHeight: '1.4'
  button:
    fontFamily: Varela Round
    fontSize: 16px
    fontWeight: '400'
    lineHeight: '1.2'
  chip:
    fontFamily: Varela Round
    fontSize: 14px
    fontWeight: '400'
    lineHeight: '1.2'
  label:
    fontFamily: Varela Round
    fontSize: 13px
    fontWeight: '400'
    lineHeight: '1.3'
    letterSpacing: 0.02em
  timer:
    fontFamily: Varela Round
    fontSize: 56px
    fontWeight: '400'
    lineHeight: '1.0'
rounded:
  cover-sm: 8px
  cover: 14px
  card: 24px
  tab-bar: 28px
  full: 9999px
spacing:
  '1': 4px
  '2': 8px
  '3': 12px
  '4': 16px
  '5': 20px
  '6': 24px
  '7': 32px
  '8': 48px
  card-padding: 14px
  card-gap: 14px
  screen-margin: 20px
  target-min: 48px
  column-max: 480px
components:
  button-primary:
    background: '{colors.primary}'
    foreground: '{colors.on-primary}'
    typography: '{typography.button}'
    radius: '{rounded.full}'
    minHeight: '{spacing.target-min}'
    paddingX: '{spacing.5}'
  button-secondary:
    background: '{colors.accent-tint}'
    foreground: '{colors.accent}'
    typography: '{typography.button}'
    radius: '{rounded.full}'
    minHeight: '{spacing.target-min}'
    paddingX: '{spacing.5}'
  link:
    foreground: '{colors.accent}'
    typography: '{typography.body-sm}'
    decoration: underline
  chip-estado:
    typography: '{typography.chip}'
    radius: '{rounded.full}'
    paddingX: '{spacing.3}'
    paddingY: 5px
  chip-racha:
    background: '{colors.racha}'
    foreground: '{colors.on-racha}'
    typography: '{typography.chip}'
    radius: '{rounded.full}'
    padding: '7px 16px 7px 12px'
  chip-filtro:
    background: '{colors.surface}'
    foreground: '{colors.ink-secondary}'
    border: '1.5px {colors.field-border}'
    typography: '{typography.chip}'
    radius: '{rounded.full}'
    minHeight: 36px
  book-card:
    background: '{colors.surface}'
    border: '1px {colors.border}'
    radius: '{rounded.card}'
    padding: '{spacing.card-padding}'
    gap: '{spacing.card-gap}'
    titleTypography: '{typography.book-title}'
  book-row:
    background: '{colors.surface}'
    border: '1px {colors.border}'
    radius: '{rounded.card}'
    padding: '10px 12px'
    titleTypography: '{typography.book-title-sm}'
  cover:
    radius: '{rounded.cover}'
    size-card: '92px x 138px'
    size-hero: '156px x 232px'
  cover-mini:
    radius: '{rounded.cover-sm}'
    size: '40px x 60px'
  progress-bar:
    track: '{colors.surface-raised}'
    fill: '{colors.accent}'
    height: 10px
    radius: '{rounded.full}'
  search-field:
    background: '{colors.surface}'
    border: '1.5px {colors.field-border}'
    placeholder: '{colors.ink-secondary}'
    radius: '{rounded.full}'
    minHeight: '{spacing.target-min}'
    paddingX: 18px
  text-field:
    background: '{colors.surface}'
    border: '1.5px {colors.field-border}'
    radius: '{rounded.card}'
    minHeight: '{spacing.target-min}'
  tab-bar:
    background: '{colors.tab-bar-bg}'
    border: '1px {colors.border}'
    radius: '{rounded.tab-bar}'
    inactive: '{colors.ink-secondary}'
    active: '{colors.accent}'
    activePill: '{colors.accent-tint}'
    activePillSize: '52px x 30px'
    labelTypography: '{typography.label}'
  add-button:
    background: '{colors.primary}'
    foreground: '{colors.on-primary}'
    size: 60px
    radius: '{rounded.full}'
    lift: -34px
    ring: '4px {colors.tab-bar-bg}'
  toast:
    background: '{colors.toast-bg}'
    foreground: '{colors.toast-text}'
    icon: '{colors.toast-icon}'
    radius: '{rounded.full}'
    padding: '12px 20px'
    typography: '{typography.meta}'
  sheet:
    background: '{colors.surface-lifted}'
    radius: '{rounded.card}'
  notice-banner:
    background: '{colors.surface-raised}'
    foreground: '{colors.ink}'
    radius: '{rounded.card}'
    typography: '{typography.body-sm}'
  rating-stars:
    filled: '{colors.accent}'
    empty: '{colors.ink-secondary}'
    size: 28px
  timer-ring:
    track: '{colors.surface-raised}'
    fill: '{colors.primary}'
    numerals: '{typography.timer}'
  store-row:
    background: '{colors.surface}'
    border: '1px {colors.border}'
    radius: '{rounded.card}'
    label: '{typography.body}'
  wordmark:
    typography: '{typography.wordmark}'
    foreground: '{colors.ink}'
    accentLetter: '{colors.wordmark-i}'
  focus-ring:
    color: '{colors.accent}'
    width: 3px
    offset: 2px
---

# Readi — Design Spine

> Contrato visual. Ganan las espinas sobre cualquier maqueta de `.working/`; los archivos enlazados ilustran, no mandan. El comportamiento vive en [`EXPERIENCE.md`](EXPERIENCE.md).

## Brand & Style

Readi es una estantería tranquila con una lámpara encendida. Nace para el momento real de uso —leer antes de dormir, hojear en una librería— y para lectores de todas las edades en Colombia. Debe sentirse moderna, actual y hecha para lectores: invita a entrar, no presiona. No es una red social ni una tienda.

La personalidad es la dirección **«Nocturno · Luz de lámpara»** ([`.working/direction-nocturno.html`](.working/direction-nocturno.html)): de noche, un fondo morado profundo donde el amarillo se enciende como una lámpara de mesa; de día, la misma personalidad en un modo claro luminoso y fresco. La paleta es **«Sol y ciruela»** ([`.working/color-themes-3.html`](.working/color-themes-3.html)): el amarillo es el gesto principal (el botón, el «+»), el morado da los acentos de texto y la Racha. Los colores del Nocturno original (ámbar `#F2A541`, ciruela `#D9738B`) quedan como antecedente; mandan los tokens de este archivo.

Los títulos de libros y el wordmark van en serifa (Literata), porque el libro es el protagonista; todo lo demás, en una letra redondeada y amable (Varela Round). Las formas son **«Burbuja»** ([`.working/components-1.html`](.working/components-1.html), estilo 2): tarjetas muy redondeadas, botones y chips en píldora, íconos duotono. Cercana como Bookly; nunca con el aspecto anticuado de Goodreads.

**Wordmark.** «Readi» en `{typography.wordmark}` (Literata 700), color `{colors.ink}`, con la **i** final en `{colors.wordmark-i}`: morada en modo claro (`#7B3FE4`, 5.72:1 sobre blanco) y amarilla en modo oscuro (`#FFD54A`, 12.98:1), con un resplandor suave solo de noche. El nombre «Readi» está pendiente de verificación de disponibilidad (ver Open Questions en `EXPERIENCE.md`); no hay logo ni ícono de app más allá del wordmark.

## Colors

La app sigue el ajuste del sistema: modo claro de día, modo oscuro (Nocturno) de noche. Cada token tiene su par `-dark`. Todo par de texto/fondo de esta tabla cumple WCAG AA (4.5:1 texto; 3:1 interfaz y texto grande); valores calculados en los comentarios `<style>` de `color-themes-3.html` y `components-1.html`.

| Rol | Claro | Oscuro | Uso | Contraste clave |
|---|---|---|---|---|
| `background` | `#FFFFFF` | `#15112A` | Lienzo de pantalla | `ink` 17.40 / 16.64 |
| `surface` | `#FFFCF2` | `#201A38` | Tarjetas, filas, campos | `ink` 16.95 / 15.05 · `ink-secondary` 6.66 / 7.11 |
| `surface-raised` | `#F1EDFA` | `#2C2547` | Pistas de progreso, avisos en línea, relleno deshabilitado | `ink` 15.11 / 13.03 |
| `surface-lifted` | `#FFFFFF` | `#342C55` | Hojas, menús (con sombra en claro; tono más claro en oscuro) | `ink` 17.40 / 11.64 |
| `ink` | `#1D1729` | `#F6F2FF` | Texto principal | — |
| `ink-secondary` | `#5E5770` | `#ADA5C9` | Autor, metadatos, placeholder, pestañas inactivas | ≥ 5.93 / ≥ 5.50 |
| `primary` | `#FFCB2E` | `#FFD54A` | **Solo relleno**: botón primario, botón Agregar, anillo del temporizador | `on-primary` 11.46 / 12.98 |
| `accent` | `#7B3FE4` | `#C4A6FF` | **Texto y trazo**: enlaces, pestaña activa, progreso, estrellas, foco | sobre `surface` 5.57 / 8.09 |
| `accent-tint` | `#F1E9FE` | `#342B50` | Fondo del botón secundario y de la píldora de pestaña activa | `accent` 4.85 / 6.37 |
| `racha` / `on-racha` | `#7B3FE4` / `#FFFFFF` | `#A685FF` / `#15112A` | Chip de Racha | 5.72 / 6.48 |
| `success` · `warning` · `error` | `#1E7F4F` · `#8A5A00` · `#C4262E` | `#7FD4A6` · `#FFD66B` · `#FF9494` | Texto de confirmación, aviso, error (sobre `surface`) | ≥ 4.87 / ≥ 7.83 |
| `border` | `#EEE6D2` | `#3A3259` | Borde de tarjetas y filas — **decorativo** | n/a (la tarjeta se distingue por el cambio de superficie) |
| `field-border` | `#8A829C` | `#7A7199` | Borde de buscador, campos y chips de filtro — **funcional** | 3.56 / 3.67 (WCAG 1.4.11) |
| `tab-bar-bg` | `#FFFFFF` | `#201A38` | Fondo de la barra inferior | `accent` 5.72 / 8.09 |
| `toast-bg` / `toast-text` / `toast-icon` | `#1D1729` / `#FFFFFF` / `#FFCB2E` | `#F6F2FF` / `#1D1729` / `#7B3FE4` | Toast invertido | 17.40 / 15.80 · ícono 11.46 / 5.19 |

**Regla del amarillo (relleno).** `{colors.primary}` nunca es texto ni trazo sobre fondo claro (1.52:1 contra blanco). Solo es relleno, siempre con `{colors.on-primary}` encima. El botón amarillo se identifica por su texto oscuro (11.46:1), no por su borde.

**Regla del acento (texto).** `{colors.accent}` es el color de texto y trazo interactivo: enlaces, pestaña activa, relleno de progreso, estrellas, anillo de foco. No se usa como relleno de botones grandes (eso es amarillo) salvo en el Chip de Racha.

**Racha.** El Chip de Racha es el único relleno morado sólido: morado con texto blanco de día, lavanda con texto oscuro de noche. De noche lleva un resplandor `{colors.glow-racha-dark}`. Con Racha en 0 el chip pasa a `{colors.surface-raised}` con texto `{colors.ink-secondary}` (sin resplandor).

**Colores de Estado.** Los cinco Estados tienen tinte propio; el texto del chip cumple ≥ 4.5:1 en ambos modos, el fondo es decorativo.

| Estado | Claro (texto / fondo) | Oscuro (texto / fondo) | Contraste |
|---|---|---|---|
| Quiero (morado) | `#6B2FD6` / `#F1E9FE` | `#C4A6FF` / `#342B50` | 5.94 / 6.37 |
| Tengo (azul petróleo) | `#0B6680` / `#E2F3F8` | `#8ED6EC` / `#1B3345` | 5.71 / 8.08 |
| Leyendo (ámbar) | `#7A4E00` / `#FFF0BF` | `#FFD66B` / `#3A3020` | 6.33 / 9.29 |
| Leído (verde) | `#1B7347` / `#E2F5E9` | `#7FD4A6` / `#1B3A2F` | 5.15 / 7.01 |
| Abandonado (rosa vino) | `#9A3550` / `#FBE7EC` | `#F5A3B7` / `#41243A` | 5.92 / 7.02 |

El color del Estado nunca va solo: el chip siempre lleva el nombre del Estado como texto.

**Evitar:** amarillo como texto o borde en claro, blancos puros en grandes superficies de noche (el fondo oscuro es `#15112A`, no negro), azules fríos ajenos a la paleta, degradados como fondo de pantalla, rojo como relleno de error.

## Typography

Dos familias de Google Fonts (OFL) cargadas con `@expo-google-fonts/literata` y `@expo-google-fonts/varela-round`, con soporte de á é í ó ú ñ ü ¿ ¡. Pareja «Pantalla lectora» ([`.working/typography-1.html`](.working/typography-1.html), combinación 3).

- **Literata** (600 títulos, 700 wordmark; eje óptico `opsz`) — solo para **títulos de libro**, títulos de pantalla grandes (`{typography.headline-lg}` 32, `{typography.headline}` 24) y el wordmark. Nació para leer libros en pantalla.
- **Varela Round** (400, un único peso) — toda la interfaz: `{typography.title}` 20, `{typography.body}` 17, `{typography.body-sm}` 16, `{typography.meta}` 15, `{typography.button}` 16, `{typography.chip}` 14, `{typography.label}` 13.

Reglas:

- **Sin negrita en la interfaz.** Varela Round tiene un solo peso; la jerarquía se logra con tamaño y color (`ink` frente a `ink-secondary`, `accent` para lo interactivo). Nunca pedir `fontWeight: 700` a Varela Round (el navegador la falsea).
- **13 px es el mínimo** (`{typography.label}`), también para las etiquetas de la barra inferior.
- Todos los tamaños son base al 100 % y escalan con el tamaño de letra del sistema hasta 200 %. Los títulos de libro hacen salto de línea (`overflow-wrap: anywhere`), nunca se truncan en la Ficha; en filas se permiten 2 líneas y luego elipsis.
- `{typography.timer}` usa cifras tabulares para que el temporizador no «baile». [ASSUMPTION] Varela Round 56 px para el temporizador (la maqueta Nocturno usaba una sans fina de 58 px que no existe en la pareja elegida); validar que Varela Round ofrezca cifras tabulares, o usar ancho fijo por dígito.
- [ASSUMPTION] `{typography.book-title-sm}` (Literata 600, 17 px) para el título en filas de libro: la maqueta de componentes lo mostraba en Varela Round 16, pero la decisión «serifa para títulos de libros» gana.

## Layout & Spacing

Escala de base 4: `{spacing.1}` 4 · `{spacing.2}` 8 · `{spacing.3}` 12 · `{spacing.4}` 16 · `{spacing.5}` 20 · `{spacing.6}` 24 · `{spacing.7}` 32 · `{spacing.8}` 48. Tokens con nombre: `{spacing.card-padding}` y `{spacing.card-gap}` 14 (tarjetas de libro), `{spacing.screen-margin}` 20 (margen lateral en teléfono), `{spacing.target-min}` 48 (alto mínimo de todo control tocable), `{spacing.column-max}` 480 (columna de formularios y pantallas de texto en pantallas anchas, como ya hace `src/ui/Screen.tsx`).

- Teléfono: una columna, margen `{spacing.screen-margin}`. Lo grande respira (portada del Libro actual, temporizador); las listas son densas pero con filas ≥ 48.
- Pantallas anchas (iPad, web de escritorio): el comportamiento de columnas se define en `EXPERIENCE.md` § Responsive & Platform. Las pantallas de lectura de texto (política, formularios, onboarding) nunca superan `{spacing.column-max}`.
- [ASSUMPTION] La escala intermedia (10, 14, 18 px) de las maquetas se normaliza a la escala de 4 salvo `card-padding` / `card-gap` (14) y el relleno lateral del buscador (18), que se conservan por ser visibles en la maqueta elegida.

## Elevation & Depth

Dos niveles y nada más:

| Nivel | Claro | Oscuro | Uso |
|---|---|---|---|
| Superficie | `{colors.surface}` + borde `{colors.border}` 1 px, sin sombra | `{colors.surface-dark}` + borde `{colors.border-dark}` | Tarjetas, filas, campos |
| Elevada | `{colors.surface-lifted}` + sombra `0 2px 4px #7B3FE414, 0 12px 28px #7B3FE421` (sombra con tinte morado) | `{colors.surface-lifted-dark}` (#342C55) + sombra `0 8px 24px #0000004D`; la jerarquía la da el tono, no la sombra | Hojas, menús, toast |

- **Botón Agregar:** único elemento que flota sobre la barra inferior: anillo de 4 px del color de la barra y sombra `0 6px 16px #E0A80055` en claro; resplandor `0 0 22px {colors.glow-add-dark}` en oscuro.
- **Resplandores** (botón primario `0 0 18px {colors.glow-primary-dark}`, Chip de Racha `0 0 14px {colors.glow-racha-dark}`, i del wordmark): solo en modo oscuro y solo decorativos. Son la «luz de lámpara»; nunca transmiten información.
- **Portadas:** sombra propia `0 4px 10px #1D172933` para que se sientan objeto; en la tarjeta del Libro actual la portada puede llevar un halo de `{colors.primary-dark}` de noche.
- Barra inferior en claro: sombra hacia arriba `0 -2px 16px #1D172912`.

## Shapes

Estilo **«Burbuja»**: muy redondeado, juguetón y cercano.

- `{rounded.card}` 24 px — tarjetas de libro, filas, hojas, avisos en línea, campos de texto multilínea.
- `{rounded.full}` — botones, chips (Estado, Racha, filtro), buscador, toast, botón Agregar (círculo), pistas de progreso, píldora de pestaña activa.
- `{rounded.tab-bar}` 28 px — contenedor de la barra inferior.
- `{rounded.cover}` 14 px — portadas en tarjeta y Ficha; `{rounded.cover-sm}` 8 px — portadas mini en filas.
- **Íconos:** trazo 2.2 px, extremos y uniones redondeados, **duotono** (el mismo color al 28 % de opacidad como relleno interior + trazo sólido), cuadrícula 24 × 24. Toman el color del texto al que acompañan. [ASSUMPTION] Set de íconos dibujado a medida sobre esa regla (la maqueta usa SVG propios); si se adopta una librería, debe admitir duotono y trazo 2.2.
- Nada de esquinas rectas en superficies interactivas; las imágenes siguen el radio de su contenedor.

## Components

Especificación visual. El comportamiento de cada uno está en `EXPERIENCE.md` § Component Patterns, con los mismos nombres. Referencia visual: [`.working/components-1.html`](.working/components-1.html) (estilo 2 «Burbuja»).

- **Botón primario** — Relleno `{colors.primary}`, texto `{colors.on-primary}` en `{typography.button}`, píldora, alto ≥ `{spacing.target-min}`. Uno por pantalla como máximo (p. ej. «Empezar a leer»). De noche, resplandor `{colors.glow-primary-dark}`. Deshabilitado: [ASSUMPTION] relleno `{colors.surface-raised}` con texto `{colors.ink-secondary}`. En carga: mantiene el ancho y cambia el texto (p. ej. «Guardando…»).
- **Botón secundario** — Fondo `{colors.accent-tint}`, texto `{colors.accent}`, sin borde, píldora (p. ej. «Agregar a lista»).
- **Enlace** — Texto `{colors.accent}` subrayado (desplazamiento 3 px), área táctil ≥ 48 de alto (p. ej. «Dónde comprarlo», «Leer la política de privacidad»).
- **Chip de Estado** — Píldora con texto y fondo del Estado (tabla en Colors), `{typography.chip}`; en tarjetas, 13 px. Siempre con el nombre del Estado.
- **Chip de Racha** — Píldora `{colors.racha}` con `{colors.on-racha}`, ícono de llama duotono 18 px + texto «Racha de N días». En reposo (0 días) ver Colors.
- **Chip de filtro** — Píldora `{colors.surface}`, borde `{colors.field-border}` 1.5 px, texto `{colors.ink-secondary}` con conteo. [ASSUMPTION] Seleccionado: toma los colores del Chip de Estado correspondiente (o `accent-tint` / `accent` para filtros que no son Estado, como Prestado o una Lista) y antepone un ícono de check.
- **Tarjeta de libro** — `{colors.surface}`, borde `{colors.border}`, `{rounded.card}`, relleno y separación 14. Portada 92 × 138 a la izquierda; a la derecha título en `{typography.book-title}`, autor en `{typography.meta}` `{colors.ink-secondary}`, Chip de Estado, y abajo «Página X de Y · N %» en `{typography.label}` + Barra de progreso. Variante **Libro actual** (Leyendo): portada grande 156 × 232 centrada, título y autor debajo, metadatos (página, %, Meta) y Botón primario «Empezar a leer».
- **Fila de libro** — `{colors.surface}`, borde, `{rounded.card}`, relleno 10/12. Portada mini 40 × 60, título en `{typography.book-title-sm}`, autor · año en `{typography.label}` `ink-secondary`, Chip de Estado a la derecha.
- **Portada** — Imagen del Catálogo con `{rounded.cover}` y sombra de objeto. [ASSUMPTION] Sin imagen: rectángulo `{colors.surface-raised}` con el título en Literata 600 `{colors.ink}` y el autor en `{typography.label}`; nunca un ícono genérico de «imagen rota».
- **Barra de progreso** — Pista `{colors.surface-raised}`, relleno `{colors.accent}`, 10 px, píldora (4.96:1 / 7.00:1 relleno vs pista).
- **Buscador** — `{colors.surface}`, borde funcional `{colors.field-border}` 1.5 px, píldora, alto 48, ícono lupa duotono, placeholder «Buscar por título, autor o ISBN» en `ink-secondary`.
- **Campo de texto** — Igual que el buscador pero con `{rounded.card}` (multilínea: notas, reseña) o píldora (una línea). Etiqueta visible encima en `{typography.label}`; error en `{colors.error}` debajo, con ícono, nunca solo color.
- **Barra inferior** — Contenedor `{colors.tab-bar-bg}` (blanco de día, `#201A38` de noche; pestaña activa 5.72 / 8.09, inactiva 6.83 / 7.11) con borde y `{rounded.tab-bar}`; cinco destinos con ícono duotono 22–23 px y etiqueta `{typography.label}`. Inactivo `{colors.ink-secondary}`; activo `{colors.accent}` con el ícono dentro de una píldora tintada `{colors.accent-tint}` de 52 × 30. [ASSUMPTION] Variante **riel lateral** (web ≥ 1024 px): columna fija a la izquierda, mismo fondo, íconos y etiquetas en el mismo orden, pestaña activa con la misma píldora tintada; Agregar se convierte en Botón primario con «+» en la parte superior del riel.
- **Botón Agregar** — Círculo `{colors.primary}` de 60 px, «+» `{colors.on-primary}` 28 px trazo 2.2, elevado 34 px sobre la barra (ver Elevation), etiqueta «Agregar» debajo.
- **Toast** — Píldora invertida `{colors.toast-bg}` / `{colors.toast-text}`, ícono `{colors.toast-icon}`, `{typography.meta}`; acción opcional como texto subrayado (p. ej. «Guardado en **Quiero**», «Deshacer»).
- **Hoja** — `{colors.surface-lifted}`, esquinas superiores `{rounded.card}`, asa superior, nivel Elevada. Contiene el Selector de Estado, «Agregar a lista», confirmaciones.
- **Selector de Estado** — Los cinco Chips de Estado en fila que hace salto de línea; el actual lleva check y borde de 2 px de su propio color de texto.
- **Aviso en línea** — Bloque `{colors.surface-raised}`, `{rounded.card}`, ícono duotono + texto `{typography.body-sm}` `{colors.ink}`; acción como Enlace. Usado para «sin modo sin conexión en este navegador», sin conexión y errores recuperables.
- **Estado vacío** — Ilustración mínima (silueta de libro con trazo discontinuo en `{colors.accent}` dentro de un halo suave; de noche, halo de lámpara `{colors.primary-dark}`), titular en `{typography.headline}` Literata, texto en `{typography.body}` `ink-secondary`, un Botón primario y, opcional, un Botón secundario.
- **Esqueleto** — Bloques `{colors.surface-raised}` con la forma final (portada, dos líneas), `{rounded.card}` / `{rounded.cover}`; pulso de opacidad lento.
- **Temporizador** — Anillo de 236 px: pista `{colors.surface-raised}`, avance `{colors.primary}` (relleno, nunca texto), cifras `{typography.timer}` `{colors.ink}` y debajo «de 30 min de tu Meta» en `{typography.meta}`. Botones «Pausar» (secundario) y «Terminar» (primario) a lo ancho, uno junto al otro. El anillo es redundante con las cifras (no transmite información propia), por eso el amarillo sobre la pista clara no necesita 3:1; las cifras sí cumplen.
- **Calificación** — Cinco estrellas de 28 px, llenas en `{colors.accent}`, vacías con trazo `{colors.ink-secondary}`; nunca amarillas (no alcanzarían 3:1 en claro).
- **Fila de Librería** — Fila `{colors.surface}` con nombre de la Librería en `{typography.body}` y un ícono de «abrir fuera» `{colors.accent}` a la derecha. Sin precios ni disponibilidad.
- **Tarjeta de estadística** — También se usa para el avance de Metas (anual: Libros Leídos / Meta con Barra de progreso; diaria: minutos de hoy / Meta). `{colors.surface}`, `{rounded.card}`; cifra en `{typography.headline}` (Literata, cifras tabulares) y etiqueta en `{typography.label}` `ink-secondary`. [ASSUMPTION] Las gráficas de semana/mes/año usan barras `{colors.accent}` sobre `{colors.surface-raised}`, sin leyenda de colores múltiples.
- **Wordmark** — Ver Brand & Style.
- **Anillo de foco** (web y teclado) — 3 px sólido `{colors.accent}`, separación 2 px (como el `focusStyles.ring` existente). Contra `background` 5.72 / 8.94.

## Do's and Don'ts

| Do | Don't |
|---|---|
| Amarillo solo como relleno, con texto `{colors.on-primary}` | Amarillo como texto, ícono o borde sobre fondo claro |
| Morado (`{colors.accent}`) para lo interactivo: enlaces, pestaña activa, progreso, estrellas, foco | Morado como relleno de botones grandes (eso es amarillo) |
| Literata solo para títulos de libro, títulos grandes y wordmark | Literata en botones, etiquetas o párrafos de interfaz |
| Jerarquía de interfaz con tamaño y color | Negrita en Varela Round |
| Un Botón primario por pantalla | Varios botones amarillos compitiendo |
| Chip de Estado con color **y** nombre | Estado comunicado solo por color o solo por ícono |
| Resplandores solo de noche y solo decorativos | Resplandores en modo claro o con significado |
| Píldoras y tarjetas de 24 px, íconos duotono 2.2 px | Esquinas rectas, íconos de relleno plano o de trazo fino |
| Verificar 4.5:1 en todo texto nuevo, 3:1 en bordes funcionales | Bajar de 13 px o usar `{colors.border}` como único límite de un campo |
| Sobriedad: la app es una estantería tranquila | Banners de compra, confeti, badges de notificación (PRD SM-C1) |
