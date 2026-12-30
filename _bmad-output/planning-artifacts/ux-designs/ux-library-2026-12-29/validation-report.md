# Informe de validación — Readi

- **DESIGN.md:** `_bmad-output/planning-artifacts/ux-designs/ux-library-2026-12-29/DESIGN.md`
- **EXPERIENCE.md:** `_bmad-output/planning-artifacts/ux-designs/ux-library-2026-12-29/EXPERIENCE.md`
- **Fecha de ejecución:** 2026-12-30T05:19:39Z

## Veredicto general

El par `DESIGN.md` + `EXPERIENCE.md` sirve como contrato para arquitectura e historias. Los tokens están completos, cada color tiene su par claro/oscuro y los contrastes declarados coinciden con un recálculo independiente. Las 61 referencias `{path.to.token}` resuelven, los tres UJ tienen Key Flow con protagonista, clímax y fallos, y la forma de ambas espinas es canónica. Hay dos riesgos para quien construya a partir de las espinas: seis maquetas de pantallas clave en `.working/` que ninguna espina enlaza (la Open Question 5 incluso dice que no existen), y Chips interactivos con un alto por debajo del área táctil mínima que exige el propio Accessibility Floor. El resto son huecos de estados y componentes en FR secundarios (importar, reportar, Prestado, cita con cámara) que conviene cerrar antes de las historias de H3 y H4.

Las revisiones adicionales cambian el panorama. La de accesibilidad encuentra un crítico que no es de las espinas sino del build: la web se publica con `<html lang="en">`. Además muestra que varias promesas del Accessibility Floor (48 de área táctil, letra al 200 % «sin truncar», barra inferior en dos líneas) no se pueden cumplir con los componentes tal como están especificados, y que hay pares de color que se usan en la interfaz pero no están en la tabla y fallan (borde de campo en hoja de noche, foco sobre el Toast, pestaña activa). También detecta que las flechas del Selector de Estado guardarían Estados intermedios y que el «Deshacer» de 5 s es un límite de tiempo. La revisión visual confirma que las maquetas clave son fieles a los tokens, pero que falsean la negrita de Varela Round, no tienen Prestado en la Ficha, dejan sin dibujar iPad y la web ancha, y tres pantallas no tienen modo oscuro.

Tras eliminar duplicados entre las tres revisiones quedan 79 hallazgos: crítico 1 · alto 13 · medio 32 · bajo 33 (de 88 en bruto: crítico 1 · alto 14 · medio 34 · bajo 39). Ninguna categoría de la rúbrica está rota; solo la cobertura de referencias visuales es escasa. Antes de construir pantallas conviene cerrar las decisiones de navegación en iPad y web ancha, el lugar del control Prestado y las reglas de letra grande y área táctil.

## Veredictos por categoría

- Cobertura de flujos — adecuado
- Completitud de tokens — adecuado
- Cobertura de componentes — adecuado
- Cobertura de estados — adecuado
- Cobertura de referencias visuales — escaso
- Exceso y sobreespecificación — sólido
- Disciplina de herencia — adecuado
- Ajuste de forma — sólido

## Hallazgos por severidad

Conteo tras eliminar duplicados: crítico 1 · alto 13 · medio 32 · bajo 33 (total 79).

### Crítico (1)

**[Accesibilidad]** — C-1 — La web se publica con `<html lang="en">` (§ `dist/index.html`, `dist/+not-found.html`, `dist/_sitemap.html`; falta `app/+html.tsx`; EXPERIENCE.md § Foundation)
WCAG 3.1.1 (A). NVDA, JAWS, VoiceOver y TalkBack leen toda la interfaz en español con fonética inglesa. Afecta a todas las pantallas web.
Arreglo: Crear `app/+html.tsx` con `<html lang="es-CO">`; añadir al Accessibility Floor «Web: `lang="es-CO"`; `document.title` por ruta»; prueba que falle si el HTML exportado no lleva `lang="es`.

### Alto (13)

**[Rúbrica · Cobertura de componentes + Accesibilidad + Visual]** — Chips interactivos por debajo del área táctil mínima (§ DESIGN.md L207, L190–L194, L423; EXPERIENCE.md L171)
`chip-filtro` declara `minHeight: 36px` y los Chips del Selector heredan ≈ 28–30 px, mientras el Accessibility Floor exige `{spacing.target-min}` 48. Afecta UJ-1 pasos 3 y 4. (Consolida H-2 de accesibilidad, las estrellas de 28 px y las áreas táctiles del informe visual.)
Arreglo: `minHeight: '{spacing.target-min}'` en `chip-filtro` y en una variante `chip-estado-selector`, o declarar un área ampliada (`hitSlop` / `::before`) de 48 alrededor del chip visual; lo mismo para Chip de Racha y Chip de Lista; enlace de autor con `min-height: 48px`; estrellas de 40 visibles con área de 48 y `accessibilityRole="adjustable"`.

