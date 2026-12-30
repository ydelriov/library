# Readi — Revisión visual de las pantallas clave

- **Fecha:** 2026-12-30
- **Alcance:** `.working/key-leyendo.html`, `key-biblioteca.html`, `key-ficha.html`, `key-sesion.html`, `key-descubrir.html` y `key-screens-index.html`, comparados con `DESIGN.md`, `EXPERIENCE.md` y `.memlog.md`. Las espinas mandan sobre las maquetas.
- **Método:** se renderizó con Playwright (Chromium) a 820 px (iPad vertical) y a 390 px (iPhone). Se tomaron capturas de página completa y recortes a 2x del modo oscuro. Se auditaron los estilos computados dentro de cada `.phone`: familias, tamaños y pesos de letra, colores de texto y fondo, radios, desbordes, truncados y alto de áreas táctiles. También se comparó el texto de las cinco maquetas con el índice combinado.
- **Capturas:** `/tmp/claude-0/s/717427711512/scratchpad/shots/` (scratchpad; puede borrarse).

## Resumen

Comparten una sola hoja de estilos y los **tokens de color coinciden exactamente con DESIGN.md**. Todos los textos de la interfaz usan colores de la paleta; los únicos colores fuera de token están en el arte de las portadas simuladas (`#FFF4D6`, `#5A1E2B`, `#1F5A2E`). También coinciden:

- los radios «Burbuja»: 24, 28, 14, 8 y píldora;
- los íconos duotono de trazo 2.2 con relleno al 28 %;
- la barra inferior (orden, píldora activa de 52 × 30, etiquetas de 13 px);
- el botón Agregar (60 px, elevado −34 px, anillo de 4 px);
- el temporizador (anillo de 236 px, Varela 56 con cifras tabulares);
- los resplandores, que solo aparecen de noche.

El índice combinado es idéntico en texto a las cinco maquetas.

Las pantallas se sienten modernas, cálidas y de lectores, nada parecidas a Goodreads. Los problemas están en otro lado:

- una negrita falsa de Varela Round en todos los títulos de sección;
- iPad sin diseñar;
- tres de las cinco pantallas sin modo oscuro;
- piezas de comportamiento que faltan (Prestado en la Ficha, página o % en el Resumen, estados);
- varias invenciones que hay que llevar a las espinas o quitar.

**Conteo:** critical 0 · high 3 · medium 10 · low 16 (total 29).

---

## (a) Fidelidad a DESIGN.md

### [high] Negrita falsa en Varela Round en todos los títulos de sección

- **Dónde:** `h2.t-title` en todas las maquetas: «Metas», «Estadísticas» (Leyendo), «Todos» (Biblioteca), «Dónde comprarlo», «Cambiar Estado» (Ficha), las cuatro secciones de Descubrir y el índice. También `.tile .fig small` («de 24», «de 30 min», «min» en el Resumen) sale a peso 600.
- **Problema:** el estilo computado es `Varela Round 20px 700`. `.t-title` no fija `font-weight`, así que hereda la negrita del navegador para `h2`, y `.fig small` hereda el 600 de `.fig`. El navegador falsea la negrita, justo lo que prohíbe DESIGN § Typography («Sin negrita en la interfaz… Nunca pedir fontWeight: 700 a Varela Round»). Se nota en todas las capturas: los títulos de sección se ven más gruesos y borrosos que el resto.
- **Arreglo:** añadir `font-weight:400` a `.t-title` y a `.tile .fig small`, o un reset global de `h1, h2, h3, b, strong` cuando la familia es Varela. En la implementación, el componente `Text` de `src/ui` debe ignorar `fontWeight` cuando la familia sea Varela Round.

### [low] Cifras de las tarjetas de estadística a 20 px en vez de `headline` 24

- **Dónde:** `key-leyendo.html`, `.tiles.three .fig{font-size:20px}` («1 h 25», «52», «37»). En las Metas sí están a 24.
- **Problema:** DESIGN dice que la cifra va en `{typography.headline}`. Además, «Tiempo esta semana» se parte en tres líneas a 360 px, y las tres tarjetas quedan de alto desigual a la vista.
- **Arreglo:** usar 24 px con etiquetas más cortas («Esta semana», «Páginas», «Pág./hora») o pasar a dos columnas (2 + 1 a lo ancho). Si se quiere una variante compacta, que la espina declare `stat-figure-sm`.

