---
name: Readi
description: App de biblioteca personal y registro de lectura para lectores de Colombia (iPhone, Android y web). Personalidad «Nocturno · Luz de lámpara» con paleta «Sol y ciruela», Literata + Nunito y formas «Burbuja».
status: final
created: 2026-12-29
updated: 2026-12-31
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
  selected-fill: '#7B3FE4'
  on-selected-fill: '#FFFFFF'
  racha: '#7B3FE4'
  on-racha: '#FFFFFF'
  wordmark-pill: '#FFCB2E'
  on-wordmark-pill: '#1D1729'
  success: '#1A7346'
  warning: '#8A5A00'
  error: '#C4262E'
  border: '#EEE6D2'
  field-border: '#8A829C'
  focus-ring: '#7B3FE4'
  focus-ring-on-inverse: '#FFCB2E'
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
  # Sombras (solo modo claro; 8 dígitos = con alfa). Nunca transmiten información.
  shadow-lifted-near: '#7B3FE414'
  shadow-lifted-far: '#7B3FE421'
  shadow-add: '#FFCB2E8C'
  shadow-cover: '#1D172933'
  shadow-tab-bar: '#1D172912'
  # Velo detrás de hojas y menús: deriva de ink en claro y de negro en oscuro (par -dark abajo).
  scrim: '#1D172973'
  scanner-bg: '#000000'
  scanner-guide: '#FFFFFF'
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
  selected-fill-dark: '#C4A6FF'
  on-selected-fill-dark: '#15112A'
  racha-dark: '#A685FF'
  on-racha-dark: '#15112A'
  wordmark-pill-dark: '#FFD54A'
  on-wordmark-pill-dark: '#15112A'
  success-dark: '#7FD4A6'
  warning-dark: '#FFD66B'
  error-dark: '#FF9494'
  border-dark: '#3A3259'
  field-border-dark: '#8F86B3'
  focus-ring-dark: '#C4A6FF'
  focus-ring-on-inverse-dark: '#7B3FE4'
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
  shadow-lifted-dark: '#0000004D'
  shadow-cover-dark: '#0000004D'
  scrim-dark: '#0000008C'
  scanner-bg-dark: '#000000'
  scanner-guide-dark: '#FFFFFF'
  # Resplandores: solo decorativos y solo en modo oscuro.
  glow-primary-dark: '#FFD54A44'
  glow-add-dark: '#FFD54A55'
  glow-racha-dark: '#A685FF44'
  glow-wordmark-dark: '#FFD54A66'
  halo-cover-dark: '#FFD54A44'
typography:
  # Tamaños base al 100 %; todos escalan con el tamaño de letra del sistema (Dynamic Type / escala de fuente de Android / zoom del navegador). Topes por componente en EXPERIENCE.md § Accessibility Floor.
  # Con «Texto en negrita» del sistema activo, cada peso sube un escalón (400→700, 600→800, 700→900; Literata 600→700).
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
    fontFamily: Nunito
    fontSize: 20px
    fontWeight: '700'
    lineHeight: '1.25'
  body:
    fontFamily: Nunito
    fontSize: 17px
    fontWeight: '400'
    lineHeight: '1.45'
  body-strong:
    fontFamily: Nunito
    fontSize: 17px
    fontWeight: '700'
    lineHeight: '1.45'
  body-sm:
    fontFamily: Nunito
    fontSize: 16px
    fontWeight: '400'
    lineHeight: '1.45'
  meta:
    fontFamily: Nunito
    fontSize: 15px
    fontWeight: '400'
    lineHeight: '1.4'
  button:
    fontFamily: Nunito
    fontSize: 16px
    fontWeight: '700'
    lineHeight: '1.2'
  chip:
    fontFamily: Nunito
    fontSize: 14px
    fontWeight: '600'
    lineHeight: '1.2'
  meta-strong:
    fontFamily: Nunito
    fontSize: 15px
    fontWeight: '700'
    lineHeight: '1.4'
  label:
    fontFamily: Nunito
    fontSize: 13px
    fontWeight: '600'
    lineHeight: '1.3'
    letterSpacing: 0.02em
  timer:
    fontFamily: Nunito
    fontSize: 56px
    fontWeight: '600'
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
  column-content-max: 560px
  ficha-aside-width: 320px
  ficha-main-max: 600px
  tab-bar-max: 480px
  side-rail-width: 240px
  breakpoint-tablet: 768px
  breakpoint-wide: 1024px