**[Rúbrica · Cobertura de referencias visuales]** — Seis maquetas de pantallas clave sin enlazar; OQ5 dice que no existen (§ EXPERIENCE.md L253; `.working/key-*.html`)
`key-leyendo`, `key-sesion`, `key-biblioteca`, `key-ficha`, `key-descubrir` y `key-screens-index`, posteriores a la última edición de las espinas. La Open Question 5 afirma «Solo hay maquetas de dirección». Quien construya la UI no sabrá que existen.
Arreglo: Promoverlas a `mockups/`, enlazarlas en línea (IA, State Patterns, UJ-1/2/3, Descubrir) diciendo qué ilustran, y reescribir OQ5 con lo que falta (Escáner, Resumen de importación, Perfil, Widget, Live Activity).

**[Accesibilidad]** — H-1 — La pestaña activa se distingue solo por el tono (§ DESIGN.md § Barra inferior; maquetas `.tab.on`)
`accent` vs `ink-secondary` = 1.20:1 / 1.14:1; la píldora `accent-tint` contra la barra da 1.18 / 1.27. Falla 1.4.1 y 1.4.11. Los adultos mayores son quienes más dependen de saber «dónde estoy».
Arreglo: Píldora activa con ≥ 3:1 contra la barra (rellena `{colors.accent}` con ícono `{colors.on-racha}`, o borde de 2 px `{colors.accent}`); opcional ícono activo relleno. Mantener `aria-current="page"`.

**[Accesibilidad]** — H-9 — El borde de los campos desaparece dentro de una hoja de noche (§ DESIGN.md § Colors (`field-border-dark #7A7199`) + § Hoja (`surface-lifted-dark #342C55`))
2.84:1: no cumple 1.4.11 en hojas con campos («Crear una Lista», nombre de Lista).
Arreglo: Subir `field-border-dark` (p. ej. `#8F86B3`: 3.80 / 4.92) o campos con fondo `surface-dark` en hojas; añadir el par a la tabla de Colors.

**[Accesibilidad]** — H-7 — El anillo de foco no se ve sobre el Toast (§ DESIGN.md § Anillo de foco y Toast; EXPERIENCE.md § Toast)
3.04:1 en claro y 1.86:1 en oscuro sobre «Deshacer», la acción más sensible al tiempo.
Arreglo: Token `focus-ring-on-inverse` (`{colors.primary}` en Toast claro, `#7B3FE4` en Toast oscuro) y regla general: el anillo da ≥ 3:1 contra su fondo.

**[Accesibilidad]** — H-3 — Las etiquetas de la barra inferior no caben, ni en dos líneas (§ EXPERIENCE.md § Accessibility Floor; DESIGN.md § Barra inferior)
«Biblioteca» y «Descubrir» no se parten; a 200 % «Biblioteca» ocupa ≈ 140 px en columnas de ≈ 67 px. La promesa de la espina no se puede cumplir.
Arreglo: iOS: `maxFontSizeMultiplier` ≈ 1.3 + Large Content Viewer; Android: mismo límite + etiqueta al mantener pulsado; web con zoom: solo ícono con `aria-label` o riel lateral. Medir a 320/360/390 px.

**[Accesibilidad]** — H-4 — No hay reglas por componente para letra grande (§ EXPERIENCE.md § Accessibility Floor; maquetas `.top`, `.tiles.three`, `.timer`, `.ses-btns`)
Dynamic Type llega a AX5 (≈ 310 %); la espina solo habla de 200 %. Cabecera, tres Tarjetas de estadística, cifras del Temporizador y botones de Sesión desbordan o se tapan.
Arreglo: Tabla «Letra grande» por componente (Racha a su línea, Tarjetas a una columna desde 130 %, Temporizador con tope ≈ 1.5, botones apilados desde 150 %, qué pasa de 200 % a AX5). Probar en iPhone SE AX3 y Android 360 dp 200 %.

**[Accesibilidad]** — H-5 — Las flechas en el Selector de Estado guardarían y cerrarían la hoja (§ EXPERIENCE.md § Interaction Primitives + § Selector de Estado; `key-ficha.html`)
Con semántica de radio, la flecha selecciona; si seleccionar guarda y cierra, pasar de «Leyendo» a «Leído» guarda un Estado intermedio. Falla 3.2.2; UJ-1 paso 7 no se completa bien con teclado.
Arreglo: Selector como lista de botones con foco itinerante: flechas mueven solo el foco, Enter/Espacio guarda. Quitar «flechas mueven la selección dentro del Selector» de la espina; `aria-modal="true"` en la hoja.