### [low] Títulos de libro en Literata por debajo de `book-title-sm`

- **Dónde:** subtítulo de la hoja «Cambiar Estado» (Ficha) y subtítulo «El olvido que seremos» bajo «Sesión terminada» (Sesión): `Literata 15px 600`.
- **Problema:** el token más pequeño para un título de libro es `book-title-sm`, de 17 px.
- **Arreglo:** subir a 17 px, o que DESIGN defina un token `book-title-xs` de 15 px para subtítulos de contexto.

### [low] Título del Libro actual a 24 px sin token propio

- **Dónde:** `key-leyendo.html`, tarjeta `.card.current` (`Literata 24px 600`). Lo mismo en el título de la Ficha.
- **Problema:** `book-card.titleTypography` es `book-title` 20. La variante Libro actual no tiene tamaño declarado. Los 24 px se ven bien.
- **Arreglo:** **adoptar en la espina**: declarar en DESIGN que el Libro actual y la Ficha usan `{typography.headline}` 24 para el título.

### [low] Texto de las portadas simuladas a 11 px y Literata 700

- **Dónde:** `.cover .ca` (autor a 11 px) y título de la portada en `Literata 19px 700` (Leyendo y Ficha).
- **Problema:** si esas portadas representan la **portada de texto** de respaldo (Libro sin imagen), DESIGN pide Literata 600 + autor en `label` 13 px. Si son arte del Catálogo, no aplica.
- **Arreglo:** rotular la maqueta como «imagen de Catálogo». Añadir además un ejemplo de portada de texto según la espina (fondo `surface-raised`, Literata 600, autor a 13 px).

### [low] Resplandores sin token

- **Dónde:** `--wm-glow:0 0 12px #FFD54A66` (la i del wordmark) y `--halo:…0 0 44px #FFD54A44` (portada del Libro actual de noche).
- **Problema:** DESIGN menciona los dos efectos pero no les da valor. El alfa `66` no existe entre los tokens de glow (44 y 55).
- **Arreglo:** **adoptar en la espina**: añadir `glow-wordmark-dark` y `halo-cover-dark` a `colors` y a Elevation, con estos valores (se ven bien en el recorte a 2x).

### [low] Espaciado fuera de la escala de 4

- **Dónde:** hoja de estilos común. Se repiten `10px` (17 veces: separación de `.tiles`, márgenes), `6px` (8), `18px` (5, fuera del buscador), `2px` y `7px`.
- **Problema:** DESIGN § Layout normaliza todo a la escala de 4 salvo 14 (tarjeta) y 18 (buscador). El 10/12 del relleno de la Fila de libro sí está permitido.
- **Arreglo:** cambiar la separación de las tarjetas de estadística a 12 (`spacing.3`), los `gap:6px` a 4 u 8, y dejar 18 solo en el buscador y el campo de página.

### [low] Chips del Selector de Estado a 16 px y 48 de alto

- **Dónde:** hoja «Cambiar Estado» (`.est{min-height:48px;font-size:16px}`).
- **Problema:** `chip-estado` es de 14 px con `paddingY` 5. La maqueta acierta al hacerlos tocables (48), pero no coincide con la espina.
- **Arreglo:** **adoptar en la espina**: que DESIGN § Selector de Estado diga «chips a `{typography.button}` 16 y alto `{spacing.target-min}` dentro de la hoja».

## (b) Fidelidad de comportamiento (EXPERIENCE.md)

### [high] La Ficha no tiene Prestado y el menú «…» no está definido