components:
  button-primary:
    background: '{colors.primary}'
    foreground: '{colors.on-primary}'
    typography: '{typography.button}'
    radius: '{rounded.full}'
    minHeight: '{spacing.target-min}'
    paddingX: '{spacing.5}'
    glowDark: '0 0 16px {colors.glow-primary-dark}'
  button-secondary:
    background: '{colors.accent-tint}'
    foreground: '{colors.accent}'
    typography: '{typography.button}'
    radius: '{rounded.full}'
    minHeight: '{spacing.target-min}'
    paddingX: '{spacing.5}'
  icon-button:
    background: '{colors.accent-tint}'
    foreground: '{colors.accent}'
    size: '{spacing.target-min}'
    iconSize: 24px
    radius: '{rounded.full}'
  link:
    foreground: '{colors.accent}'
    typography: '{typography.body-sm}'
    decoration: underline
    minHeight: '{spacing.target-min}'
  chip-estado:
    typography: '{typography.chip}'
    radius: '{rounded.full}'
    paddingX: '{spacing.3}'
    paddingY: '{spacing.1}'
  chip-estado-ficha:
    typography: '{typography.chip}'
    radius: '{rounded.full}'
    paddingX: '{spacing.3}'
    paddingY: '{spacing.1}'
    chevronSize: 14px
    hitArea: '{spacing.target-min}'
  chip-estado-selector:
    typography: '{typography.button}'
    radius: '{rounded.full}'
    paddingX: '{spacing.4}'
    minHeight: '{spacing.target-min}'
    selectedBorder: 2px
  chip-racha:
    background: '{colors.racha}'
    foreground: '{colors.on-racha}'
    typography: '{typography.chip}'
    radius: '{rounded.full}'
    padding: '{spacing.2} {spacing.4} {spacing.2} {spacing.3}'
    iconSize: 18px
    hitArea: '{spacing.target-min}'
    glowDark: '0 0 12px {colors.glow-racha-dark}'
  chip-filtro:
    background: '{colors.surface}'
    foreground: '{colors.ink-secondary}'
    border: '1.5px {colors.field-border}'
    typography: '{typography.chip}'
    radius: '{rounded.full}'
    minHeight: 36px
    hitArea: '{spacing.target-min}'
    rowGap: '{spacing.3}'
    selectedBackground: '{colors.accent-tint}'
    selectedForeground: '{colors.accent}'
    selectedBorder: '1.5px {colors.accent}'
  chip-lista:
    background: '{colors.accent-tint}'
    foreground: '{colors.accent}'
    typography: '{typography.chip}'
    radius: '{rounded.full}'
    minHeight: 36px
    hitArea: '{spacing.target-min}'
  segmented-control:
    background: '{colors.surface}'
    border: '1.5px {colors.field-border}'
    selectedBackground: '{colors.selected-fill}'
    selectedForeground: '{colors.on-selected-fill}'
    foreground: '{colors.ink-secondary}'
    typography: '{typography.chip}'
    radius: '{rounded.full}'
    minHeight: '{spacing.target-min}'
  book-card:
    background: '{colors.surface}'
    border: '1px {colors.border}'
    radius: '{rounded.card}'
    padding: '{spacing.card-padding}'
    gap: '{spacing.card-gap}'
    titleTypography: '{typography.book-title}'
    titleTypographyCurrent: '{typography.headline}'
    metaTypography: '{typography.meta}'
  book-row:
    background: '{colors.surface}'
    border: '1px {colors.border}'
    radius: '{rounded.card}'
    padding: '10px {spacing.3}'
    minHeight: '{spacing.target-min}'
    titleTypography: '{typography.book-title-sm}'
    metaTypography: '{typography.meta}'
  book-row-action:
    extends: '{components.book-row}'
    action: '{components.icon-button}'
  cover:
    radius: '{rounded.cover}'
    size-card: '92px x 138px'
    size-hero: '156px x 232px'
    shadow: '0 4px 10px {colors.shadow-cover}'
    shadowDark: '0 4px 10px {colors.shadow-cover-dark}'
  cover-mini:
    radius: '{rounded.cover-sm}'
    size: '40px x 60px'
  cover-text:
    background: '{colors.surface-raised}'
    titleTypography: '{typography.book-title-sm}'
    authorTypography: '{typography.label}'
    foreground: '{colors.ink}'
  progress-bar:
    track: '{colors.surface-raised}'
    trackBorder: '1px {colors.field-border}'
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
    clearButton: '{components.icon-button}'
  text-field:
    background: '{colors.surface}'
    border: '1.5px {colors.field-border}'
    radius: '{rounded.card}'
    minHeight: '{spacing.target-min}'
    labelTypography: '{typography.meta}'
  tab-bar:
    background: '{colors.tab-bar-bg}'
    border: '1px {colors.border}'
    radius: '{rounded.tab-bar}'
    maxWidth: '{spacing.tab-bar-max}'
    inactive: '{colors.ink-secondary}'
    activePill: '{colors.selected-fill}'
    activePillSize: '56px x 32px'
    activeIcon: '{colors.on-selected-fill}'
    activeLabel: '{colors.accent}'
    activeLabelWeight: '700'
    iconSize: 22px
    labelTypography: '{typography.label}'
    labelMaxScale: '1.3'
    shadow: '0 -2px 16px {colors.shadow-tab-bar}'
  side-rail:
    background: '{colors.tab-bar-bg}'
    border: '1px {colors.border}'
    width: '{spacing.side-rail-width}'
    itemMinHeight: '{spacing.target-min}'
    itemTypography: '{typography.body}'
    inactive: '{colors.ink-secondary}'
    activePill: '{colors.selected-fill}'
    activeForeground: '{colors.on-selected-fill}'
    iconSize: 24px
    addAction: '{components.button-primary}'
  add-button:
    background: '{colors.primary}'
    foreground: '{colors.on-primary}'
    size: 60px
    iconSize: 28px
    iconStroke: 2.2px
    radius: '{rounded.full}'
    lift: -34px
    ring: '4px {colors.tab-bar-bg}'
    shadow: '0 6px 16px {colors.shadow-add}'
    glowDark: '0 0 22px {colors.glow-add-dark}'
  toast:
    background: '{colors.toast-bg}'
    foreground: '{colors.toast-text}'
    icon: '{colors.toast-icon}'
    focusRing: '{colors.focus-ring-on-inverse}'
    radius: '{rounded.full}'
    radiusMultiline: '{rounded.card}'
    padding: '{spacing.3} {spacing.5}'
    typography: '{typography.meta}'
    emphasis: '{typography.meta-strong}'
  sheet:
    background: '{colors.surface-lifted}'
    radius: '{rounded.card}'
    closeButton: '{components.icon-button}'
    elevation: '{components.elevation-lifted}'
    scrim: '{colors.scrim}'
  overflow-menu:
    trigger: '{components.icon-button}'
    background: '{colors.surface-lifted}'
    itemMinHeight: '{spacing.target-min}'
    itemTypography: '{typography.body}'
    destructiveForeground: '{colors.error}'
  status-selector:
    container: '{components.sheet}'
    option: '{components.chip-estado-selector}'
    gap: '{spacing.2}'
  prestado-row:
    background: '{colors.surface}'
    border: '1px {colors.border}'
    radius: '{rounded.card}'
    minHeight: '{spacing.target-min}'
    labelTypography: '{typography.body}'
    valueTypography: '{typography.meta}'
    valueColor: '{colors.ink-secondary}'
    setTypography: '{typography.body}'
    setColor: '{colors.ink}'
  notice-banner:
    background: '{colors.surface-raised}'
    foreground: '{colors.ink}'
    radius: '{rounded.card}'
    typography: '{typography.body-sm}'
  empty-state:
    illustrationStroke: '{colors.accent}'
    haloDark: '{colors.halo-cover-dark}'
    titleTypography: '{typography.headline}'
    bodyTypography: '{typography.body}'
    bodyColor: '{colors.ink-secondary}'
  skeleton:
    background: '{colors.surface-raised}'
    radius: '{rounded.card}'
  rating-stars:
    filled: '{colors.accent}'
    empty: '{colors.ink-secondary}'
    size: 28px
    hitArea: '{spacing.target-min}'
    gap: 0px
  timer-ring:
    track: '{colors.surface-raised}'
    fill: '{colors.primary}'
    numerals: '{typography.timer}'
    diameter: 236px
    stroke: 16px
  stat-card:
    background: '{colors.surface}'
    radius: '{rounded.card}'
    figureTypography: '{typography.headline}'
    labelTypography: '{typography.meta}'
    labelColor: '{colors.ink-secondary}'
  stat-chart:
    bar: '{colors.accent}'
    track: '{colors.surface-raised}'
    zeroMark: '2px {colors.field-border}'
    dayTypography: '{typography.label}'
  store-row:
    background: '{colors.surface}'
    border: '1px {colors.border}'
    radius: '{rounded.card}'
    minHeight: '{spacing.target-min}'
    label: '{typography.body}'
    icon: '{colors.accent}'
  store-event-row:
    extends: '{components.store-row}'
    metaTypography: '{typography.meta}'
    metaColor: '{colors.ink-secondary}'
  wordmark:
    typography: '{typography.wordmark}'
    foreground: '{colors.ink}'
    accentLetterPill: '{colors.wordmark-pill}'
    accentLetter: '{colors.on-wordmark-pill}'
    pillRadius: 0.18em
    pillPaddingX: 0.06em
    glowDark: '0 0 18px {colors.glow-wordmark-dark}'
  focus-ring:
    color: '{colors.focus-ring}'
    colorOnInverse: '{colors.focus-ring-on-inverse}'
    width: 3px
    offset: 2px
  elevation-lifted:
    shadow: '0 2px 4px {colors.shadow-lifted-near}, 0 12px 28px {colors.shadow-lifted-far}'
    shadowDark: '0 8px 24px {colors.shadow-lifted-dark}'
  elevation-cover-halo:
    shadowDark: '0 0 44px {colors.halo-cover-dark}'