**[Accesibilidad]** — H-6 — «Deshacer» en 5 s es inalcanzable para muchos (§ EXPERIENCE.md § Selector de Estado y § Toast)
Límite de tiempo (2.2.1, A): el anuncio consume parte de los 5 s y el foco no está en el Toast. El aviso de «Prestado oculto» vive solo en el Toast.
Arreglo: No ocultar con foco o puntero encima; ≥ 10 s o hasta cerrar con lector activo; respetar «Tiempo para actuar» de Android; anuncio «Guardado en Tengo. Deshacer disponible.»; Ctrl/Cmd+Z; «Prestado a … (oculto en este Estado)» persistente en la Ficha.

**[Accesibilidad]** — H-8 — La app está bloqueada en vertical (§ `app.json` (`"orientation": "portrait"`); EXPERIENCE.md § Responsive & Platform)
1.3.4 (AA): quien tiene el dispositivo montado en horizontal no puede usarla; contradice el diseño para iPad.
Arreglo: Permitir ambas orientaciones (al menos iPad y tablet Android) y especificar el layout horizontal del teléfono; limitar solo el Escáner si hace falta.

**[Visual]** — Negrita falsa en Varela Round en todos los títulos de sección (§ `h2.t-title` en todas las maquetas; `.tile .fig small`)
Estilo computado `Varela Round 20px 700`: el navegador falsea la negrita, justo lo que prohíbe DESIGN § Typography. Se ve en todas las capturas.
Arreglo: `font-weight:400` en `.t-title` y `.tile .fig small` o reset global; en código, el `Text` de `src/ui` ignora `fontWeight` con Varela Round.

**[Visual]** — La Ficha no tiene Prestado y el menú «…» no está definido (§ `key-ficha.html`)
La tabla de Superficies pide Prestado en la Ficha y State Patterns «Prestado a … desde …» bajo el Chip; no hay control. Hay un «…» en la cabecera sin contenido en las espinas.
Arreglo: Fila «Prestado» (interruptor o Enlace) con variante «Prestado a Laura desde el 3 de enero»; definir en EXPERIENCE qué va en «…» o quitarlo.

**[Visual]** — No hay diseño para iPad ni pantallas anchas (§ todas las maquetas a 820 px)
EXPERIENCE § Responsive pide columna centrada, Ficha a dos columnas, Biblioteca en cuadrícula, formularios ≤ 480 y riel lateral ≥ 1024: nada está dibujado. No se puede validar la barra estirada, el botón Agregar ni el Temporizador apaisado.
Arreglo: Lienzos de iPad 820 × 1180 (Ficha, Biblioteca, Leyendo) y web ≥ 1024 con riel; mientras tanto, barra con ancho máx ≈ 480 centrada, escrito en DESIGN § Barra inferior.

### Medio (32)

**[Rúbrica · Cobertura de flujos]** — FR de varios pasos sin flujo (§ EXPERIENCE.md § Information Architecture, L43–L55)
Importar Goodreads/CSV (FR-26/27), Borrar cuenta (FR-2), Seguir autor y agregar a «Quiero» (FR-24), Capturar cita con cámara (FR-23), Prestado (FR-10) y Reportar (FR-8) solo aparecen como fila de IA o de State Patterns. Quien construya esas historias tendrá que inventar la secuencia y el punto de éxito.
Arreglo: Agregar flujos cortos (3–6 pasos + clímax + fallo) al menos para Importar, Borrar cuenta y Prestado; los demás como lista de pasos dentro de Component Patterns.

**[Rúbrica · Completitud de tokens + Visual]** — Sombras con hex literales fuera de tokens (§ DESIGN.md § Elevation & Depth, L385–L390)
`#7B3FE414`, `#7B3FE421`, `#0000004D`, `#1D172933`, `#1D172912` y `#E0A80055`; este último usa un amarillo `#E0A800` ajeno a la paleta. El código copiará los valores a mano. (Consolida el hallazgo visual de resplandores sin token: `--wm-glow` `#FFD54A66` y `--halo` `#FFD54A44`.)
Arreglo: Tokens de sombra (`colors.shadow-lifted`, `colors.shadow-add` o `components.elevation-*`), derivar la sombra de Agregar de `{colors.primary}` y añadir `glow-wordmark-dark` y `halo-cover-dark`.