- **Dónde:** `key-ficha.html`, pantalla izquierda.
- **Problema:** la tabla de Superficies pide en la Ficha «Selector de Estado, **Prestado**, Listas, progreso, calificación, notas, citas, Dónde comprarlo». State Patterns pide «Prestado a … desde …» bajo el Chip de Estado, y el Glosario permite Prestado en Leyendo. La maqueta no tiene ningún control de Prestado. La calificación falta, pero eso es correcto en Leyendo. Además aparece un botón «…» en la cabecera sin contenido definido en las espinas.
- **Arreglo:**
  - añadir bajo «Estado» una fila «Prestado» (interruptor o Enlace «Marcar como Prestado») y una variante con «Prestado a Laura desde el 3 de enero»;
  - definir en EXPERIENCE qué va en «…» (Reportar si es Libro comunitario, Quitar de la Biblioteca, Compartir no) o quitarlo.

### [medium] Tres de las cinco pantallas no tienen modo oscuro

- **Dónde:** Biblioteca, Ficha (incluida la hoja) y Descubrir solo están en claro. El índice lo admite: «Leyendo y la Sesión de lectura van también en modo oscuro».
- **Problema:** el modo Nocturno es la personalidad de la marca y UJ-2 ocurre de noche. Quedan sin probar visualmente:
  - los cinco Estados en oscuro (`estado-*-dark`), que solo aparecen en Biblioteca y Ficha;
  - la hoja sobre `surface-lifted-dark` y la capa de oscurecimiento `.dark .dim`;
  - la píldora del filtro seleccionado en oscuro.
- **Arreglo:** añadir la pareja oscura de Biblioteca, de la Ficha con la hoja abierta y de Descubrir.

### [medium] Áreas táctiles por debajo de 48

- **Dónde:**
  - chips de filtro (Biblioteca y Semana · Mes · Año en Leyendo): 36 de alto;
  - chip de Lista «Club de lectura» (Ficha): 36;
  - enlace del autor «Héctor Abad Faciolince» (Ficha): 32.
- **Problema:** EXPERIENCE § Accessibility Floor y `spacing.target-min` fijan 48 en todas las plataformas, y DESIGN § Enlace pide área ≥ 48. A la vez, `components.chip-filtro.minHeight` dice 36: **las espinas se contradicen**.
- **Arreglo:** mantener 36 de alto visual con un área táctil de 48 (`hitSlop` en RN, o un pseudo-elemento en web). DESIGN debe añadir en `chip-filtro` la línea «área táctil `{spacing.target-min}`». El enlace del autor necesita relleno vertical de 8.

### [medium] El Botón secundario compite en tamaño con el primario

- **Dónde:** en la Ficha, «Empezar a leer» y «Agregar a lista» ocupan los dos todo el ancho con 48 de alto. En la Sesión, «Pausar» y «Terminar» tienen el mismo ancho.
- **Problema:** EXPERIENCE dice: «Botón secundario… nunca compite en tamaño con el primario». DESIGN § Temporizador pide Pausar y Terminar «a lo ancho, uno junto al otro». Es otra contradicción entre las espinas.
- **Arreglo:**
  - Ficha: «Agregar a lista» como botón secundario compacto, de ancho al contenido y alineado con «En tus Listas», o como Enlace;
  - Sesión: dar a «Terminar» un ancho flexible de 2 y a «Pausar» de 1;
  - corregir una de las dos espinas para que digan lo mismo.

### [medium] El Resumen no acepta % y muestra cifras antes de confirmar la página

- **Dónde:** `key-sesion.html`, «Sesión terminada».
- **Problema:**
  - FR-15 y EXPERIENCE § Campo de texto: la página final «acepta página o %». El campo solo admite página («142 de 302»).
  - En la misma pantalla ya se ven 18 páginas, 47 % y la Racha sumada, sin un paso de confirmar.
  - Falta la variante «página menor que la inicial» de UJ-2.
- **Arreglo:**
  - añadir un control segmentado «Página · %» junto al campo;
  - o separar en dos pasos («¿En qué página quedaste?» y «Guardar», luego el Resumen), o declarar en EXPERIENCE que las cifras se recalculan en vivo;
  - mostrar el estado de error con ícono y texto.

### [medium] No hay estados: vacío, sin conexión, Esqueleto, Toast