---

# Readi — Design Spine

> Contrato visual. El comportamiento vive en [`EXPERIENCE.md`](EXPERIENCE.md). **Si una maqueta contradice esta espina, gana la espina.** Las maquetas de [`mockups/`](mockups/) ilustran composición y tono (las pantallas clave `key-*.html` están regeneradas con los tokens de este archivo; `direction-nocturno`, `color-themes-3`, `typography-1` y `components-1` son antecedentes de exploración, con las salvedades que se indican donde se citan). Las exploraciones descartadas (`color-themes-1/2`, `direction-editorial/sereno/vibrante`, `directions-index`) quedan en `.working/` como trabajo interno y no son referencia.

## Brand & Style

Readi es una estantería tranquila con una lámpara encendida. Nace para el momento real de uso —leer antes de dormir, hojear en una librería— y para lectores de todas las edades en Colombia. Debe sentirse moderna, actual y hecha para lectores: invita a entrar, no presiona. No es una red social ni una tienda.

La personalidad es la dirección **«Nocturno · Luz de lámpara»** ([`mockups/direction-nocturno.html`](mockups/direction-nocturno.html): solo antecedente de personalidad; su paleta y su barra inferior ya no aplican): de noche, un fondo morado profundo donde el amarillo se enciende como una lámpara de mesa; de día, la misma personalidad en un modo claro luminoso y fresco. La paleta es **«Sol y ciruela»** ([`mockups/color-themes-3.html`](mockups/color-themes-3.html): tokens claro/oscuro y contrastes calculados): el amarillo es el gesto principal (el botón, el «+»), el morado da los acentos de texto, la selección y la Racha. Los colores del Nocturno original (ámbar `#F2A541`, ciruela `#D9738B`) quedan como antecedente; mandan los tokens de este archivo.

Los títulos de libros y el wordmark van en serifa (Literata), porque el libro es el protagonista; todo lo demás, en una letra redondeada y amable con varios pesos (Nunito). Las formas son **«Burbuja»** ([`mockups/components-1.html`](mockups/components-1.html), estilo 2): tarjetas muy redondeadas, botones y chips en píldora, íconos duotono. Cercana como Bookly; nunca con el aspecto anticuado de Goodreads.

**Wordmark.** «Readi» en `{typography.wordmark}` (Literata 700), color `{colors.ink}`, con la **i** final sobre una píldora redondeada tipo resaltador: fondo `{colors.wordmark-pill}` (amarillo), radio 0.18em, relleno horizontal 0.06em y toda la altura de la letra, con la **i** en `{colors.on-wordmark-pill}` (11.46:1 en claro, 12.98:1 en oscuro). De noche la píldora lleva el resplandor de lámpara `{colors.glow-wordmark-dark}` (18 px); de día no. Referencia: [`mockups/wordmark-e.html`](mockups/wordmark-e.html) (arriba a la izquierda «E», día; abajo a la izquierda «E2», noche). El nombre «Readi» está pendiente de verificación de disponibilidad (ver Open Questions en `EXPERIENCE.md`); no hay logo ni ícono de app más allá del wordmark.

## Colors

La app sigue el ajuste del sistema: modo claro de día, modo oscuro (Nocturno) de noche. Cada token tiene su par `-dark`, salvo las sombras y los resplandores, que existen en un solo modo a propósito: las sombras de modo claro `shadow-lifted-near`, `shadow-lifted-far`, `shadow-add` y `shadow-tab-bar` no tienen par; de noche solo hay `shadow-lifted-dark` (hojas y menús) y `shadow-cover-dark` (portadas, mismo valor que `shadow-lifted-dark`), además de los resplandores (`glow-*-dark`, `halo-cover-dark`). `shadow-cover` / `shadow-cover-dark` y `scrim` / `scrim-dark` sí forman pares. Todo par de texto/fondo de esta tabla cumple WCAG AA (4.5:1 texto; 3:1 interfaz y texto grande). Los valores están recalculados con la fórmula de luminancia de WCAG 2.x.

| Rol | Claro | Oscuro | Uso | Contraste clave (claro / oscuro) |
|---|---|---|---|---|
| `background` | `#FFFFFF` | `#15112A` | Lienzo de pantalla | `ink` 17.40 / 16.64 |
| `surface` | `#FFFCF2` | `#201A38` | Tarjetas, filas, campos | `ink` 16.95 / 15.05 · `ink-secondary` 6.66 / 7.11 |
| `surface-raised` | `#F1EDFA` | `#2C2547` | Pistas de progreso, avisos en línea, relleno deshabilitado | `ink` 15.11 / 13.03 · `ink-secondary` 5.93 / 6.15 · `accent` 4.96 / 7.00 |
| `surface-lifted` | `#FFFFFF` | `#342C55` | Hojas, menús (con sombra en claro; tono más claro en oscuro) | `ink` 17.40 / 11.64 · `ink-secondary` 6.83 / 5.50 |
| `ink` | `#1D1729` | `#F6F2FF` | Texto principal | — |
| `ink-secondary` | `#5E5770` | `#ADA5C9` | Autor, metadatos, placeholder, pestañas inactivas | ≥ 5.93 / ≥ 5.50 |
| `primary` | `#FFCB2E` | `#FFD54A` | **Solo relleno**: botón primario, botón Agregar, anillo del temporizador | `on-primary` 11.46 / 12.98 |
| `accent` | `#7B3FE4` | `#C4A6FF` | **Texto y trazo**: enlaces, progreso, estrellas | sobre `surface` 5.57 / 8.09 |
| `accent-tint` | `#F1E9FE` | `#342B50` | Fondo del botón secundario, del botón de ícono y del Chip de Lista | `accent` 4.85 / 6.37 |
| `selected-fill` / `on-selected-fill` | `#7B3FE4` / `#FFFFFF` | `#C4A6FF` / `#15112A` | Píldora de pestaña activa (barra y riel), segmento elegido | texto/ícono 5.72 / 8.94 · píldora contra `tab-bar-bg` 5.72 / 8.09 |
| `racha` / `on-racha` | `#7B3FE4` / `#FFFFFF` | `#A685FF` / `#15112A` | Chip de Racha | 5.72 / 6.48 |
| `wordmark-pill` / `on-wordmark-pill` | `#FFCB2E` / `#1D1729` | `#FFD54A` / `#15112A` | Píldora de la **i** del wordmark (relleno) y su letra | 11.46 / 12.98 |
| `success` · `warning` · `error` | `#1A7346` · `#8A5A00` · `#C4262E` | `#7FD4A6` · `#FFD66B` · `#FF9494` | Texto de confirmación, aviso, error (sobre `surface`, `surface-raised` o `surface-lifted`) | ≥ 4.98 / ≥ 6.06 (peor caso: `error` sobre `surface-raised`; `error-dark` sobre `surface-lifted-dark`) |
| `border` | `#EEE6D2` | `#3A3259` | Borde de tarjetas y filas — **decorativo** | n/a (la tarjeta se distingue por el cambio de superficie) |
| `field-border` | `#8A829C` | `#8F86B3` | Borde de buscador, campos, chips de filtro, control segmentado y pista de progreso — **funcional** | `surface` 3.56 / 4.92 · `background` 3.65 / 5.44 · `surface-raised` 3.17 / 4.26 · `surface-lifted` (campo en hoja) 3.65 / 3.80 |
| `focus-ring` | `#7B3FE4` | `#C4A6FF` | Anillo de foco | `background` 5.72 / 8.94 · `surface` 5.57 / 8.09 · `surface-lifted` 5.72 / 6.26 |
| `focus-ring-on-inverse` | `#FFCB2E` | `#7B3FE4` | Anillo de foco sobre superficies invertidas (Toast) | sobre `toast-bg` 11.46 / 5.19 |
| `tab-bar-bg` | `#FFFFFF` | `#201A38` | Fondo de la barra inferior y del riel lateral | `ink-secondary` 6.83 / 7.11 · píldora activa 5.72 / 8.09 |
| `toast-bg` / `toast-text` / `toast-icon` | `#1D1729` / `#FFFFFF` / `#FFCB2E` | `#F6F2FF` / `#1D1729` / `#7B3FE4` | Toast invertido | 17.40 / 15.80 · ícono 11.46 / 5.19 |
| `scrim` | `#1D172973` (`ink` al 45 %) | `#0000008C` (negro al 55 %) | Velo detrás de hojas y menús anclados — **decorativo** | n/a (no lleva texto) |
| `scanner-bg` | `#000000` | `#000000` | Fondo del Escáner detrás de la cámara (igual en ambos modos) | n/a (el texto va en píldoras `surface`) |
| `scanner-guide` | `#FFFFFF` | `#FFFFFF` | Marco guía del Escáner sobre la cámara — **decorativo** | 21:1 sobre `scanner-bg` |