**[Rúbrica · Cobertura de componentes + Visual]** — Componentes mencionados sin especificación (§ EXPERIENCE.md L35, L54, L97, L112, L143, L181, L242, L430)
Selector segmentado «Semana · Mes · Año», «Continuar con Google/Apple» (Apple impone guías de marca), botón de menú de la Fila de libro, formulario de Prestado (a quién, fecha), selector de País (FR-13), gráficas de Estadísticas y Widget / Live Activity. (Consolida el hallazgo visual de filas sin acción accesible para Cambiar Estado.)
Arreglo: Filas en ambas tablas, aunque sea «hereda del sistema»; Widget y Live Activity marcados como pendientes para H3.

**[Rúbrica · Cobertura de estados]** — Buscador de la Biblioteca sin resultados (§ EXPERIENCE.md L41, L100, L132)
«Sin resultados» solo cubre la superficie Búsqueda.
Arreglo: Fila «No tienes Libros que coincidan con “…”.» + acción «Buscar en el Catálogo».

**[Rúbrica · Cobertura de estados]** — Estados en curso de Importar y todos los de Exportar (§ EXPERIENCE.md L142, L244)
No se dice qué ve el Lector mientras se procesa un CSV grande ni si puede salir; Exportar no tiene en curso, fallo ni sin conexión.
Arreglo: Filas para «Importando…» (progreso, bloquea o no), Exportar en curso y Exportar fallido.

**[Rúbrica · Cobertura de estados]** — Reportar (FR-8) sin confirmación ni estado (§ EXPERIENCE.md L43)
No hay reporte enviado ni ya reportado.
Arreglo: Hoja con motivo + Toast «Gracias, lo revisaremos.» + estado ya reportado.

**[Rúbrica · Cobertura de estados]** — Cita con cámara (FR-23) sin fallo de reconocimiento ni edición (§ EXPERIENCE.md L45, L147)
Solo se cubre el permiso negado; el PRD exige edición previa al guardado.
Arreglo: «No pudimos leer el texto» con «Reintentar» / «Escribirla a mano» y revisión editable antes de guardar.

**[Rúbrica · Cobertura de estados + Visual]** — El Resumen no acepta % y muestra cifras antes de confirmar (§ `key-sesion.html` «Sesión terminada»)
FR-15 pide página o %; ya se ven páginas, % y Racha sin confirmar; falta «página menor que la inicial». (Consolida el hallazgo de rúbrica sobre la página final.)
Arreglo: Control «Página · %», dos pasos o declarar recálculo en vivo; estado de error con ícono y texto; regla para página > total y Libro sin páginas.

**[Rúbrica · Cobertura de referencias visuales]** — La referencia de composición sigue siendo Nocturno (§ EXPERIENCE.md L65, L120; DESIGN.md L307)
`direction-nocturno.html` usa la paleta anterior (ámbar y ciruela) y una barra inferior descartada.
Arreglo: Cambiar por `key-leyendo.html` y `key-sesion.html`; Nocturno solo como antecedente en Brand & Style.

**[Rúbrica · Disciplina de herencia]** — Claves de componente en inglés sin mapeo al español (§ DESIGN.md L171–L296 vs L405–L432)
`notice-banner` = Aviso en línea, `store-row` = Fila de Librería, `add-button`, `sheet`, `timer-ring`, `rating-stars`… Una extracción automática no puede unir token y comportamiento.
Arreglo: Clave entre paréntesis en cada viñeta («**Aviso en línea** (`notice-banner`)») o tabla de equivalencias.

**[Accesibilidad]** — M-1 — Texto de éxito sobre Aviso en línea a 4.34:1 (§ DESIGN.md § Colors (`success`) + Aviso en línea (`surface-raised`))
Falla 1.4.3 en claro.
Arreglo: Oscurecer `success` a `#1A7346` o prohibir texto de estado sobre `surface-raised`.

**[Accesibilidad]** — M-2 — Texto con opacidad en los conteos de los chips (§ `key-biblioteca.html`, `key-leyendo.html` (`.fchip b{opacity:.85}`))
Conteo del chip seleccionado a 3.80:1.
Arreglo: Regla en § Colors: nunca bajar la opacidad de un texto; conteo en el color del chip.

**[Accesibilidad + Visual]** — M-3 — Gráfica de Estadísticas: «hoy» solo por color y sin alternativa (§ `key-leyendo.html`; DESIGN.md § Tarjeta de estadística)
Hoy se marca solo con color; `aria-label` en `div` genérico no se expone; «L M M J V S D» repite «M». (Consolida el hallazgo visual de iniciales de los días.)
Arreglo: Marcar hoy con forma o «Hoy»; «Lu Ma Mi…» o «L M X J…»; gráfica como `role="img"` con resumen completo o tabla de datos.