- **Dónde:** ninguna de las cinco maquetas.
- **Problema:** EXPERIENCE § State Patterns es extensa, pero las maquetas solo muestran el camino feliz. Faltan como mínimo:
  - el Toast «Deshacer» tras el Selector de Estado;
  - Leyendo vacío (ya existe en direction-nocturno, pero con la paleta vieja);
  - el filtro sin Libros en Biblioteca;
  - Descubrir sin Autores seguidos y con Esqueleto;
  - el Aviso en línea de «Dónde comprarlo» sin conexión o fuera de Colombia.
- **Arreglo:** añadir una tira de estados por pantalla, aunque sea un solo teléfono por estado. Empezar por el Toast y Leyendo vacío, que son parte de UJ-1 y del Flujo 0.

### [medium] Barra inferior visible en la Ficha, que no es pantalla raíz

- **Dónde:** `key-ficha.html`, con la pestaña Biblioteca activa.
- **Problema:** EXPERIENCE dice que la barra es «visible en las cinco superficies raíz; se oculta en Sesión de lectura, Escáner, Onboarding y Entrada». No dice qué pasa en pantallas empujadas como la Ficha, la Lista o Autor. La maqueta decide sola.
- **Arreglo:** **adoptar en la espina**: escribir en EXPERIENCE «visible también en pantallas empujadas dentro de una pestaña (Ficha, Lista, Autor); oculta en pantalla completa y en hojas». Es la convención de iOS y la maqueta la ejecuta bien.

### [low] La Sesión no tiene una salida visible

- **Dónde:** Sesión activa (sin barra inferior ni botón atrás).
- **Problema:** EXPERIENCE confía en el «atrás del sistema». En iPhone sin gesto descubrible y en web, el Lector puede sentirse atrapado: el Temporizador sigue y no sabe cómo volver a Leyendo sin terminar.
- **Arreglo:** un botón «Minimizar» o «chevron abajo» arriba a la izquierda, con la etiqueta accesible «Volver sin terminar la sesión».

### [low] Las Filas de libro no muestran la acción accesible para Cambiar Estado

- **Dónde:** Biblioteca.
- **Problema:** EXPERIENCE pide que, en web y con lector de pantalla, «Cambiar Estado» esté también en un botón de menú de la fila. La maqueta es de móvil, pero la misma maqueta sirve para la web.
- **Arreglo:** añadir una variante web de la fila con un botón «⋯» de 48 o anotar «el deslizamiento revela Cambiar Estado» con una fila deslizada.

## (c) Invenciones de las maquetas que no están en las espinas

### [medium] «+ Quiero» dentro de la Fila de libro en Descubrir

- **Dónde:** `key-descubrir.html`, «Novedades de tus autores».
- **Problema:** la Fila de libro de las espinas lleva el Chip de Estado a la derecha, no un botón de acción. Además, el botón de 110 px aprieta la fila a 360 px: «Un lugar soleado par…» se corta y el autor ocupa tres líneas («Juan Gabriel / Vásquez · nuevo»).
- **Arreglo:** **adoptar en la espina** como variante «Fila de libro con acción» (encaja con «agregar a Quiero» en Autor, FR-24), pero:
  - usar un botón de ícono «+» de 48 × 48 con la etiqueta accesible «Agregar a Quiero»;
  - o poner «+ Quiero» como Enlace bajo el autor;
  - cuando el Libro ya está en la Biblioteca, mostrar su Chip de Estado en lugar del botón.

### [medium] Ranking numerado «Lo más guardado en Colombia» con conteos exactos

- **Dónde:** `key-descubrir.html`: números 1, 2, 3 en Literata morado y «Guardado por 1.240 lectores este mes».
- **Problema:**
  - el número de puesto, los conteos exactos y la ventana «este mes» no existen en las espinas;
  - Open Question 1c exige conciliarlo con NFR-5 (umbral mínimo de agregación);
  - el ranking con cifras roza lo social y competitivo que EXPERIENCE rechaza;
  - los números en Literata incumplen «Literata solo para títulos de libro, títulos grandes y wordmark».