**Regla del amarillo (relleno).** `{colors.primary}` nunca es texto ni trazo sobre fondo claro (1.52:1 contra blanco). Solo es relleno, siempre con `{colors.on-primary}` encima. El botón amarillo se identifica por su texto oscuro (11.46:1), no por su borde. Única excepción: el anillo del Temporizador (ver Components), que es redundante con las cifras. Sobre el Toast claro (fondo oscuro) el amarillo sí es trazo válido: es `{colors.focus-ring-on-inverse}`.

**Regla del acento (texto).** `{colors.accent}` es el color de texto y trazo interactivo: enlaces, relleno de progreso, estrellas. No se usa como relleno de botones grandes (eso es amarillo). Los únicos rellenos morados sólidos son el Chip de Racha y `{colors.selected-fill}` (lo elegido: pestaña activa, segmento elegido).

**Regla de la selección.** Lo elegido se distingue por un límite con ≥ 3:1 contra su fondo —un relleno `{colors.selected-fill}` o, si el relleno es un tinte suave, un borde— y texto/ícono con ≥ 4.5:1 sobre ese relleno, nunca solo por el tono del texto. `{colors.selected-fill}` es morado con ícono o texto blanco de día y lavanda con texto oscuro de noche (el morado de día sobre la barra de noche daría 2.90:1). Usos: píldora de la pestaña activa y segmento elegido (relleno); Chip de filtro elegido (tinte `{colors.accent-tint}` + borde 1.5 px `{colors.accent}`: 5.57 / 8.09 contra `surface`); opción actual del Selector de Estado (borde 2 px de su color de texto). Lo elegido lleva además un check o la píldora, no solo color.

**Sin opacidad en el texto.** Nunca se baja la opacidad de un texto ni de un ícono informativo para jerarquizar: la jerarquía se hace con `ink` / `ink-secondary` y con el peso. Los conteos de un chip van en el mismo color que su texto.

**Racha.** El Chip de Racha es morado con texto blanco de día y lavanda con texto oscuro de noche. De noche lleva el resplandor `{colors.glow-racha-dark}` con desenfoque de 12 px (`{components.chip-racha.glowDark}`). Con Racha en 0 el chip pasa a `{colors.surface-raised}` con texto `{colors.ink-secondary}` (sin resplandor).

**Colores de Estado.** Los cinco Estados tienen tinte propio; el texto del chip cumple ≥ 4.5:1 en ambos modos, el fondo es decorativo.

| Estado | Claro (texto / fondo) | Oscuro (texto / fondo) | Contraste |
|---|---|---|---|
| Quiero (morado) | `#6B2FD6` / `#F1E9FE` | `#C4A6FF` / `#342B50` | 5.94 / 6.37 |
| Tengo (azul petróleo) | `#0B6680` / `#E2F3F8` | `#8ED6EC` / `#1B3345` | 5.71 / 8.08 |
| Leyendo (ámbar) | `#7A4E00` / `#FFF0BF` | `#FFD66B` / `#3A3020` | 6.33 / 9.29 |
| Leído (verde) | `#1B7347` / `#E2F5E9` | `#7FD4A6` / `#1B3A2F` | 5.15 / 7.01 |
| Abandonado (rosa vino) | `#9A3550` / `#FBE7EC` | `#F5A3B7` / `#41243A` | 5.92 / 7.02 |

El color del Estado nunca va solo: el chip siempre lleva el nombre del Estado como texto.

**Evitar:** amarillo como texto o borde en claro, blancos puros en grandes superficies de noche (el fondo oscuro es `#15112A`, no negro), azules fríos ajenos a la paleta, degradados como fondo de pantalla, rojo como relleno de error, hex sueltos fuera de los tokens (incluidas sombras).

## Typography

Dos familias de Google Fonts (OFL) cargadas con `@expo-google-fonts/literata` y `@expo-google-fonts/nunito`, con soporte de á é í ó ú ñ ü ¿ ¡. La pareja nació como «Pantalla lectora» ([`mockups/typography-1.html`](mockups/typography-1.html), combinación 3: ilustra Literata y la escala de tamaños; la letra de interfaz que muestra, Varela Round, ya no aplica).

- **Literata** (600 títulos, 700 wordmark; eje óptico `opsz`) — solo para **títulos de libro**, títulos de pantalla grandes (`{typography.headline-lg}` 32, `{typography.headline}` 24) y el wordmark. Nació para leer libros en pantalla.
- **Nunito** (400, 600, 700; 800 y 900 solo para «Texto en negrita» del sistema) — toda la interfaz: `{typography.title}` 20/700, `{typography.body}` 17/400, `{typography.body-strong}` 17/700, `{typography.body-sm}` 16/400, `{typography.meta}` 15/400, `{typography.meta-strong}` 15/700, `{typography.button}` 16/700, `{typography.chip}` 14/600, `{typography.label}` 13/600, `{typography.timer}` 56/600. Redondeada como la elegida antes, pero con pesos reales.

Reglas:

- **Pesos reales, nunca falsos.** Cada peso usa su archivo de fuente (`Nunito_700Bold`, etc.); el componente `Text` de `src/ui` traduce `fontWeight` al archivo correcto. Nunca se pide un peso que no esté cargado.
- **Respeta «Texto en negrita».** Con el ajuste del sistema activo (`AccessibilityInfo.isBoldTextEnabled` en iOS, `fontWeightAdjustment` en Android) cada peso sube un escalón (400→700, 600→800, 700→900; Literata 600→700). En web el navegador no lo expone y no aplica.
- **Jerarquía con tamaño, color y peso.** El énfasis dentro de una frase usa 700 en el tamaño de la frase: `{typography.body-strong}` en texto de 17 y `{typography.meta-strong}` en texto de 15 (p. ej. «Guardado en **Quiero**» en el Toast).
- **`{typography.label}` 13 px solo para** las etiquetas de la barra inferior, los días de la gráfica y la portada de texto. Autor, progreso («Página X de Y · N %»), etiquetas de campo y de estadística van en `{typography.meta}` 15 como mínimo.
- Todos los tamaños son base al 100 % y escalan con el tamaño de letra del sistema; los topes y cambios de composición por componente están en `EXPERIENCE.md` § Accessibility Floor → Letra grande. Los títulos de libro hacen salto de línea (`overflow-wrap: anywhere`) y nunca se truncan en la Ficha; en filas, 3 líneas y luego elipsis por debajo de 150 % de escala, sin límite desde 150 %. El nombre accesible siempre lleva el título completo.
- Ningún título de libro va por debajo de `{typography.book-title-sm}` 17, tampoco como subtítulo de contexto (hoja «Cambiar Estado», «Sesión terminada») ni como título de la hoja del Menú «…».
- `{typography.timer}` usa cifras tabulares (`fontVariant: ['tabular-nums']`) para que el temporizador no «baile». [ASSUMPTION] Validar que Nunito exponga cifras tabulares en todas las plataformas; si no, ancho fijo por dígito.
- [ASSUMPTION] `{typography.book-title-sm}` (Literata 600, 17 px) para el título en filas de libro: la maqueta de componentes lo mostraba en la letra de interfaz, pero la decisión «serifa para títulos de libros» gana.

## Layout & Spacing

Escala de base 4: `{spacing.1}` 4 · `{spacing.2}` 8 · `{spacing.3}` 12 · `{spacing.4}` 16 · `{spacing.5}` 20 · `{spacing.6}` 24 · `{spacing.7}` 32 · `{spacing.8}` 48. Tokens con nombre: `{spacing.card-padding}` y `{spacing.card-gap}` 14 (tarjetas de libro), `{spacing.screen-margin}` 20 (margen lateral en teléfono), `{spacing.target-min}` 48 (área táctil mínima de todo control), `{spacing.column-max}` 480 (columna de formularios y pantallas de texto en pantallas anchas, como ya hace `src/ui/Screen.tsx`), `{spacing.column-content-max}` 560 (columna centrada del resto de pantallas entre 768 y 1023), `{spacing.ficha-aside-width}` 320 y `{spacing.ficha-main-max}` 600 (columnas de la Ficha desde 1024), `{spacing.tab-bar-max}` 480, `{spacing.side-rail-width}` 240.

**Cortes de ancho** (los usa `EXPERIENCE.md` § Responsive & Platform; referencia: [`mockups/key-ancho.html`](mockups/key-ancho.html)):

| Ancho | Navegación | Composición |
|---|---|---|
| < `{spacing.breakpoint-tablet}` 768 | Barra inferior a lo ancho (menos márgenes) | Una columna, margen `{spacing.screen-margin}` |
| 768 – 1023 | Barra inferior centrada, ancho máx. `{spacing.tab-bar-max}` (nunca estirada) | Una columna centrada de `{spacing.column-content-max}` 560; formularios y textos ≤ `{spacing.column-max}` |
| ≥ `{spacing.breakpoint-wide}` 1024 | Riel lateral izquierdo de `{spacing.side-rail-width}` | Ficha a dos columnas (`{spacing.ficha-aside-width}` 320 a la izquierda + hasta `{spacing.ficha-main-max}` 600 a la derecha), Biblioteca en cuadrícula de Tarjetas de libro |

- Teléfono: lo grande respira (portada del Libro actual, temporizador); las listas son densas pero con filas ≥ 48.
- Las pantallas de lectura de texto (política, formularios, onboarding) nunca superan `{spacing.column-max}`.
- La escala intermedia de las maquetas (6, 10, 18 px) se normaliza a la escala de 4. Excepciones permitidas: `card-padding` / `card-gap` 14, el relleno 10/12 de la Fila de libro y el relleno lateral 18 del buscador y del campo de página.

## Elevation & Depth

Dos niveles y nada más. Todas las sombras y resplandores salen de tokens; no hay hex sueltos.

| Nivel | Claro | Oscuro | Uso |
|---|---|---|---|
| Superficie | `{colors.surface}` + borde `{colors.border}` 1 px, sin sombra | `{colors.surface-dark}` + borde `{colors.border-dark}` | Tarjetas, filas, campos |
| Elevada (`{components.elevation-lifted}`) | `{colors.surface-lifted}` + sombra con tinte morado `{colors.shadow-lifted-near}` / `{colors.shadow-lifted-far}` | `{colors.surface-lifted-dark}` + sombra `{colors.shadow-lifted-dark}`; la jerarquía la da el tono, no la sombra | Hojas, menús |

- **Velo:** detrás de una hoja (y del menú anclado en pantallas anchas) el resto de la pantalla queda bajo `{colors.scrim}` (`{components.sheet.scrim}`): `ink` al 45 % de día, negro al 55 % de noche. Es decorativo; la modalidad la da el comportamiento (`EXPERIENCE.md` § Component Patterns → Hoja).
- **Toast:** no usa `surface-lifted`; es una superficie invertida (`{colors.toast-bg}`) que solo toma la sombra del nivel Elevada.
- **Botón Agregar:** único elemento que flota sobre la barra inferior: anillo de 4 px del color de la barra y sombra `{colors.shadow-add}` (derivada de `{colors.primary}`) en claro; resplandor `{colors.glow-add-dark}` en oscuro.
- **Resplandores** (desenfoque entre paréntesis: botón primario `{colors.glow-primary-dark}` 16 px, Chip de Racha `{colors.glow-racha-dark}` 12 px, píldora de la i del wordmark `{colors.glow-wordmark-dark}` 18 px, botón Agregar `{colors.glow-add-dark}` 22 px, halo de la portada del Libro actual `{colors.halo-cover-dark}` 44 px vía `{components.elevation-cover-halo}`): solo en modo oscuro y solo decorativos. Son la «luz de lámpara»; nunca transmiten información.
- **Portadas:** sombra propia para que se sientan objeto: `{components.cover.shadow}` (`{colors.shadow-cover}`) de día y `{components.cover.shadowDark}` (`{colors.shadow-cover-dark}`, igual a `{colors.shadow-lifted-dark}`) de noche.
- Barra inferior en claro: sombra hacia arriba `{components.tab-bar.shadow}`.

## Shapes

Estilo **«Burbuja»**: muy redondeado, juguetón y cercano.