**[Accesibilidad]** — M-13 — La tira de Chips de filtro esconde Estados (§ `key-biblioteca.html`, `key-leyendo.html`; EXPERIENCE.md § Chip de filtro)
«Leído», «Abandonado» y «Prestado» quedan fuera de vista; a 200 % solo se ven uno o dos.
Arreglo: `flex-wrap` desde 130 % o sin ancho; si hay desplazamiento, que el foco lo siga y anunciar «7 filtros».

**[Accesibilidad]** — M-14 — Títulos de libro cortados a 2 líneas en filas (§ DESIGN.md § Typography)
A 200 % la elipsis quita el título a quien agrandó la letra.
Arreglo: Sin límite de líneas desde 150 %; 3 líneas por debajo; nombre accesible completo.

**[Accesibilidad]** — M-19 — El buscador solo tiene placeholder como etiqueta (§ DESIGN.md § Buscador; `key-biblioteca.html`)
Contradice la regla propia; a 200 % el placeholder se corta.
Arreglo: Nombre accesible «Buscar en tu Biblioteca», placeholder corto, «Borrar búsqueda» ≥ 48.

**[Accesibilidad]** — M-7 — Barra fija, botón Agregar y Toast pueden tapar el foco (§ EXPERIENCE.md § Barra inferior y Toast; DESIGN.md § Botón Agregar)
WCAG 2.4.11 en web, más a 200 %.
Arreglo: `scroll-padding-bottom` = barra + saliente de Agregar + Toast; el Toast no se coloca sobre el foco.

**[Accesibilidad]** — M-8 — Hojas sin salida accesible en móvil (§ EXPERIENCE.md § Hoja)
Con VoiceOver/TalkBack «tocar fuera» no es alcanzable y arrastrar no está disponible.
Arreglo: Botón «Cerrar» ≥ 48, `accessibilityViewIsModal` + `onAccessibilityEscape`, atrás de Android cierra, foco al título al abrir.

**[Accesibilidad]** — M-6 — Faltan mensajes de estado para cambios sin foco (4.1.3) (§ EXPERIENCE.md § Chip de filtro, § Buscador, § State Patterns)
Al filtrar o buscar no se anuncia el número de resultados; en web las acciones se deshabilitan en silencio sin conexión.
Arreglo: Región `polite` / `announceForAccessibility` con «14 Libros en Quiero», «8 resultados…», «Sin conexión…», «Conexión recuperada».

**[Accesibilidad]** — M-9 — Leyendo no tiene título de pantalla (§ `key-leyendo.html`; EXPERIENCE.md § Accessibility Floor)
El lector anuncia el título del libro y no «Leyendo»; falta `document.title` por ruta (2.4.2).
Arreglo: `h1` «Leyendo» (puede estar oculto), libro como nivel 2, «Lo que estás leyendo» como encabezado; `document.title` = «Leyendo · Readi», etc.

**[Accesibilidad]** — M-10 — Etiquetas ambiguas en Descubrir y enlaces externos (§ `key-descubrir.html`; EXPERIENCE.md § Enlace)
Varios «Guardar en Quiero» indistinguibles; eventos que abren fuera solo con ícono.
Arreglo: «Guardar Los nombres de Feliza en Quiero»; eventos con «abre en el navegador»; ranking con puesto, título, autor y conteo.

**[Accesibilidad]** — M-11 — 13 px lleva información importante (§ DESIGN.md § Typography (`label`))
Progreso, autor, etiquetas de campo y de estadística a 13 px en `ink-secondary`: lo más difícil para lectores mayores.
Arreglo: `label` solo para la barra y marcas secundarias; lo demás en `{typography.meta}` 15 px; probar con usuarios 60+.

**[Accesibilidad]** — M-12 — Varela Round ignora «Texto en negrita» del sistema (§ DESIGN.md § Typography)
Un solo peso: el ajuste no hace nada o se falsea; tampoco hay énfasis para el Toast.
Arreglo: Detectar el ajuste y cambiar a una redondeada con pesos (p. ej. Nunito 400/700) o a la del sistema, o elegirla desde ya.

**[Accesibilidad]** — M-15 — Aviso «solo con conexión» demasiado discreto (§ EXPERIENCE.md § Solo con conexión (web); § Botón primario)
Los botones deshabilitados nativos no reciben foco y el motivo no se oye.
Arreglo: `aria-disabled="true"` + `aria-describedby`; anunciar el cambio; Aviso al inicio de cada pantalla y en el orden de foco.