- **Arreglo:** mientras no haya FR, que la maqueta muestre rangos redondeados («Más de 1.000 Lectores lo guardaron») y quite los números de puesto, o los deje en Varela Round `ink-secondary`. Llevar la regla de redondeo al PRD.

### [medium] «Dónde comprarlo» con cinco filas antes que las notas

- **Dónde:** `key-ficha.html`: cinco Filas de Librería (unos 330 px) antes de «Notas y citas».
- **Problema:** no hay precios (bien, SM-C1), pero el bloque de compra domina la Ficha de un Libro que **ya se está leyendo**. Las notas, más propias de leer, quedan al fondo. Visualmente empuja a comprar.
- **Arreglo:**
  - en los Estados Tengo, Leyendo y Leído, poner «Notas y citas» antes que «Dónde comprarlo»;
  - mostrar 3 Librerías + «Ver las 5»;
  - en Quiero, mantener el orden actual (UJ-1).
- **Espina:** añadir a EXPERIENCE el orden de los bloques de la Ficha según el Estado.

### [low] Evento de Librería como variante de la Fila de Librería

- **Dónde:** `key-descubrir.html`, «Librerías y eventos»: tarjeta con ícono de calendario, librería · ciudad, título y fecha.
- **Problema:** es un patrón nuevo. Está bien resuelto y sin precios.
- **Arreglo:** **adoptar en DESIGN** como «Fila de Librería — variante evento», con estas reglas: sin precios ni descuentos, fecha en `meta`, abre fuera con el ícono «abrir fuera».

### [low] «Mis Listas» como una sola fila y orden «Agregados recientemente»

- **Dónde:** `key-biblioteca.html`.
- **Problema:** EXPERIENCE dice que la Biblioteca muestra «las Listas del Lector». La maqueta las agrupa en una sola fila con los nombres en texto, y añade una etiqueta de orden que las espinas no definen (¿se puede tocar?, ¿qué otros órdenes hay?).
- **Arreglo:**
  - **adoptar** la fila agrupada (ahorra espacio) y definir en EXPERIENCE la pantalla «Mis Listas» con «Crear una Lista»;
  - para el orden, o se define en las espinas (Recientes · Título · Autor) como control de 48, o se quita de la maqueta.

### [low] Chip de Estado con chevron en la Ficha

- **Dónde:** `key-ficha.html`, «Leyendo ⌄».
- **Problema:** EXPERIENCE dice que tocar el chip abre el Selector, pero DESIGN no describe ninguna señal de que se pueda tocar. La maqueta la inventa, y funciona.
- **Arreglo:** **adoptar en DESIGN** § Chip de Estado: «en la Ficha, con chevron 14 px y área táctil de 48».

### [low] Texto de ayuda en la hoja del Selector

- **Dónde:** «Un toque guarda el cambio. Puedes deshacerlo justo después.»
- **Problema:** el tono es bueno, pero el texto no está en las espinas y es redundante con el Toast «Deshacer».
- **Arreglo:** **adoptar** solo como texto de las primeras 3 veces, o quitarlo. Decidirlo en EXPERIENCE § Selector de Estado.

## Voz y tono

### [medium] «Lo que estoy leyendo» está en primera persona

- **Dónde:** encabezado de la tarjeta del Libro actual (Leyendo, en claro y oscuro).
- **Problema:** el resto de la app le habla al Lector de tú («Llevas…», «¿En qué página quedaste?», «De los autores que sigues»). Aquí la app habla como si fuera el Lector. Rompe la voz y no aparece en las espinas.
- **Arreglo:** «Estás leyendo», o quitar el encabezado: la portada grande ya lo dice. Si hay varios, la sección de abajo es «También estás leyendo» (EXPERIENCE).

### [low] Términos del Glosario en minúscula

- **Dónde:**
  - «48 libros» (Biblioteca);
  - «12 libros · elegidos por Readi» y «Guardado por 1.240 lectores» (Descubrir);
  - «Buscamos este libro… en cada librería» (Ficha);
  - «Libros leídos en 2026» (Leyendo; «Leídos» es un Estado).