- `{rounded.card}` 24 px — tarjetas de libro, filas, hojas, avisos en línea, campos de texto multilínea, Toast de varias líneas.
- `{rounded.full}` — botones, botones de ícono, chips (Estado, Racha, filtro, Lista), control segmentado, buscador, Toast de una línea, botón Agregar (círculo), pistas de progreso, píldora de pestaña activa.
- `{rounded.tab-bar}` 28 px — contenedor de la barra inferior.
- `{rounded.cover}` 14 px — portadas en tarjeta y Ficha; `{rounded.cover-sm}` 8 px — portadas mini en filas.
- **Íconos:** trazo 2.2 px, extremos y uniones redondeados, **duotono** (el mismo color al 28 % de opacidad como relleno interior + trazo sólido), cuadrícula 24 × 24. Toman el color del texto al que acompañan. El relleno al 28 % es decorativo; el trazo sólido es el que cumple 3:1. [ASSUMPTION] Set de íconos dibujado a medida sobre esa regla (la maqueta usa SVG propios); si se adopta una librería, debe admitir duotono y trazo 2.2.
- Nada de esquinas rectas en superficies interactivas; las imágenes siguen el radio de su contenedor.

## Components

Especificación visual. El comportamiento de cada uno está en `EXPERIENCE.md` § Component Patterns, con los mismos nombres. Referencias: [`mockups/components-1.html`](mockups/components-1.html) (estilo 2 «Burbuja»: formas, íconos, chips, botones; anterior a Nunito y a la píldora activa) y [`mockups/key-screens-index.html`](mockups/key-screens-index.html) (los componentes en pantalla). Ninguna maqueta es normativa en semántica ni en accesibilidad.

**Área táctil.** Todo control tiene un área táctil de al menos `{spacing.target-min}` × `{spacing.target-min}`. Si el dibujo es menor (chips de 36, Chip de Racha, Chip de Estado de la Ficha, estrellas de 28), el componente declara `hitArea` y el área se amplía sin cambiar el dibujo (`hitSlop` en React Native, pseudo-elemento `::before` invisible en web). Las áreas de dos controles vecinos no se solapan: entre filas de chips hay `{components.chip-filtro.rowGap}` 12, y las estrellas se tocan sin hueco.

**Anillo de foco.** El anillo (`{components.focus-ring}`, 3 px, separación 2 px) debe dar ≥ 3:1 contra el color sobre el que se dibuja (el que queda en la separación de 2 px). Sobre superficies normales usa `{colors.focus-ring}`; sobre superficies invertidas (Toast) usa `{colors.focus-ring-on-inverse}`.

**Claves del frontmatter.** Las claves de `components` están en inglés; los nombres de las tablas, en español. Equivalencias:

| Nombre (DESIGN / EXPERIENCE) | Clave |
|---|---|
| Botón primario | `button-primary` |
| Botón secundario | `button-secondary` |
| Botón de ícono | `icon-button` |
| Enlace | `link` |
| Chip de Estado (filas y tarjetas) · de la Ficha · del Selector | `chip-estado` · `chip-estado-ficha` · `chip-estado-selector` |
| Chip de Racha | `chip-racha` |
| Chip de filtro | `chip-filtro` |
| Chip de Lista | `chip-lista` |
| Control segmentado | `segmented-control` |
| Tarjeta de libro | `book-card` |
| Fila de libro · con acción | `book-row` · `book-row-action` |
| Portada · mini · de texto | `cover` · `cover-mini` · `cover-text` |
| Barra de progreso | `progress-bar` |
| Buscador | `search-field` |
| Campo de texto | `text-field` |
| Barra inferior | `tab-bar` |
| Riel lateral | `side-rail` |
| Botón Agregar | `add-button` |
| Toast | `toast` |
| Hoja | `sheet` |
| Menú «…» | `overflow-menu` |
| Selector de Estado | `status-selector` |
| Fila Prestado | `prestado-row` |
| Aviso en línea | `notice-banner` |
| Estado vacío | `empty-state` |
| Esqueleto | `skeleton` |
| Calificación | `rating-stars` |
| Temporizador | `timer-ring` |
| Tarjeta de estadística · gráfica | `stat-card` · `stat-chart` |
| Fila de Librería · variante evento | `store-row` · `store-event-row` |
| Wordmark | `wordmark` |
| Anillo de foco | `focus-ring` |
| Niveles de elevación | `elevation-lifted` · `elevation-cover-halo` |