**[Visual]** — Tres de las cinco pantallas sin modo oscuro (§ Biblioteca, Ficha (con hoja), Descubrir)
Sin probar los cinco Estados en oscuro, la hoja sobre `surface-lifted-dark` y la píldora del filtro.
Arreglo: Añadir la pareja oscura de las tres.

**[Visual]** — El Botón secundario compite en tamaño con el primario (§ Ficha («Empezar a leer» / «Agregar a lista»); Sesión («Pausar» / «Terminar»))
EXPERIENCE dice que nunca compite; DESIGN § Temporizador los pide a lo ancho uno junto al otro: contradicción entre espinas.
Arreglo: Ficha: secundario compacto o Enlace; Sesión: Terminar flex 2, Pausar flex 1; alinear las dos espinas.

**[Visual]** — Las maquetas no muestran estados (§ las cinco maquetas)
Solo camino feliz: faltan Toast «Deshacer», Leyendo vacío, filtro sin Libros, Descubrir vacío y con Esqueleto, Aviso de «Dónde comprarlo».
Arreglo: Tira de estados por pantalla; empezar por el Toast y Leyendo vacío.

**[Visual]** — Barra inferior visible en la Ficha, que no es raíz (§ `key-ficha.html`)
EXPERIENCE no dice qué pasa en pantallas empujadas; la maqueta decide sola.
Arreglo: Adoptar: «visible en pantallas empujadas dentro de una pestaña; oculta en pantalla completa y hojas».

**[Visual]** — «+ Quiero» dentro de la Fila de libro en Descubrir (§ `key-descubrir.html` «Novedades de tus autores»)
Invención: la fila lleva Chip de Estado, no botón; el botón de 110 px corta títulos a 360 px.
Arreglo: Adoptar como «Fila de libro con acción» con ícono «+» 48 × 48 o Enlace; Chip de Estado si ya está en la Biblioteca.

**[Visual]** — Ranking numerado con conteos exactos (§ `key-descubrir.html` «Lo más guardado en Colombia»)
Puesto, conteos y «este mes» no existen en las espinas; OQ1c exige conciliar con NFR-5; roza lo competitivo; números en Literata.
Arreglo: Rangos redondeados («Más de 1.000 Lectores…»), sin puestos o en Varela `ink-secondary`; llevar la regla de redondeo al PRD.

**[Visual]** — «Dónde comprarlo» con cinco filas antes de las notas (§ `key-ficha.html`)
El bloque de compra domina la Ficha de un Libro que ya se lee.
Arreglo: Notas antes en Tengo/Leyendo/Leído; 3 Librerías + «Ver las 5»; orden por Estado en EXPERIENCE.

**[Visual]** — «Lo que estoy leyendo» en primera persona (§ encabezado de la tarjeta del Libro actual)
Rompe el tuteo del resto de la app.
Arreglo: «Estás leyendo» o quitar el encabezado; «También estás leyendo» abajo.

### Bajo (33)

**[Rúbrica · Cobertura de flujos]** — UJ-2 pasos 1–2 se apartan del PRD sin nota (§ EXPERIENCE.md L202–L203 vs PRD §2.3 UJ-2)
En el PRD, Yeison toca el Libro actual y luego «Empezar»; en la espina toca «Empezar a leer» desde Leyendo. Es razonable pero no está anotado como desviación.
Arreglo: Nota `[ASSUMPTION]` o una línea que diga que el atajo reemplaza el paso del PRD.

**[Rúbrica · Completitud de tokens]** — «Chip de Estado en tarjetas, 13 px» sin token (§ DESIGN.md L410 vs L190–L194)
`chip-estado` usa `{typography.chip}` de 14 px.
Arreglo: Variante `chip-estado-sm` con `{typography.label}` o eliminar la excepción.

**[Rúbrica · Completitud de tokens]** — Medidas de componente solo en la prosa (§ DESIGN.md L419, L420, L427, L280)
Diámetro de 236 px y grosor del anillo del Temporizador, íconos de 22–23 px de la barra y «+» de 28 px.
Arreglo: Pasarlas al frontmatter de su componente.

**[Rúbrica · Cobertura de componentes]** — Cinco componentes sin entrada en el frontmatter (§ DESIGN.md L171–L296 vs L419–L430)
Selector de Estado, Estado vacío, Esqueleto, Tarjeta de estadística y la variante riel lateral de la Barra inferior.
Arreglo: Agregar sus entradas con las referencias que ya usa la prosa.

**[Rúbrica · Cobertura de componentes]** — Toast listado en el nivel «Elevada» (§ DESIGN.md L385 vs L421)
Figura con `{colors.surface-lifted}` pero usa `{colors.toast-bg}` invertido.
Arreglo: Quitarlo de la fila Elevada o aclarar que solo hereda la sombra.