- **Problema:** EXPERIENCE dice: «Los nombres de Estado, Racha, Meta, Lista y Ficha se escriben con mayúscula inicial como en el Glosario». Libro, Lector y Librería son también términos del Glosario, pero la propia espina usa «Este libro aún no tiene librerías en tu país.»: la regla no es consistente.
- **Arreglo:** decidir en EXPERIENCE si Libro, Lector y Librería van con mayúscula en el texto visible. Lo mínimo es «Libros Leídos en 2026». Después aplicarlo a todas las maquetas.

### [low] Iniciales de los días «L M M J V S D»

- **Dónde:** gráfica «Minutos por día» (Leyendo).
- **Problema:** hay dos «M» (martes y miércoles), y la de hoy solo se distingue por el color.
- **Arreglo:** usar «X» para miércoles (convención común en Colombia) o «Lu Ma Mi…». Etiqueta accesible con el nombre completo y los minutos de cada barra.

## (d) Calidad visual

### [low] El marco de teléfono es de 360 px, no de 390

- **Dónde:** `.screen{width:360px}` en todas las maquetas. El texto de la Ficha dice «A la derecha, el Selector».
- **Problema:** el iPhone de referencia mide 390–393 px. A 360 todo se ve más apretado de lo real: truncados en Descubrir y autores en dos líneas en Biblioteca. A 390 px de viewport las maquetas se apilan y «a la derecha» ya no es verdad.
- **Arreglo:** pantalla de 390 × 844 (marco de 410) y texto sin posición («En la segunda pantalla…»).

### Observaciones positivas (no son hallazgos)

- **Jerarquía:** la portada grande, el título en Literata y un único botón amarillo hacen que Leyendo se lea de un vistazo. La Sesión respira y transmite calma.
- **Modo oscuro:** el halo de lámpara detrás de la portada, la i amarilla con resplandor y el «+» con resplandor cálido dan exactamente la «luz de lámpara». El resplandor de la Racha (14 px al 44 %) apenas se ve, lo cual es correcto porque es decorativo.
- **Lejos de Goodreads:** superficies crema, píldoras y portadas como objeto. No hay tablas densas ni estrellas amarillas.
- **Sin desbordes:** a 820 ni a 390 nada se sale del marco. El carrusel de filtros de Biblioteca desborda a propósito (se desplaza a mano, Prestado al final).
- **Descubrir** se ve largo y algo uniforme: cuatro secciones con la misma tarjeta crema. Como mejora opcional, «Listas de Readi» podría usar portadas más grandes en una fila que se desplaza a mano (sin carrusel automático) para que las portadas sean protagonistas, como pide «Tomado de Bookly».

## (e) iPad

### [high] No hay diseño para iPad ni pantallas anchas

- **Dónde:** todas las maquetas. A 820 px se ven uno o dos teléfonos de 380 px. Biblioteca y Descubrir dejan más de la mitad del lienzo vacío.
- **Problema:** EXPERIENCE § Responsive & Platform pide para ≥ 768 px:
  - contenido en columna centrada;
  - **Ficha a dos columnas** (portada y acciones a la izquierda, detalle a la derecha);
  - **Biblioteca en cuadrícula de Tarjetas de libro**;
  - formularios ≤ `column-max` 480;
  - y para ≥ 1024 px, el **riel lateral**.

  Nada de eso está dibujado, así que no se puede validar:
  - cómo se ve la barra inferior flotante de 28 px estirada a 820, ni dónde queda el botón Agregar;
  - el ancho de la tarjeta del Libro actual;
  - el anillo del Temporizador en apaisado.
- **Arreglo:** añadir un lienzo de iPad vertical (820 × 1180) para la Ficha (dos columnas), la Biblioteca (cuadrícula de 3–4 Tarjetas de 92 × 138) y Leyendo (columna centrada de unos 560 con Metas y Estadísticas en dos columnas). Añadir también uno de web ≥ 1024 con el riel lateral. Mientras tanto, la barra inferior en iPad debe limitarse a un ancho máximo de unos 480 y centrarse, no estirarse; conviene escribirlo en DESIGN § Barra inferior.