- **Botón primario** (`button-primary`) — Relleno `{colors.primary}`, texto `{colors.on-primary}` en `{typography.button}`, píldora, alto ≥ `{spacing.target-min}`. Uno por pantalla como máximo (p. ej. «Empezar a leer»). De noche, resplandor `{colors.glow-primary-dark}` de 16 px (`{components.button-primary.glowDark}`). Deshabilitado: [ASSUMPTION] relleno `{colors.surface-raised}` con texto `{colors.ink-secondary}`. En carga: mantiene el ancho y cambia el texto (p. ej. «Guardando…»). Con letra grande el texto hace salto de línea y el botón crece en alto; nunca se trunca.
- **Botón secundario** (`button-secondary`) — Fondo `{colors.accent-tint}`, texto `{colors.accent}`, sin borde, píldora. Nunca más ancho que el primario de la misma pantalla: si están en la misma fila, el primario ocupa el doble (flex 2 : 1); si están en filas distintas, el secundario es de ancho al contenido (p. ej. «Agregar a lista» en la Ficha).
- **Botón de ícono** (`icon-button`) — Círculo `{colors.accent-tint}` de 48 con ícono duotono `{colors.accent}` 24. Para «Cerrar» de hojas, «…», «Borrar búsqueda», «+» de la Fila de libro con acción y «Minimizar» de la Sesión. Siempre con etiqueta accesible.
- **Enlace** (`link`) — Texto `{colors.accent}` subrayado (desplazamiento 3 px), área táctil ≥ 48 de alto (relleno vertical 8 o `hitArea`), p. ej. «Dónde comprarlo», «Leer la política de privacidad», el autor en la Ficha.
- **Chip de Estado** (`chip-estado`) — Píldora con texto y fondo del Estado (tabla en Colors), `{typography.chip}`, en filas y tarjetas (solo lectura). Siempre con el nombre del Estado. Variante **de la Ficha** (`chip-estado-ficha`): el mismo dibujo con chevron de 14 px a la derecha, señal de que se puede tocar, y área táctil de 48.
- **Chip de Racha** (`chip-racha`) — Píldora `{colors.racha}` con `{colors.on-racha}`, ícono de llama duotono 18 px + texto «Racha de N días»; área táctil de 48. En reposo (0 días) ver Colors.
- **Chip de filtro** (`chip-filtro`) — Píldora `{colors.surface}`, borde `{colors.field-border}` 1.5 px, texto `{colors.ink-secondary}` con conteo en el mismo color; 36 de alto visual, área táctil de 48. Seleccionado: fondo `{colors.accent-tint}`, texto `{colors.accent}`, borde 1.5 px `{colors.accent}` (≥ 3:1 contra la superficie; ver Regla de la selección) y un ícono de check delante; igual para Estados, Prestado o «Todos». Referencia: [`mockups/key-biblioteca.html`](mockups/key-biblioteca.html).
- **Chip de Lista** (`chip-lista`) — En la Ficha, cada Lista que contiene el Libro: píldora `{colors.accent-tint}` / `{colors.accent}`, 36 de alto, área de 48.
- **Control segmentado** (`segmented-control`) — Contenedor píldora `{colors.surface}` con borde `{colors.field-border}`; segmentos de alto 48 con texto `{colors.ink-secondary}`; el elegido con relleno `{colors.selected-fill}` y texto `{colors.on-selected-fill}`. Usos: «Semana · Mes · Año» en Estadísticas, «Página · %» en el Resumen de la sesión.
- **Tarjeta de libro** (`book-card`) — `{colors.surface}`, borde `{colors.border}`, `{rounded.card}`, relleno y separación `{spacing.card-padding}`. Portada `{components.cover.size-card}` a la izquierda; a la derecha título en `{typography.book-title}`, autor en `{typography.meta}` `{colors.ink-secondary}`, Chip de Estado, y abajo «Página X de Y · N %» en `{typography.meta}` + Barra de progreso. Variante **Libro actual** (Leyendo): portada `{components.cover.size-hero}` centrada con halo de noche, título en `{typography.headline}` 24 (`titleTypographyCurrent`), autor debajo, metadatos (página, %, Meta) y Botón primario «Empezar a leer». Referencia: [`mockups/key-leyendo.html`](mockups/key-leyendo.html).
- **Fila de libro** (`book-row`) — `{colors.surface}`, borde, `{rounded.card}`, relleno 10/12. Portada mini `{components.cover-mini.size}`, título en `{typography.book-title-sm}`, autor · año en `{typography.meta}` `ink-secondary`, Chip de Estado a la derecha (debajo del autor desde 150 % de letra). En web, un Botón de ícono «…» a la derecha abre «Cambiar Estado». Referencia: [`mockups/key-biblioteca.html`](mockups/key-biblioteca.html).
- **Fila de libro con acción** (`book-row-action`) — Para Descubrir y Autor: la misma fila con un Botón de ícono «+» de 48 en lugar del Chip de Estado («Agregar a Quiero»). Si el Libro ya está en la Biblioteca, muestra su Chip de Estado en vez del botón. Nunca un botón de texto ancho que apriete el título.
- **Portada** (`cover`) — Imagen del Catálogo con `{rounded.cover}` y sombra de objeto. **Portada de texto** (`cover-text`), sin imagen: rectángulo `{colors.surface-raised}` con el título en Literata 600 `{colors.ink}` y el autor en `{typography.label}`; no escala con la letra del sistema (es imagen) y nunca es la única vía para conocer el título. Nunca un ícono genérico de «imagen rota».
- **Barra de progreso** (`progress-bar`) — Pista `{colors.surface-raised}` con borde 1 px `{colors.field-border}` (para que se vea dónde termina el 100 %), relleno `{colors.accent}`, 10 px, píldora (relleno vs pista 4.96 / 7.00).
- **Buscador** (`search-field`) — `{colors.surface}`, borde funcional `{colors.field-border}` 1.5 px, píldora, alto 48, ícono lupa duotono, placeholder corto en `ink-secondary` («Título, autor o ISBN») que puede hacer salto de línea; nombre accesible explícito («Buscar en tu Biblioteca», «Buscar libros»). Botón de ícono «Borrar búsqueda» de 48 cuando hay texto.
- **Campo de texto** (`text-field`) — Igual que el buscador pero con `{rounded.card}` (multilínea: notas, reseña) o píldora (una línea). Etiqueta visible encima en `{typography.meta}`; error en `{colors.error}` debajo, con ícono, nunca solo color. Dentro de una hoja de noche el borde da 3.80:1.
- **Barra inferior** (`tab-bar`) — Contenedor `{colors.tab-bar-bg}` con borde y `{rounded.tab-bar}`; en anchos de 768 a 1023 se centra con ancho máximo `{spacing.tab-bar-max}`. Cinco columnas: Leyendo · Biblioteca · Agregar · Descubrir · Perfil; íconos duotono de 22 y etiqueta `{typography.label}` debajo. Inactivo: ícono y etiqueta `{colors.ink-secondary}`. **Activo, en todos los tamaños de teléfono: una píldora rellena `{colors.selected-fill}` de 56 × 32 (`{components.tab-bar.activePillSize}`) envuelve solo el ícono, en `{colors.on-selected-fill}`; la etiqueta va debajo en `{colors.accent}` 700.** Contrastes: ícono sobre la píldora 5.72 / 8.94; píldora contra la barra 5.72 / 8.09; etiqueta `accent` sobre `tab-bar-bg` 5.72 / 8.09. Etiquetas con tope de escala `{components.tab-bar.labelMaxScale}` y ajuste al ancho (ver `EXPERIENCE.md` § Accessibility Floor → Letra grande). Referencia: [`mockups/key-leyendo.html`](mockups/key-leyendo.html).
- **Riel lateral** (`side-rail`) — Desde 1024 px reemplaza a la barra inferior: columna fija a la izquierda de `{spacing.side-rail-width}`, fondo `{colors.tab-bar-bg}`, borde derecho `{colors.border}`. Arriba el wordmark y debajo **Agregar** como Botón primario a lo ancho con «+»; luego Leyendo, Biblioteca, Descubrir y Perfil como filas de 48 con ícono 24 + etiqueta `{typography.body}` en línea (sin tope de escala). Activo: píldora rellena `{colors.selected-fill}` / `{colors.on-selected-fill}` a lo ancho de la fila (ícono y etiqueta dentro, porque aquí sí caben). [ASSUMPTION] Ancho de 240. Referencia: [`mockups/key-ancho.html`](mockups/key-ancho.html).
- **Botón Agregar** (`add-button`) — Círculo `{colors.primary}` de 60 px, «+» `{colors.on-primary}` de 28 con trazo 2.2, elevado 34 px sobre la barra (ver Elevation), etiqueta «Agregar» debajo en `{colors.ink-secondary}`. En el riel lateral es un Botón primario.
- **Toast** (`toast`) — Píldora invertida `{colors.toast-bg}` / `{colors.toast-text}`, ícono `{colors.toast-icon}`, `{typography.meta}` 15; énfasis en `{typography.meta-strong}` 15/700 («Guardado en **Quiero**»); acción opcional como texto subrayado 700 con área de 48 («Deshacer»). Si ocupa más de una línea pasa a `{rounded.card}`. El foco dentro del Toast usa `{colors.focus-ring-on-inverse}`. Referencia: [`mockups/key-estados.html`](mockups/key-estados.html).
- **Hoja** (`sheet`) — `{colors.surface-lifted}`, esquinas superiores `{rounded.card}`, asa superior, nivel Elevada sobre el velo `{colors.scrim}`, Botón de ícono «Cerrar» arriba a la derecha. Contiene el Selector de Estado, «Agregar a lista», el formulario de Prestado, Reportar y confirmaciones. Los campos dentro de una hoja usan el mismo `{colors.field-border}` (3.65 / 3.80 sobre la hoja).
- **Menú «…»** (`overflow-menu`) — Botón de ícono «…» en la cabecera de la Ficha. Abre una Hoja en teléfono y un menú anclado `{colors.surface-lifted}` en pantallas anchas, con opciones de 48 en `{typography.body}`; «Quitar de mi Biblioteca» va en `{colors.error}` con ícono. En la Hoja, el título es el título del Libro en `{typography.book-title-sm}`. Referencia: [`mockups/key-ficha.html`](mockups/key-ficha.html).
- **Selector de Estado** (`status-selector`) — Dentro de una Hoja, los cinco Chips de Estado del Selector (`chip-estado-selector`: `{typography.button}` 16, alto 48, colores del Estado) en una fila que hace salto de línea (una columna desde 150 % de letra); el actual lleva check y borde de 2 px de su propio color de texto. Sin texto de ayuda: el Toast explica el «Deshacer». Referencia: [`mockups/key-ficha.html`](mockups/key-ficha.html), hoja «Cambiar Estado».
- **Fila Prestado** (`prestado-row`) — En la Ficha, debajo del Chip de Estado, solo en Tengo, Leyendo o Leído. Fila `{colors.surface}` de 48 con ícono duotono, «Prestado» en `{typography.body}` y a la derecha el valor en `{typography.meta}` `{colors.ink-secondary}` («No») + chevron. Marcada, la fila muestra «Prestado a Ana desde el 3 de enero» en `{typography.body}` `{colors.ink}` (`setTypography` / `setColor`). Referencia: [`mockups/key-ficha.html`](mockups/key-ficha.html).
- **Aviso en línea** (`notice-banner`) — Bloque `{colors.surface-raised}`, `{rounded.card}`, ícono duotono + texto `{typography.body-sm}` `{colors.ink}` (o `success` / `warning` / `error`, que cumplen ≥ 4.98 aquí); acción como Enlace. Usado para «sin modo sin conexión en este navegador», sin conexión y errores recuperables. Referencia: [`mockups/key-estados.html`](mockups/key-estados.html).
- **Estado vacío** (`empty-state`) — Ilustración mínima (silueta de libro con trazo discontinuo en `{colors.accent}` dentro de un halo suave; de noche, halo de lámpara `{colors.halo-cover-dark}`), titular en `{typography.headline}` Literata, texto en `{typography.body}` `ink-secondary`, un Botón primario y, opcional, un Botón secundario. Referencia: [`mockups/key-estados.html`](mockups/key-estados.html) (Biblioteca vacía).
- **Esqueleto** (`skeleton`) — Bloques `{colors.surface-raised}` con la forma final (portada, dos líneas), `{rounded.card}` / `{rounded.cover}`; pulso de opacidad lento (sin pulso con movimiento reducido).
- **Temporizador** (`timer-ring`) — Anillo de `{components.timer-ring.diameter}` con trazo de 16: pista `{colors.surface-raised}`, avance `{colors.primary}` (relleno, nunca texto), cifras `{typography.timer}` `{colors.ink}` y debajo «de 30 min de tu Meta» en `{typography.meta}`. Debajo, «Terminar» (primario, flex 2) y «Pausar» (secundario, flex 1) en una fila; apilados desde 150 % de letra. Arriba a la izquierda, Botón de ícono «Minimizar». El anillo es redundante con las cifras (no transmite información propia), por eso el amarillo sobre la pista clara no necesita 3:1; las cifras sí cumplen. Referencia: [`mockups/key-sesion.html`](mockups/key-sesion.html).
- **Calificación** (`rating-stars`) — Cinco estrellas de 28 px dibujadas, cada una con área táctil de 48 y sin hueco entre áreas; llenas en `{colors.accent}`, vacías con trazo `{colors.ink-secondary}`; nunca amarillas (no alcanzarían 3:1 en claro).
- **Fila de Librería** (`store-row`) — Fila `{colors.surface}` de 48 con nombre de la Librería en `{typography.body}` y un ícono de «abrir fuera» `{colors.accent}` a la derecha. Sin precios ni disponibilidad. Variante **evento** (`store-event-row`, Descubrir): ícono de calendario, «Librería · ciudad» y fecha en `{typography.meta}` `ink-secondary`, título del evento en `{typography.body}`, ícono «abrir fuera»; sin precios ni descuentos. Referencia: [`mockups/key-descubrir.html`](mockups/key-descubrir.html).
- **Tarjeta de estadística** (`stat-card`) — También se usa para el avance de Metas (anual: Libros Leídos / Meta con Barra de progreso; diaria: minutos de hoy / Meta). `{colors.surface}`, `{rounded.card}`; cifra en `{typography.headline}` 24 (Literata, cifras tabulares) y etiqueta en `{typography.meta}` `ink-secondary`. Tres en fila solo si caben a 24; si no, dos columnas (2 + 1 a lo ancho).
- **Gráfica de Estadísticas** (`stat-chart`) — Barras `{colors.accent}` sobre `{colors.surface-raised}`, sin leyenda de colores múltiples. Días «L M X J V S D» en `{typography.label}`; el día de hoy lleva la etiqueta «Hoy» en 700 en vez de la inicial (forma, no solo color). Los días en 0 muestran una marca base `{components.stat-chart.zeroMark}`. [ASSUMPTION] Forma de las gráficas de mes y año pendiente (ver Open Questions).
- **Wordmark** (`wordmark`) — Ver Brand & Style.
- **Anillo de foco** (`focus-ring`) — 3 px sólido, separación 2 px (como el `focusStyles.ring` existente), ≥ 3:1 contra su fondo (ver regla arriba y tabla de Colors).
- **Pendientes:** Widget y Live Activity (H3) no tienen diseño visual; Escáner, Resumen de importación y Perfil no tienen maqueta.