**[Rúbrica · Cobertura de estados]** — Autor sin estado sin conexión ni bibliografía vacía (§ EXPERIENCE.md L131, L136)
Aparece en carga remota pero no en la lista de lo que necesita red.
Arreglo: Agregar Autor a la fila sin conexión y una fila de vacío.

**[Rúbrica · Cobertura de estados]** — Cuándo se pide el permiso de notificaciones (§ EXPERIENCE.md L148)
Solo está cubierto el permiso negado (FR-25).
Arreglo: «Se pide al seguir el primer autor, nunca al abrir la app».

**[Rúbrica · Cobertura de referencias visuales]** — Seis exploraciones descartadas sin mención (§ `.working/`)
`color-themes-1/2`, `direction-editorial/sereno/vibrante`, `directions-index`.
Arreglo: Nombrarlas una vez como descartadas o aceptarlas como trabajo interno.

**[Rúbrica · Exceso y sobreespecificación]** — Estado de implementación dentro de la tabla de IA (§ EXPERIENCE.md L35–L57)
«existe (Épica 1)», «existe (parcial)» quedará desactualizado.
Arreglo: Sacarlo de la tabla o dejarlo solo en `sprint-status`.

**[Rúbrica · Exceso y sobreespecificación]** — Medidas repetidas entre prosa y frontmatter (§ DESIGN.md L413–L419)
92 × 138, 156 × 232, 40 × 60, 52 × 30, relleno 10/12: dos fuentes de verdad.
Arreglo: Citar el token del componente en vez del número.

**[Rúbrica · Disciplina de herencia]** — «Libro actual» con mayúscula sin estar en el Glosario (§ EXPERIENCE.md L38, L61; DESIGN.md L413)
No está en el PRD §3.
Arreglo: Definirlo una vez o escribirlo en minúscula.

**[Rúbrica · Disciplina de herencia]** — Dos nombres para la hoja de Resultado (§ EXPERIENCE.md L49, L191)
«Resultado del Libro (hoja)» vs «hoja de Resultado».
Arreglo: Un solo nombre.

**[Accesibilidad]** — L-1 — La pista de progreso no se distingue de la tarjeta (§ Barra de progreso en Tarjeta, Ficha, Metas; gráfica)
1.12 / 1.16 contra `surface`; los días en 0 son invisibles.
Arreglo: Borde de 1 px `{colors.field-border}` o pista con ≥ 3:1; «0» o marca base en días vacíos.

**[Accesibilidad]** — L-6 — El anillo del Temporizador contradice la regla del amarillo (§ DESIGN.md § Temporizador vs § Do's and Don'ts)
Trazo amarillo sobre pista clara (1.32:1).
Arreglo: Excepción explícita en el Don't o avance `{colors.accent}` en claro.

**[Accesibilidad]** — L-2 — Temporizador: anuncios y abreviaturas (§ EXPERIENCE.md § Temporizador; `key-sesion.html`)
No dice cómo se anuncia pausa/fin; «1 h 25» se lee «uno hache veinticinco»; Live Activity sin especificación accesible.
Arreglo: `announceForAccessibility("Sesión en pausa: 18 minutos")`; «Pausar» ↔ «Reanudar»; etiquetas en palabras; Live Activity etiquetada.

**[Accesibilidad]** — L-7 — Wordmark con `aria-label` que no se expone (§ maquetas; EXPERIENCE.md § Wordmark)
`aria-label` en `span` genérico se ignora.
Arreglo: `role="img"` + `aria-label="Readi"`; decidir la pronunciación de marca.

**[Accesibilidad]** — L-10 — El Chip de Racha no parece botón (§ EXPERIENCE.md § Chip de Racha)
Se ve como insignia y sin rol de botón no se ofrece.
Arreglo: Rol botón con «Racha de 5 días. Ver Estadísticas», o quitarle la acción.

**[Accesibilidad]** — L-3 — «Reducir movimiento» no cubre todo (§ EXPERIENCE.md § Accessibility Floor)
Faltan desplazamiento suave, entrada de Toast y hojas, anillo y barras animados.
Arreglo: Desplazamiento instantáneo, fundido ≤ 100 ms o nada, sin interpolar; regla medible.

**[Accesibilidad]** — L-4 — Idioma de partes y abreviaturas (§ Catálogo, importados de Goodreads; abreviaturas)
Títulos en inglés con fonética española (3.1.2); abreviaturas deletreadas.
Arreglo: `lang` / `accessibilityLanguage` si el Catálogo trae idioma; etiquetas sin abreviaturas.