## Do's and Don'ts

| Do | Don't |
|---|---|
| Amarillo solo como relleno, con texto `{colors.on-primary}` | Amarillo como texto, ícono o borde sobre fondo claro (única excepción: el anillo del Temporizador, redundante con las cifras) |
| Morado (`{colors.accent}`) para lo interactivo: enlaces, progreso, estrellas | Morado como relleno de botones grandes (eso es amarillo) |
| Lo elegido con un límite ≥ 3:1 (relleno `{colors.selected-fill}` o borde `{colors.accent}`) y su check o píldora | Pestaña activa, segmento o chip elegido distinguidos solo por el tono |
| Literata solo para títulos de libro, títulos grandes y wordmark | Literata en botones, etiquetas, cifras de ranking o párrafos de interfaz |
| Jerarquía de interfaz con tamaño, color y pesos reales de Nunito | Pesos falsos (no cargados) o bajar la opacidad del texto |
| Un Botón primario por pantalla; el secundario nunca más ancho | Varios botones amarillos compitiendo |
| Chip de Estado con color **y** nombre | Estado comunicado solo por color o solo por ícono |
| Área táctil de 48 aunque el dibujo sea menor | Controles tocables de menos de 48 sin `hitArea` |
| Resplandores solo de noche y solo decorativos | Resplandores en modo claro o con significado |
| Sombras y resplandores desde tokens | Hex sueltos en sombras |
| Píldoras y tarjetas de 24 px, íconos duotono 2.2 px | Esquinas rectas, íconos de relleno plano o de trazo fino |
| Verificar 4.5:1 en todo texto nuevo, 3:1 en bordes funcionales, anillo de foco y selección | Bajar de 13 px o usar `{colors.border}` como único límite de un campo |
| Sobriedad: la app es una estantería tranquila | Banners de compra, confeti, badges de notificación (PRD SM-C1) |