**[Accesibilidad]** — L-5 — Pantalla «La app ya está abierta en otra pestaña» (§ EXPERIENCE.md § Pestaña bloqueada)
Sin foco ni título; «Recargar» no explica que hay que cerrar la otra pestaña.
Arreglo: `document.title` propio, foco al encabezado, «Cierra la otra pestaña y toca Recargar».

**[Accesibilidad]** — L-8 — Las maquetas no sirven como referencia de roles (§ las cinco `key-*.html`)
`<a>` sin `href`, `span role="button"` sin `tabindex`, `aria-checked` sin rol, filas `div` sin acción.
Arreglo: Tabla de rol/nombre/estado por componente en el Accessibility Floor; nota «semántica no normativa» en cada maqueta.

**[Accesibilidad + Visual]** — L-9 — Portadas: texto pequeño y redundante (§ maquetas (`.cover .ca` 11 px); DESIGN.md § Portada)
Repite título y autor; se recorta al escalar y se lee dos veces. (Consolida el hallazgo visual del texto de portadas a 11 px y Literata 700.)
Arreglo: Portadas `aria-hidden`; la portada de texto de respaldo no escala; rotular las maquetas como «imagen de Catálogo» y añadir un ejemplo de portada de texto según la espina.

**[Visual]** — Cifras de las tarjetas de estadística a 20 px en vez de 24 (§ `key-leyendo.html` `.tiles.three .fig`)
DESIGN pide `{typography.headline}`; «Tiempo esta semana» se parte en tres líneas.
Arreglo: 24 px con etiquetas cortas o dos columnas; o declarar `stat-figure-sm`.

**[Visual]** — Títulos de libro en Literata por debajo de `book-title-sm` (§ hoja «Cambiar Estado»; subtítulo de «Sesión terminada»)
15 px 600; el mínimo es 17.
Arreglo: Subir a 17 o definir `book-title-xs`.

**[Visual]** — Título del Libro actual a 24 px sin token (§ `key-leyendo.html` `.card.current`; Ficha)
La variante no tiene tamaño declarado; se ve bien.
Arreglo: Adoptar en la espina: Libro actual y Ficha usan `{typography.headline}` 24.

**[Visual]** — Espaciado fuera de la escala de 4 (§ hoja de estilos común)
`10px` ×17, `6px` ×8, `18px` ×5 fuera del buscador, `2px`, `7px`.
Arreglo: Separación de tarjetas a 12, `gap:6px` a 4 u 8, 18 solo en buscador y campo de página.

**[Visual]** — La Sesión no tiene una salida visible (§ Sesión activa)
Confía en el atrás del sistema; el Lector puede sentirse atrapado.
Arreglo: Botón «Minimizar» arriba a la izquierda, etiqueta «Volver sin terminar la sesión».

**[Visual]** — Evento de Librería como variante nueva (§ `key-descubrir.html`)
Patrón nuevo, bien resuelto y sin precios.
Arreglo: Adoptar en DESIGN «Fila de Librería — variante evento».

**[Visual]** — «Mis Listas» en una sola fila y orden sin definir (§ `key-biblioteca.html`)
Agrupa las Listas y añade una etiqueta de orden que las espinas no definen.
Arreglo: Adoptar la fila agrupada y definir «Mis Listas»; definir órdenes como control de 48 o quitar.

**[Visual]** — Chip de Estado con chevron en la Ficha (§ `key-ficha.html`)
DESIGN no describe la señal de que se puede tocar; la maqueta la inventa y funciona.
Arreglo: Adoptar en DESIGN: chevron 14 px y área de 48 en la Ficha.

**[Visual]** — Texto de ayuda en la hoja del Selector (§ hoja «Cambiar Estado»)
No está en las espinas y es redundante con el Toast.
Arreglo: Solo las primeras 3 veces o quitarlo; decidir en EXPERIENCE.

**[Visual]** — Términos del Glosario en minúscula (§ Biblioteca, Descubrir, Ficha, Leyendo)
«48 libros», «lectores», «librería», «Libros leídos en 2026»; la propia espina no es consistente.
Arreglo: Decidir en EXPERIENCE si Libro, Lector y Librería van con mayúscula; mínimo «Libros Leídos en 2026».

**[Visual]** — El marco de teléfono es de 360 px, no de 390 (§ `.screen{width:360px}`)
Todo se ve más apretado que en el iPhone de referencia; «a la derecha» deja de ser cierto al apilar.
Arreglo: 390 × 844 (marco de 410) y texto sin posición.

## Archivos de revisión

- `review-rubric.md`
- `review-accesibilidad.md`
- `review-visual.md`
