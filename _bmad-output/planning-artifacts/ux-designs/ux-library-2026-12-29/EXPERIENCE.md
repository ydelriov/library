---
name: Readi
status: final
created: 2026-12-29
updated: 2026-12-30
sources:
  - _bmad-output/planning-artifacts/prds/prd-library-2026-10-22/prd.md
  - _bmad-output/planning-artifacts/architecture/architecture-library-2026-12-15/ARCHITECTURE-SPINE.md
  - _bmad-output/planning-artifacts/epics.md
---

# Readi — Experience Spine

> Contrato de comportamiento. `DESIGN.md` es la identidad visual; este archivo es la experiencia. Los términos del Glosario del PRD (§3) se usan tal cual: Lector, Libro, Catálogo, Libro comunitario, Biblioteca, Estado, Prestado, Lista, Ficha del libro, Escáner, Sesión de lectura, Racha, Meta, Librería, Enlace de librería, Autor seguido. Término propio de esta espina: **Libro actual** = el Libro en Estado Leyendo con la Sesión de lectura más reciente.
>
> **Las espinas ganan sobre cualquier maqueta.** Las maquetas de [`mockups/`](mockups/) ilustran composición y tono; las que faltan están en Open Questions. Su semántica HTML no es normativa: los roles y nombres accesibles están en § Accessibility Floor.

## Foundation

- **Superficies:** teléfono iPhone y Android como superficie principal; web (navegador de escritorio, iPad y navegador del teléfono) con el mismo código (NFR-1). Un solo producto, multi-superficie.
- **Sistema de UI:** propio, sobre React Native + Expo (Expo Router, react-native-web). No hereda de un sistema de componentes externo; hereda de la plataforma solo la navegación del sistema (gesto atrás en iOS, botón atrás en Android, historial del navegador en web), el tamaño de letra y la negrita del sistema, los selectores nativos (fecha, compartir) y los lectores de pantalla. Los componentes visuales compartidos viven en `src/ui` (arquitectura).
- **Identidad visual:** `DESIGN.md` (tokens `{colors.*}`, `{typography.*}`, `{rounded.*}`, `{spacing.*}`, `{components.*}`).
- **Modo de color:** sigue el ajuste del sistema; claro de día, Nocturno de noche. Sin interruptor propio en el MVP. [ASSUMPTION]
- **Idioma:** español (`es-CO`), todas las cadenas por i18n (NFR-4). En web, todo documento lleva `<html lang="es-CO">` (ver Accessibility Floor).
- **Datos:** la app lee y escribe en la base local y sincroniza sola (AD-1); la UI no espera a la red salvo en las excepciones de State Patterns.
- **Orientación:** vertical y horizontal permitidas en todas las superficies (ver Responsive & Platform).

## Information Architecture

### Navegación principal

Cinco destinos, en este orden: **Leyendo** (inicio) · **Biblioteca** · **Agregar** · **Descubrir** · **Perfil**. Por debajo de 1024 px van en la **barra inferior** con Agregar como botón central destacado; desde 1024 px (iPad en horizontal y web de escritorio) van en un **riel lateral** a la izquierda con Agregar arriba (cortes en `DESIGN.md` § Layout & Spacing). No hay menú hamburguesa ni cajón. Agregar no es una pestaña: abre un flujo modal y, al cerrarlo, vuelve a la pestaña de origen.

La pestaña activa se marca, en la barra inferior, con una píldora rellena alrededor del ícono y el nombre debajo en color de acento; en el riel, con la píldora a lo ancho de la fila (`DESIGN.md` § Components → Barra inferior, Riel lateral). Se expone como `aria-current="page"` en web y `accessibilityState={{ selected: true }}` en móvil.

La barra inferior está visible en las cinco superficies raíz y en las pantallas empujadas dentro de una pestaña (Ficha, Lista, Autor, Mis Listas); se oculta en pantalla completa (Sesión de lectura, Escáner, Onboarding, Entrada, Pestaña bloqueada) y queda tapada por las hojas. El riel lateral siempre está visible salvo en pantalla completa.

Referencia de todas las pantallas clave: [`mockups/key-screens-index.html`](mockups/key-screens-index.html).

### Superficies

| Superficie | Se llega desde | Propósito | FR / UJ |
|---|---|---|---|
| **Entrada** (`sign-in`) | Primer arranque / sesión cerrada | «Continuar con Google» y «Continuar con Apple» | FR-1 |
| **Onboarding** (`onboarding`) | Primera entrada sin consentimiento | País (Colombia preseleccionada) + aceptar política; bloquea el resto de la app | FR-3, FR-13 |
| **Política de privacidad** (`/privacidad`) | Onboarding, Perfil | Texto completo de la política | FR-3 |
| **Leyendo** (pestaña) | App abierta, Widget (FR-22) | Wordmark + Chip de Racha; Libro actual con «Empezar a leer»; «También estás leyendo»; avance de Metas; debajo de la Racha, **Estadísticas** (tiempo, páginas, ritmo, Libros terminados por semana / mes / año). Referencia: [`mockups/key-leyendo.html`](mockups/key-leyendo.html) | FR-15, FR-19, FR-20 · UJ-2 |
| **Sesión de lectura** | «Empezar a leer» en Leyendo o en la Ficha | Pantalla completa con Temporizador, «Pausar», «Terminar» y «Minimizar». Referencia: [`mockups/key-sesion.html`](mockups/key-sesion.html) | FR-15 · UJ-2 |
| **Resumen de la sesión** | «Terminar» | Pide página o % (control «Página · %»); muestra minutos, páginas, progreso y Racha actualizada. Referencia: [`mockups/key-sesion.html`](mockups/key-sesion.html), «Resumen» | FR-15, FR-16, FR-20 · UJ-2 |
| **Biblioteca** (pestaña) | Barra inferior / riel | Chips de filtro por Estado con conteos, Prestado, buscador dentro de la Biblioteca, y acceso a las Listas del Lector. Desde 1024 px, cuadrícula de Tarjetas de libro. Referencia: [`mockups/key-biblioteca.html`](mockups/key-biblioteca.html) | FR-9, FR-10, FR-11 · UJ-1, UJ-3 |
| **Lista** (detalle) | Biblioteca → Lista | Solo los Libros de esa Lista, con su Estado visible; renombrar y borrar | FR-11 · UJ-3 |
| **Ficha del libro** | Cualquier Tarjeta o Fila de libro | Ver «Ficha del libro» abajo. Desde 1024 px, dos columnas. Referencia: [`mockups/key-ficha.html`](mockups/key-ficha.html) | FR-8, FR-9–FR-18 · UJ-1, UJ-3 |
| **Dónde comprarlo** (bloque de la Ficha) | Ficha del libro | Filas de Librería del país; cada una abre el Enlace de librería fuera de la app | FR-13, FR-14 · UJ-1 |
| **Notas y citas** | Ficha | Lista, crear, editar, borrar; cita con página; «Capturar con la cámara» en móvil | FR-17, FR-23 |
| **Calificar y reseñar** | Ficha (Estado Leído o Abandonado), sugerencia al llegar a 100 % | Estrellas + reseña privada | FR-16, FR-18 |
| **Agregar** (flujo) | Botón Agregar | Móvil: abre el **Escáner** con acceso a «Buscar» y «Crear a mano». Web: abre ISBN escrito + búsqueda | FR-4, FR-5, FR-6 · UJ-1 |
| **Escáner** (solo iPhone y Android) | Agregar | Cámara a pantalla completa que reconoce ISBN-10/13 | FR-4 · UJ-1 |
| **Hoja de Resultado** | Escáner o búsqueda | Portada, título, autor, Selector de Estado, «Guardar» | FR-4, FR-5 · UJ-1 |
| **Búsqueda** | Agregar, Escáner, Biblioteca sin resultados | Buscador por título, autor o ISBN; resultados combinados | FR-5 |
| **Crear Libro a mano** | Sin resultado en Escáner o Búsqueda | Título y autor obligatorios; editorial, ISBN (prellenado si vino del Escáner), páginas, portada | FR-6 · UJ-1 |
| **Autor** | Autor en la Ficha | Bibliografía en Filas de libro con acción (marca lo que ya está en la Biblioteca), «Seguir», agregar a «Quiero» | FR-24 |
| **Descubrir** (pestaña) | Barra inferior / riel | Cuatro secciones: (a) novedades de Autores seguidos, (b) listas curadas por el fundador, (c) lo más guardado en Colombia (conteos anónimos agregados: solo Libros con 10 o más Lectores, en rangos), (d) novedades y eventos de Librerías aliadas, sin precios. Necesita conexión. Antes de H3 muestra «Pronto». Referencia: [`mockups/key-descubrir.html`](mockups/key-descubrir.html) | FR-25, FR-29–FR-32 (H3) |
| **Perfil** (pestaña) | Barra inferior / riel | País, Autores seguidos, Importar (Goodreads, CSV), Exportar, Política de privacidad, contacto para consultas y reclamos, Cerrar sesión, Borrar cuenta | FR-1, FR-2, FR-3, FR-13, FR-24, FR-26–FR-28 |
| **Resumen de importación** | Perfil → Importar | Importados, duplicados, fallidos (con lista) | FR-26, FR-27 |
| **Pestaña bloqueada** (web) | Segunda pestaña del navegador | Pantalla completa «Readi ya está abierta en otra pestaña» + «Recargar». Referencia: [`mockups/key-estados.html`](mockups/key-estados.html) | NFR-2 |
| **Aviso solo con conexión** (web) | Navegadores sin modo sin conexión | Aviso en línea al inicio del contenido. Referencia: [`mockups/key-estados.html`](mockups/key-estados.html) | AD-11 |

### Ficha del libro

Orden de bloques de arriba abajo (en dos columnas desde 1024 px: portada, Estado, Prestado y acciones a la izquierda en 320; el resto a la derecha, hasta 600; ver [`mockups/key-ancho.html`](mockups/key-ancho.html)):

1. Cabecera: atrás y Menú «…».
2. Portada, título (`{typography.headline}`), autor como Enlace.
3. Chip de Estado de la Ficha (abre el Selector de Estado).
4. **Fila Prestado** — solo en Tengo, Leyendo o Leído. Muestra «No» o «Prestado a Ana desde el 3 de enero»; abre la hoja de Prestado. Si el Libro tiene una marca Prestado conservada pero está en Quiero o Abandonado, en su lugar aparece una línea persistente en `ink-secondary`: «Prestado a Ana desde el 3 de enero (oculto mientras el Libro esté en Quiero)».
5. Progreso (Leyendo) y «Empezar a leer» (Botón primario, si está en Leyendo).
6. Listas: Chips de Lista + «Agregar a lista» (Botón secundario de ancho al contenido).
7. Calificación y reseña (Leído o Abandonado).
8. Según el Estado: en **Quiero**, «Dónde comprarlo» y luego «Notas y citas»; en **Tengo, Leyendo, Leído y Abandonado**, «Notas y citas» y luego «Dónde comprarlo».
9. «Dónde comprarlo» muestra 3 Librerías y «Ver las 5» (o las que haya) para no dominar la Ficha.

**Menú «…»** de la Ficha: «Reportar» (solo si es un Libro comunitario aprobado, FR-8) y «Quitar de mi Biblioteca» (solo si el Libro está en la Biblioteca). Si ninguna opción aplica, el botón «…» no aparece. En teléfono se abre como Hoja cuyo título es el título del Libro.

### Mis Listas

En la Biblioteca, las Listas se muestran en una fila agrupada «Mis Listas» (nombres de las Listas en texto) que abre la pantalla Mis Listas: todas las Listas con su conteo y «Crear una Lista». Sin control de orden en el MVP.

### Reglas de navegación

Profundidad modal: un nivel. Una hoja puede abrirse sobre una pantalla, nunca sobre otra hoja; la Sesión de lectura es pantalla completa, no hoja. [ASSUMPTION]

[ASSUMPTION] Con varios Libros en Estado Leyendo, el Libro actual es el de la Sesión de lectura más reciente; los demás aparecen debajo como Filas de libro compactas («También estás leyendo»).

[ASSUMPTION] La edición de Metas se abre tocando la Tarjeta de estadística de Metas en Leyendo (FR-19 solo fija dónde se ve el avance).

## Voice and Tone

Microcopia. La voz de marca está en `DESIGN.md` § Brand & Style. Tuteo siempre, también en encabezados («Estás leyendo», nunca «Lo que estoy leyendo»); cálida y sobria; frases cortas y completas; sin exceso de emojis ni exclamaciones; nunca «usuario» ni jerga técnica. Los nombres de Estado, Racha, Meta, Lista y Ficha se escriben con mayúscula inicial como en el Glosario (también en frases como «Libros Leídos en 2026»). Copias existentes en `src/i18n/locales/es-CO.json` ya siguen esta voz y se conservan.

| Do | Don't |
|---|---|
| «Llevas 5 días seguidos leyendo.» | «¡¡Increíble racha de 5 días!! 🔥🔥» |
| «Guardado en **Quiero**.» | «Libro agregado exitosamente ✓» |
| «Aún no estás leyendo nada.» + «Agregar un libro» | «No hay datos para mostrar.» |
| «Estás leyendo» / «También estás leyendo» | «Lo que estoy leyendo» (primera persona) |
| «No encontramos este ISBN. ¿Lo creas tú? Ya llenamos el número.» | «Error 404: libro no encontrado» |
| «Sin conexión. Tus cambios quedan guardados en este teléfono y se suben solos.» | «Network error» |
| «Necesitas conexión a internet para aceptar. Revisa tu conexión e inténtalo de nuevo.» (existente) | Mensajes sin salida o sin traducir |
| «¿En qué página quedaste?» | «Ingrese el número de página final» (usted, formal) |
| «Este libro aún no tiene librerías en tu país.» | Empujar compras: «¡Cómpralo ya!» (PRD SM-C1) |
| Confirmaciones destructivas con consecuencia explícita: «Se borrará la Lista "Para regalar". Tus Libros siguen en tu Biblioteca.» | «¿Está seguro?» |
| Etiquetas accesibles en palabras: «1 hora 25 minutos», «miércoles» | Abreviaturas que el lector deletrea: «1 h 25», «M» |

## Component Patterns

Comportamiento. La especificación visual está en `DESIGN.md` § Components, con los mismos nombres (tabla de claves en DESIGN).

| Componente | Uso | Reglas de comportamiento |
|---|---|---|
| Botón primario | Acción principal de la pantalla | Uno por pantalla. Al tocar: estado de carga con texto («Guardando…»), sin spinner suelto; no se puede tocar dos veces. Deshabilitado solo si falta un dato obligatorio o la acción necesita conexión y no la hay; se implementa con `aria-disabled="true"` (sigue siendo enfocable) y `aria-describedby` al motivo, que se dice en texto cerca (sin conexión: el Aviso en línea). |
| Botón secundario | Acción alternativa («Agregar a lista», «Pausar») | Nunca más ancho que el primario (DESIGN). |
| Botón de ícono | «Cerrar», «…», «Borrar búsqueda», «+», «Minimizar» | Siempre con etiqueta accesible que nombra la acción y, si aplica, el objeto («Agregar Los nombres de Feliza a Quiero»). |
| Botones de Google y Apple | Entrada | Botones oficiales de cada marca según sus guías (Sign in with Apple, Google Identity), mismo tamaño y prominencia (guía 4.8 de Apple), alto ≥ 48. Heredan del sistema/SDK su dibujo. |
| Enlace | Navegar o abrir fuera («Leer la política», Librería, autor) | Si abre fuera de la app, lo anuncia en su etiqueta accesible («abre en el navegador»). |
| Chip de Estado | Mostrar el Estado de un Libro | Solo lectura en filas y tarjetas; en la Ficha es un botón (con chevron) que abre el Selector de Estado. |
| Selector de Estado | Elegir o cambiar Estado | Hoja con los cinco Estados como **lista de botones** (no radios): el actual marcado con `aria-pressed="true"` / `accessibilityState.selected`. Flechas mueven solo el foco (foco itinerante); Enter, Espacio o un toque guarda y cierra (sin botón «Guardar»); la hoja lleva `aria-modal="true"`. Al guardar, Toast «Guardado en **Tengo**» con «Deshacer» (reglas en Toast). Para volver atrás sin el Toast, se abre otra vez el Selector y se elige el Estado anterior. Funciona sin conexión (FR-9). Si el Libro estaba Prestado y pasa a Quiero o Abandonado: [ASSUMPTION] la marca Prestado se conserva oculta, el Toast lo dice y la Ficha lo muestra de forma persistente (ver Ficha del libro). Sin texto de ayuda dentro de la hoja. |
| Fila Prestado | Ficha (Tengo, Leyendo, Leído) | Abre una Hoja «Prestado» con «¿A quién?» (Campo de texto, obligatorio), «Desde» (selector de fecha del sistema, hoy por defecto) y «Guardar» (primario). Con marca existente, la hoja viene llena y añade «Ya me lo devolvieron» (secundario), que quita la marca con Toast y «Deshacer». La marca es privada (FR-10) y funciona sin conexión. |
| Menú «…» | Cabecera de la Ficha | En teléfono, Hoja titulada con el título del Libro; en pantallas anchas, menú anclado. «Reportar» abre la hoja de Reportar. «Quitar de mi Biblioteca» pide confirmación explícita que nombra la consecuencia (texto final pendiente: ver Open Questions); al confirmar vuelve a la pantalla anterior con Toast. |
| Reportar | Menú «…» de un Libro comunitario aprobado | Hoja con dos motivos como lista de botones (contenido ofensivo · datos falsos, FR-8) y «Enviar reporte» (primario). Enviado: Toast «Gracias, lo revisaremos.». Si el Lector ya lo reportó, la opción del menú dice «Ya lo reportaste» y está deshabilitada con ese motivo. Necesita conexión: sin ella, Aviso en línea en la hoja y el botón deshabilitado con el motivo. El Libro sigue visible mientras se revisa. |
| Chip de Racha | Leyendo | Botón con etiqueta «Racha de 5 días. Ver Estadísticas»; toca → se desplaza a Estadísticas en la misma pestaña (sin animación con movimiento reducido) y mueve el foco a su encabezado. Se actualiza al terminar una Sesión de lectura de 1 minuto o más (Glosario). |
| Chip de filtro | Biblioteca | Grupo de radios: selección única entre Estados («Todos» por defecto) + Prestado como filtro adicional [ASSUMPTION]. Flechas mueven la selección (filtrar al mover es aceptable aquí). Etiqueta «Quiero, 14 Libros». El conteo se actualiza en vivo y el resultado se anuncia («14 Libros en Quiero»). El filtro elegido se recuerda al volver a la pestaña. Hacen salto de línea desde 130 % de letra; si se desplazan, el chip enfocado entra en la vista. |
| Chip de Lista | Ficha | Botón que abre la Lista. |
| Control segmentado | «Semana · Mes · Año», «Página · %» | Grupo de radios; flechas cambian el segmento; el cambio se anuncia. |
| Tarjeta de libro | Libro actual (Leyendo), resultados, cuadrícula de Biblioteca | Tocar la tarjeta abre la Ficha; el Botón primario dentro («Empezar a leer») inicia la Sesión de lectura sin pasar por la Ficha. |
| Fila de libro | Biblioteca, Lista, Autor, Descubrir | Tocar → Ficha. Gesto deslizar (móvil) revela «Cambiar Estado» (FR-9); en web, la misma acción está en el Botón de ícono «…» de la fila, y con lector de pantalla en las acciones accesibles de la fila. |
| Fila de libro con acción | Descubrir (a), Autor | El «+» agrega a Quiero sin abrir la Ficha, con Toast y «Deshacer»; el botón se reemplaza por el Chip de Estado. Tocar el resto de la fila abre la Ficha. |
| Portada | Tarjetas, filas, Ficha, Resultado | Carga diferida; mientras carga, Esqueleto con la forma de la portada; sin imagen, portada de texto (DESIGN). Oculta a lectores de pantalla (`aria-hidden` / `accessibilityElementsHidden`): el título está al lado. |
| Barra de progreso | Tarjetas, Ficha, Metas | Siempre acompañada del valor en texto («Página 142 de 300 · 47 %»). |
| Buscador | Búsqueda, Biblioteca | Busca al escribir con espera de 300 ms [ASSUMPTION]; acepta ISBN con o sin guiones; «Borrar búsqueda». Nombre accesible explícito. El número de resultados se anuncia («8 resultados para "García"»). Resultado en < 2 s en 4G (NFR-3). |
| Campo de texto | Crear a mano, notas, reseña, página final, Prestado | Etiqueta visible siempre (no solo placeholder). Validación al salir del campo y al enviar, no a cada tecla. |
| Página final | Resumen de la sesión | Control «Página · %» + campo numérico. En «Página»: acepta 0 al total; mayor que el total → error «El libro tiene 302 páginas.»; menor que la página inicial → [ASSUMPTION] aviso «Es menor que la página donde empezaste. ¿Es correcto?» y se puede guardar. Libro sin número de páginas → solo «%» (0–100). Páginas leídas y progreso se recalculan en vivo mientras se escribe; no se guardan hasta «Guardar». [ASSUMPTION] |
| Barra inferior | Global por debajo de 1024 px | Visibilidad en IA. Tocar la pestaña activa vuelve al inicio de su pila y sube al tope. Mantener pulsada una pestaña muestra su nombre en grande (Large Content Viewer en iOS; etiqueta emergente en Android). |
| Riel lateral | Global desde 1024 px | Mismos destinos y reglas que la barra inferior; Agregar es el primer control. Orden de foco: riel antes que el contenido, con «Saltar al contenido» antes del riel. |
| Botón Agregar | Global | Abre el flujo Agregar (Escáner en móvil, ISBN + búsqueda en web). Al guardar, vuelve a la pestaña de origen con un Toast. |
| Toast | Confirmaciones breves | Aparece abajo, sobre la barra (en web, sin tapar el elemento enfocado); uno a la vez; se anuncia como estado (`role="status"`), con la acción dicha: «Guardado en Tengo. Deshacer disponible.». Sin acción: 4 s. **Con «Deshacer»: al menos 10 s**; no se oculta mientras tenga foco o puntero encima; con lector de pantalla activo no se oculta solo (se cierra con Esc, con «Cerrar» o al iniciar otra acción); en Android respeta «Tiempo para actuar» (`getRecommendedTimeoutMillis`) si es mayor. En web, Ctrl/Cmd+Z deshace mientras el Toast es visible. Deshacer nunca depende solo del Toast: cambiar Estado se revierte con el Selector; quitar de Lista, desde «Agregar a lista»; Prestado, desde su fila. Nunca para errores que exigen acción (esos van en Aviso en línea). |
| Hoja | Selector de Estado, «Agregar a lista», Prestado, Menú «…», Reportar, confirmaciones | El resto de la pantalla queda bajo un velo decorativo. Se cierra con «Cerrar» (siempre visible), deslizando abajo, tocando fuera, con Esc, con el atrás de Android y con el gesto de escape de VoiceOver (`onAccessibilityEscape`). Es modal para el lector (`accessibilityViewIsModal`, `aria-modal`); al abrir, el foco va al título de la hoja; al cerrar vuelve al control de origen. |
| Aviso en línea | Sin conexión, solo con conexión, errores recuperables | Dentro del contenido, al inicio de la pantalla afectada y en el orden de foco; con acción («Reintentar») cuando la hay. No bloquea lo que sí funciona. Su aparición se anuncia en una región `polite`. |
| Estado vacío | Toda lista o pestaña sin datos | Una frase que dice qué pasa + una acción que lo resuelve. |
| Esqueleto | Primera carga con datos remotos (búsqueda, Catálogo, Descubrir, Autor) | Solo si la espera supera 300 ms [ASSUMPTION]; los datos locales no muestran esqueleto. |
| Temporizador | Sesión de lectura | Cuenta aunque la app se cierre o el teléfono se reinicie (FR-15); al volver muestra el tiempo real. «Pausar» ↔ «Reanudar» (el botón cambia de nombre y se anuncia). Anuncios: «Sesión en pausa: 18 minutos», «Sesión terminada: 30 minutos»; nunca cada segundo; la etiqueta accesible del tiempo se actualiza para quien lo enfoque. «Terminar» abre el Resumen. «Minimizar» (etiqueta «Volver sin terminar la sesión») vuelve a Leyendo con la Sesión corriendo. Mantiene la pantalla encendida [ASSUMPTION]. En iPhone se refleja en Live Activity (FR-21). |
| Calificación | Calificar y reseñar | Tocar la estrella N fija N; tocar la misma la borra. Para lectores de pantalla es un control ajustable (`accessibilityRole="adjustable"` / `role="slider"`): subir/bajar o flechas cambian el valor, «3 de 5 estrellas». Solo disponible en Leído o Abandonado (FR-18). |
| Fila de Librería | Dónde comprarlo | Abre el Enlace de librería en el navegador del sistema (fuera de la app) y registra el toque (FR-14). Busca por ISBN o, sin ISBN, por título y autor. Variante evento (Descubrir): abre la página del evento fuera; etiqueta «Lerner, Bogotá: Club de lectura, sábado 17 de enero, 4 p. m., abre en el navegador». |
| Tarjeta de estadística | Estadísticas y Metas en Leyendo | Control segmentado Semana · Mes · Año; las cifras se calculan en el dispositivo y funcionan sin conexión. La de Metas abre la edición de Metas (ambas opcionales; vaciar el campo quita la Meta). Etiqueta accesible en palabras («Tiempo esta semana: 1 hora 25 minutos»). |
| Gráfica de Estadísticas | Leyendo | Se expone como imagen con resumen completo (`role="img"` / `accessibilityRole="image"`): «Minutos por día esta semana: lunes 20, martes 35, miércoles (hoy) 30, jueves a domingo 0». En web, además, tabla de datos disponible. |
| Selector de País | Onboarding, Perfil | Fila que abre una Hoja con la lista de países como botones (Colombia arriba); cambiarlo cambia las Librerías de «Dónde comprarlo» (FR-13). |
| Wordmark | Cabecera de Leyendo, Entrada, riel | No es interactivo. Imagen con nombre «Readi» (`role="img"` + `aria-label` en web; `accessible` + `accessibilityLabel` en móvil). |
| Anillo de foco | Web y teclado físico | Visible solo con foco de teclado, nunca con toque. |
| Widget, Live Activity | iPhone / Android (H3) | Pendientes de diseño. Live Activity con etiqueta «Leyendo El olvido que seremos, 18 minutos» y botón «Pausar» etiquetado. |

### Pasos cortos de FR secundarias

- **Seguir un autor y agregar a Quiero (FR-24):** Ficha → toca el autor → Autor con bibliografía (Libros ya en la Biblioteca con su Chip de Estado) → «Seguir» (pasa a «Siguiendo»; la primera vez, en móvil, se pide permiso de notificaciones) → «+» en uno o varios Libros → Toast «Guardado en **Quiero**» por cada uno. Éxito: los Libros aparecen en Quiero y el autor en Perfil → Autores seguidos.
- **Capturar una cita con la cámara (FR-23, móvil):** Ficha → Notas y citas → «Capturar con la cámara» → foto de la página → texto reconocido en un Campo de texto editable + «Página» opcional → «Guardar». Éxito: la cita aparece en la lista. Fallos: sin texto reconocido → «No pudimos leer el texto.» con «Reintentar» y «Escribirla a mano»; permiso negado → ver State Patterns.
- **Reportar (FR-8):** Ficha → «…» → «Reportar» → motivo → «Enviar reporte» → Toast «Gracias, lo revisaremos.».

## State Patterns

| Estado | Superficie | Tratamiento |
|---|---|---|
| Vacío — nada en Leyendo | Leyendo | Estado vacío «Aún no estás leyendo nada» · «Elige tu próximo libro…» + «Agregar un libro» (primario) y «Escanear código ISBN» (secundario, solo móvil). Chip de Racha en reposo. Sin maqueta con la paleta actual (la de `mockups/direction-nocturno.html`, tercera pantalla, solo da la composición). |
| Vacío — Biblioteca | Biblioteca | «Tu Biblioteca está vacía.» + «Agregar un libro». |
| Vacío — filtro sin Libros | Biblioteca | «No tienes Libros en Quiero.» sin acción extra; los chips siguen visibles. |
| Sin resultados — buscador de la Biblioteca | Biblioteca | «No tienes Libros que coincidan con "…".» + «Buscar en el Catálogo» (abre Búsqueda con el mismo texto). Se anuncia. |
| Vacío — Lista | Lista | «Esta Lista no tiene Libros. Agrégalos desde la Ficha de cada Libro.» |
| Vacío — sin Listas | Biblioteca / Mis Listas | Fila «Crear una Lista». |
| Vacío — Metas | Leyendo | Tarjeta de estadística de Metas con «Define una Meta» (opcional, FR-19). |
| Vacío — Notas y citas | Ficha | «Aún no tienes notas ni citas de este Libro.» + «Agregar nota». |
| Vacío — Estadísticas | Leyendo | «Tus estadísticas aparecen después de tu primera Sesión de lectura.» |
| Vacío — Dónde comprarlo fuera de Colombia | Ficha | «Este libro aún no tiene librerías en tu país.» + Enlace «Cambiar país» (FR-13). |
| Vacío — Descubrir sin Autores seguidos | Descubrir | La sección (a) invita a seguir autores desde la Ficha; las demás secciones se muestran igual. [ASSUMPTION] |
| Vacío — bibliografía del Autor | Autor | «Aún no encontramos libros de este autor en el Catálogo.»; «Seguir» sigue disponible. |
| Cargando — datos locales | Todas | Sin indicador; la base local responde de inmediato. |
| Cargando — remoto | Búsqueda, Hoja de Resultado, Descubrir, Autor | Esqueleto con la forma final. |
| Sin resultados | Búsqueda | «No encontramos nada con "…".» + «Crear a mano» (FR-5). |
| Sin resultado de ISBN | Escáner | Hoja «No encontramos este ISBN» + «Crearlo a mano» con ISBN prellenado (FR-4, FR-6). |
| Ya en la Biblioteca | Escáner / Búsqueda | Toast «Ya está en tu Biblioteca» y abre su Ficha (FR-4). |
| Libro comunitario Pendiente | Ficha (creador) | Aviso en línea «Solo tú ves este Libro hasta que lo revisemos.» Rechazado: [ASSUMPTION] mismo aviso con «No fue aprobado; sigue en tu Biblioteca». |
| Libro Prestado | Ficha / Biblioteca | Fila Prestado con «Prestado a … desde …»; solo en Tengo, Leyendo o Leído; privado (FR-10). Filtro Prestado en la Biblioteca. |
| Prestado oculto | Ficha | Libro con marca conservada en Quiero o Abandonado: línea persistente «Prestado a Ana desde el 3 de enero (oculto mientras el Libro esté en Quiero)». Al volver a Tengo, Leyendo o Leído, la marca reaparece en su fila. [ASSUMPTION] |
| Reportar — enviado / ya reportado | Ficha | Toast «Gracias, lo revisaremos.»; después, en el menú «…», «Ya lo reportaste» deshabilitado. |
| Sin conexión — móvil y web con modo sin conexión | Global | Biblioteca, Listas, Estados, Prestado, Sesiones, notas: funcionan igual; sin banner permanente. Toast único al perder conexión: «Sin conexión. Tus cambios quedan guardados y se suben solos.»; al volver, «Conexión recuperada» (anuncio `polite`). Lo que necesita red (búsqueda, Escáner con consulta al Catálogo, Autor, Descubrir, Dónde comprarlo, Reportar, importar, exportar en web) muestra Aviso en línea en su lugar con «Reintentar». El Escáner sin conexión ofrece crear a mano con el ISBN leído. |
| Sin conexión al cerrar sesión con cambios pendientes | Perfil | Hoja de confirmación explícita: «Tienes cambios sin subir. Si cierras sesión sin conexión, se perderán.» (FR-1). |
| Solo con conexión (web) | Web en Safari/iPad/iPhone, y hoy toda la web en GitHub Pages | Aviso en línea al inicio del contenido de Perfil y una vez por sesión en Leyendo [ASSUMPTION]: «Sin modo sin conexión en este navegador: necesitas internet para usar la app.» (existente). Si además se pierde la conexión: Aviso en línea al inicio de cada pantalla, el cambio se anuncia («Sin conexión: no puedes guardar cambios ahora»), acciones de escritura con `aria-disabled="true"` y `aria-describedby` apuntando a ese Aviso en línea (el motivo en texto), nada se da por guardado. Referencia: [`mockups/key-estados.html`](mockups/key-estados.html). |
| Pestaña bloqueada (web) | Segunda pestaña | Pantalla completa: encabezado de nivel 1 y título del documento «Readi ya está abierta en otra pestaña», foco al encabezado al montar, texto «Cierra la otra pestaña y toca Recargar.» + «Recargar». No escribe. |
| Onboarding sin verificar | Onboarding | Si no se puede comprobar si el Lector ya aceptó: «No pudimos comprobar si ya aceptaste. Revisa tu conexión y vuelve a intentarlo.» + «Reintentar»; opción de cerrar sesión. Aceptar sin conexión: aviso y el consentimiento no se registra (Historia 1.6). |
| Borrar cuenta | Perfil | Ver flujo «Borrar cuenta» en Key Flows. |
| Importar — en curso | Perfil → Importar | «Importando… 120 de 480 Libros» con barra de progreso y valor en texto; el Lector puede salir de la pantalla y seguir usando la app; al terminar, Toast «Importación terminada» con «Ver resumen». [ASSUMPTION] La importación sigue si la app pasa a segundo plano; si la app se cierra, al volver retoma o muestra lo importado hasta ese punto en el Resumen. |
| Importar — archivo no válido / parcial | Perfil → Importar | Aviso en línea «Este archivo no parece un CSV de Goodreads» (o «…sin columnas de título y autor») sin importar nada; resultado parcial → Resumen de importación con fallidos listados (FR-26, FR-27). |
| Exportar — en curso / listo / fallido | Perfil → Exportar | En curso: «Preparando tu archivo…» en el botón (sin poder tocarlo dos veces). Listo: hoja de compartir del sistema (móvil) o descarga (web) (FR-28). Fallido: Aviso en línea «No pudimos crear el archivo.» + «Reintentar». Sin conexión: en móvil exporta lo local igual; en la web solo con conexión muestra Aviso en línea. |
| Error de inicio de sesión | Entrada | Cancelar: mensaje breve, sin error. Red: mensaje + «Reintentar» (existente). |
| Error recuperable | Cualquiera | Aviso en línea con texto de `AppError.code` traducido + «Reintentar». Nunca se pierde lo escrito. |
| Base local no disponible | Global | «No pudimos abrir los datos guardados en este dispositivo. La app seguirá funcionando con conexión a internet.» (existente). |
| Permiso de cámara negado | Escáner, Capturar cita | Explicación + «Abrir ajustes» + alternativa («Buscar por título o ISBN» en el Escáner; «Escribirla a mano» en la cita). |
| Cita — texto no reconocido | Capturar cita | «No pudimos leer el texto.» + «Reintentar» y «Escribirla a mano». Reconocido: siempre pasa por la revisión editable antes de guardar (FR-23). |
| Permiso de notificaciones | Autor (móvil) | Se pide al seguir el primer autor, nunca al abrir la app. Negado: las novedades se siguen mostrando en Descubrir (a); sin insistir. [ASSUMPTION] |
| Sesión de lectura activa al volver | Leyendo / Sesión | La app abre la Sesión activa con el tiempo real (FR-15). Si se intenta iniciar otra: hoja «Ya tienes una Sesión activa de "…"» con «Ir a esa sesión». Minimizada: Leyendo muestra la Sesión en curso con «Volver a la sesión». |
| Sesión < 1 minuto | Resumen | Se guarda, y el resumen dice «Las sesiones de menos de 1 minuto no suman a tu Racha.» |
| Página final no válida | Resumen | Mayor que el total: error con ícono y texto bajo el campo, no se guarda. Menor que la inicial: aviso que pide confirmar. |
| Progreso 100 % | Resumen / Ficha | Sugerencia «¿Lo terminaste? Márcalo como Leído y califícalo.» (FR-16); no cambia el Estado sola. |
| Foco | Web | Anillo de foco en todo control; orden de foco = orden de lectura. |

## Interaction Primitives

- **Tocar** para actuar; **deslizar** sobre una Fila de libro para cambiar Estado (móvil); **arrastrar abajo** para cerrar hojas; **mantener pulsada** una pestaña para ver su nombre en grande; **atrás del sistema** siempre funciona, cierra la hoja abierta y nunca descarta datos escritos sin confirmar.
- **Teclado en web:** Tab / Shift+Tab en orden de lectura; Enter y Espacio activan; Esc cierra hojas y Toast; flechas mueven la selección en grupos de radios (Chips de filtro, control segmentado) y **solo el foco** en listas de botones (Selector de Estado, motivos de Reportar, países); Ctrl/Cmd+Z deshace mientras hay un Toast con «Deshacer». [ASSUMPTION] Atajo «/» enfoca el buscador en Biblioteca y Búsqueda; sin más atajos en el MVP.
- **Guardado:** automático y local para Estados, Listas, progreso; explícito («Guardar») en formularios (crear a mano, nota, reseña, Prestado, página final).
- **Deshacer** en vez de confirmar para acciones reversibles (cambiar Estado, quitar de Lista, quitar Prestado, agregar a Quiero desde una fila). Confirmación explícita solo para lo irreversible (borrar Lista, borrar nota, borrar cuenta, cerrar sesión con cambios sin subir, quitar de mi Biblioteca).
- **Háptica** ligera al guardar un Libro y al terminar una Sesión, solo en móvil y respetando el ajuste del sistema. [ASSUMPTION]
- **Movimiento:** transiciones cortas (≤ 250 ms) y sobrias; el Chip de Racha puede hacer una sola animación breve al subir. [ASSUMPTION]
- **Prohibido:** confeti y celebraciones, badges rojos de pendientes, notificaciones o banners para empujar compras (SM-C1), premiar más minutos de lectura (SM-C2), carruseles automáticos, pantallas de bienvenida de varias páginas, modales sobre modales.

## Accessibility Floor

Comportamiento. El contraste visual está en `DESIGN.md` § Colors (todo par usado en la interfaz está en la tabla y cumple AA).

- **Idioma y título (web):** `<html lang="es-CO">` en todo documento exportado (crear `app/+html.tsx`; prueba que falle si el HTML exportado no lleva `lang="es`); `document.title` por ruta: «Leyendo · Readi», «Biblioteca · Readi», «El olvido que seremos · Readi». Títulos de libro con idioma conocido del Catálogo llevan `lang` (web) / `accessibilityLanguage` (iOS).
- **Encabezados:** cada pantalla tiene un encabezado de nivel 1 con su nombre (en Leyendo, «Leyendo», visualmente oculto junto al wordmark; en la Ficha, el título del Libro). En Leyendo, «Estás leyendo», «También estás leyendo», «Metas» y «Estadísticas» son nivel 2, y el título del Libro actual es nivel 3 dentro de «Estás leyendo». En la Ficha, los bloques («En tus Listas», «Tu calificación», «Notas y citas», «Dónde comprarlo») son nivel 2.
- **Lectores de pantalla:** VoiceOver y TalkBack en todos los flujos UJ-1 a UJ-3 (NFR-7), y lectores de pantalla en web. Tarjetas y filas se leen como un solo elemento («Cien años de soledad, Gabriel García Márquez, Leyendo, 47 %»). El Temporizador anuncia al pausar y al terminar, no cada segundo. Cambiar de pestaña anuncia la pantalla.
- **Mensajes de estado** (sin mover el foco, región `polite` / `announceForAccessibility`): Toast, Avisos en línea, resultados de filtro y búsqueda, pérdida y recuperación de conexión.
- **Rol, nombre y estado por componente** (normativo; la semántica de las maquetas no lo es):

| Componente | Rol | Nombre / estado |
|---|---|---|
| Fila y Tarjeta de libro | Botón | Título, autor, Estado, progreso; acción accesible «Cambiar Estado» |
| Chip de Estado (Ficha) | Botón | «Estado: Leyendo. Cambiar Estado» |
| Selector de Estado | Lista de botones | Seleccionado en el actual |
| Chips de filtro, control segmentado | Grupo de radios | «Quiero, 14 Libros», seleccionado |
| Pestañas (barra y riel) | Pestaña / enlace | `aria-current="page"` en la activa |
| Chip de Racha | Botón | «Racha de 5 días. Ver Estadísticas» |
| Fila Prestado | Botón | «Prestado a Ana desde el 3 de enero» o «Prestado: no» |
| Calificación | Ajustable / slider | «3 de 5 estrellas» |
| Toast | Estado | Mensaje + «Deshacer disponible» |
| Hoja | Diálogo modal | Título de la hoja (en el Menú «…», el título del Libro) |
| Temporizador | Texto + anuncios | «18 minutos, en curso» |
| Gráfica | Imagen | Resumen completo de los datos |
| Wordmark | Imagen | «Readi» |
| Portada | Oculta | — |

- **Teclado (web):** UJ-1 a UJ-3 completos solo con teclado (NFR-7); sin trampas de foco; Esc cierra; el foco vuelve al origen al cerrar una hoja; enlace «Saltar al contenido» [ASSUMPTION]. El elemento enfocado nunca queda tapado: `scroll-padding-bottom` = alto de la barra + saliente de Agregar + Toast visible; el Toast no se coloca sobre el foco.
- **Áreas táctiles:** ≥ 44 pt en iOS y ≥ 48 dp en Android; en la práctica `{spacing.target-min}` 48 en todas las plataformas, con área ampliada (`hitArea`) donde el dibujo es menor (DESIGN § Components).
- **Letra grande:** Dynamic Type (iOS, hasta AX5 ≈ 310 %), escala de fuente (Android, hasta 200 %) y zoom del navegador (hasta 400 % con reflujo a 320 px CSS) sin perder contenido ni funciones. Todo crece salvo los topes de la tabla; ningún contenedor tiene alto fijo (también para 1.4.12, espaciado de texto). Respeta «Texto en negrita» (DESIGN § Typography). Pruebas: iPhone SE (375 pt) con AX3, Android 360 dp a 200 %, web a 320 px CSS.

| Componente | Hasta 130 % | 130 – 200 % | Más de 200 % (AX1–AX5) |
|---|---|---|---|
| Barra inferior (etiquetas) | Escala normal | Tope 1.3; si la etiqueta no cabe en su columna, se ajusta al ancho hasta 13 px (nunca menos) | Igual (tope); mantener pulsado muestra el nombre en grande |
| Riel lateral | Escala normal | Escala normal (ícono + etiqueta en línea; la etiqueta hace salto de línea) | Igual |
| Cabecera de Leyendo (wordmark + Racha) | Misma línea | El Chip de Racha baja a su propia línea | Igual; wordmark con tope 1.5 |
| Tarjeta de libro | Portada a la izquierda | Desde 150 %: portada encima del texto, una columna | Igual |
| Fila de libro | Título hasta 3 líneas | Desde 150 %: título sin límite de líneas; Chip de Estado debajo del autor | Igual |
| Tarjetas de estadística | Tres o dos por fila | Una columna | Igual |
| Chips de filtro | Una fila desplazable | Varias líneas (salto de línea) | Igual |
| Selector de Estado | Fila con salto de línea | Desde 150 %: una columna | Igual |
| Botones | Una línea | El texto hace salto de línea y el botón crece | Igual |
| Temporizador | Cifras dentro del anillo | Cifras con tope 1.5 (84 px); el anillo crece hasta el ancho disponible | Si no caben, cifras debajo del anillo |
| Botones de la Sesión y del Resumen | En fila (2 : 1) | Desde 150 %: apilados («Terminar» arriba), en el flujo del documento, nunca en posición absoluta | Igual |
| Página final + «Página · %» | En fila | Desde 150 %: apilados | Igual |
| Toast | Píldora de una línea | Crece en alto (pasa a `{rounded.card}`), ancho máx. pantalla menos márgenes | Igual |
| Hoja | Alto según contenido | Hasta 90 % de la pantalla, contenido desplazable | Igual |
| Portada (imagen y de texto) | No escala | No escala | No escala |

- **Movimiento reducido** (`AccessibilityInfo.isReduceMotionEnabled` / `prefers-reduced-motion`): sin resplandores animados, sin animación del Chip de Racha, Esqueleto fijo sin pulso, desplazamiento instantáneo (también el del Chip de Racha), Toast y hojas aparecen con fundido de ≤ 100 ms o sin animación, anillo del Temporizador y barras sin interpolar.
- **Color:** nunca es el único portador de información (Estados con texto, errores con ícono y texto, progreso con valor, pestaña activa con píldora ≥ 3:1, «Hoy» con etiqueta).
- **Límites de tiempo:** ninguna acción depende de un tiempo corto; ver Toast.
- **Orientación:** la app no se bloquea en vertical (WCAG 1.3.4); ver Responsive & Platform.
- **Escáner:** alternativa sin cámara siempre visible (escribir ISBN o buscar).
- **Gestos:** todo gesto (deslizar, arrastrar, mantener pulsado) tiene un botón o acción accesible equivalente.

## Key Flows

### Flujo 0 — Primer ingreso (Yeison, instala la app un domingo por la tarde) — Épica 1

1. Yeison abre Readi; ve la Entrada con el wordmark y «Continuar con Google» / «Continuar con Apple».
2. Toca Google y elige su cuenta.
3. Llega al Onboarding: Colombia ya está elegida; lee el resumen y toca «Aceptar».
4. **Clímax:** entra a Leyendo y ve el estado vacío con la lámpara encendida y «Agregar un libro»: la app ya es suya y le dice qué hacer.

Fallo: sin conexión al aceptar → aviso y no avanza; cancelar Google → vuelve a la Entrada sin error.

### UJ-1. Yeison guarda en la librería un libro que quiere y lo compra en casa

1. En la librería, toca el Botón Agregar; se abre el Escáner.
2. Apunta a la contraportada; el ISBN se reconoce y aparece la Hoja de Resultado con portada, título y autor.
3. Toca «Quiero» en el Selector de Estado y «Guardar». Toast «Guardado en Quiero». Menos de 10 segundos.
4. En casa, abre Biblioteca, toca el Chip de filtro «Quiero» y abre la Ficha del libro.
5. En «Dónde comprarlo» (primer bloque en Quiero) toca Buscalibre; se abre la búsqueda de ese Libro en el navegador.
6. **Clímax:** encuentra el Libro en Buscalibre y lo compra ahí.
7. Resolución: al recibirlo, toca el Chip de Estado en la Ficha y elige «Tengo» (con teclado: flechas hasta «Tengo» y Enter).

Fallos: ISBN sin resultado → «Crearlo a mano» con ISBN prellenado; queda en su Biblioteca como Libro comunitario Pendiente. Ya en la Biblioteca → abre su Ficha. Sin conexión en la librería → crea a mano con el ISBN leído. Permiso de cámara negado → búsqueda. País sin Librerías → mensaje del bloque vacío. En web, el paso 1 abre ISBN escrito + búsqueda.

### UJ-2. Yeison registra su lectura antes de dormir y ve su racha

1. A las 10 p. m. abre Readi (modo Nocturno); Leyendo muestra el Libro actual y el Chip de Racha «Racha de 4 días».
2. Toca «Empezar a leer»; se abre la Sesión de lectura y arranca el Temporizador. [ASSUMPTION] Atajo deliberado: en el PRD toca el Libro actual y luego «Empezar»; aquí «Empezar a leer» está en la propia tarjeta (desde la Ficha también funciona).
3. Lee 30 minutos y toca «Terminar».
4. «¿En qué página quedaste?» — con «Página» elegido escribe 142 (o elige «%» y escribe 47) y toca «Guardar».
5. **Clímax:** el Resumen muestra 30 min, 18 páginas, progreso 47 % y el Chip de Racha sube a «Racha de 5 días» — «Llevas 5 días seguidos leyendo.»
6. Resolución: vuelve a Leyendo con el progreso actualizado y la Racha sumada para hoy.

Fallos: cierra la app con el Temporizador corriendo → al volver encuentra la Sesión activa con el tiempo real. Sin conexión → todo funciona y se sincroniza después. Página mayor que el total → error bajo el campo. Página menor que la inicial → [ASSUMPTION] el campo lo señala y pide confirmar. Libro sin número de páginas → solo %. Sesión de menos de 1 minuto → se guarda pero no suma a la Racha (aviso en el Resumen).

### UJ-3. Yeison organiza su Biblioteca con listas propias

1. En la Ficha del libro toca «Agregar a lista».
2. Se abre una hoja con sus Listas (con check en las que ya contienen el Libro) y «Crear una Lista».
3. Elige «Para regalar» (o crea «Club de lectura» escribiendo el nombre); Toast «Agregado a Para regalar».
4. Va a Biblioteca → Mis Listas y abre la Lista «Para regalar».
5. **Clímax:** ve solo esos Libros, cada uno con su Chip de Estado visible.

Fallos: nombre de Lista repetido → [ASSUMPTION] se permite pero el campo lo advierte. Borrar la Lista → confirmación que aclara que los Libros siguen en la Biblioteca (FR-11).

### Prestado — Yeison le presta a Ana un libro que ya leyó (FR-10)

1. Abre la Ficha de un Libro en Leído; ve la fila «Prestado · No».
2. Toca la fila; se abre la hoja «Prestado».
3. Escribe «Ana» en «¿A quién?»; «Desde» ya dice hoy; toca «Guardar».
4. **Clímax:** la Ficha muestra «Prestado a Ana desde el 3 de enero», y el filtro Prestado de la Biblioteca lo incluye.
5. Resolución: cuando Ana lo devuelve, abre la fila y toca «Ya me lo devolvieron»; Toast con «Deshacer».

Fallos: «¿A quién?» vacío → error bajo el campo, no guarda. Libro en Quiero o Abandonado → la fila no aparece (si había marca, la línea «Prestado oculto» de State Patterns). Sin conexión → funciona igual.

### Importar — Yeison trae su historial de Goodreads (FR-26, FR-27)

1. Perfil → «Importar» → elige «Goodreads» o «CSV» y el archivo.
2. Ve «Importando… 120 de 480 Libros»; puede salir y seguir usando la app.
3. **Clímax:** Toast «Importación terminada» → Resumen de importación: 452 importados, 20 duplicados, 8 fallidos (con lista).
4. Resolución: su Biblioteca muestra los Libros con sus Estados y calificaciones.

Fallos: archivo no válido → Aviso en línea, no importa nada. Sin conexión → Aviso en línea con «Reintentar».

### Borrar cuenta — Yeison se va (FR-2)

1. Perfil → «Borrar cuenta».
2. Hoja de confirmación explícita que nombra lo que se borra (Biblioteca, Listas, lecturas, notas), dice que es irreversible y que sus Libros comunitarios aprobados quedan en el Catálogo sin su nombre; botón «Borrar mi cuenta» (en `{colors.error}` como texto, no relleno).
3. «Borrando…» sin poder cancelar.
4. **Clímax:** vuelve a la Entrada; nada suyo queda en el dispositivo.

Fallos: sin conexión → Aviso en línea en la hoja y el botón deshabilitado con el motivo; nada se borra. Error del servidor → Aviso en línea + «Reintentar»; la cuenta sigue intacta.

### Descubrir (FR-25, FR-29 a FR-32; H3)

Antes de H3 la pestaña muestra el estado «Pronto». Desde H3, cuatro secciones, cada una con su estado vacío propio; todo se lee en línea (sin conexión, Aviso en línea con «Reintentar»):

- **(a) Novedades de Autores seguidos** (FR-25): Filas de libro con acción; el «+» agrega a Quiero.
- **(b) Listas de Readi** (FR-30): listas curadas por el fundador desde el panel de Supabase (sin pantalla de administración); solo se ven las publicadas. Tocar una lista abre su detalle; cada Libro se agrega a Quiero con un toque.
- **(c) Lo más guardado en Colombia** (FR-31): **regla de umbral y rangos** — un Libro aparece solo si 10 o más Lectores de Colombia lo tienen en Quiero o Leyendo; se muestra un rango redondeado («Más de 50 Lectores»), nunca un número exacto, un puesto ni quién lo guardó. Se recalcula al menos una vez al día. Los conteos son agregados y anónimos (NFR-5) y la política de privacidad lo informa.
- **(d) Librerías y eventos** (FR-32): Filas de Librería variante evento; abren la página de la Librería fuera de la app. Sin precios ni descuentos; publicadas desde el panel; no generan notificaciones (SM-C1).

Sin recomendaciones con IA.

## Inspiration & Anti-patterns

- **Tomado de Bookly:** la interacción con los libros — Temporizador de Sesión de lectura como gesto central, estadísticas visibles, portada grande como protagonista, tono cercano y formas redondeadas. Sus colores no.
- **Tomado de las apps de bienestar nocturnas** (dirección Nocturno): pantalla de lectura atenuada y calmada, luz cálida sobre fondo oscuro.
- **Rechazado — el aspecto de Goodreads:** interfaz densa y anticuada. Se conservan funciones equivalentes (estantes → Estados, importar su CSV), no su look.
- **Rechazado — red social:** perfiles públicos, feed, seguidores, reseñas públicas (PRD §8).
- **Rechazado — recomendaciones con IA** (PRD §8): Descubrir se basa en autores seguidos, curaduría humana y conteos agregados.
- **Rechazado — tienda:** precios, disponibilidad, banners de compra (PRD §8, SM-C1).

## Responsive & Platform

| Contexto | Comportamiento |
|---|---|
| Teléfono < 768 px (iPhone, Android, web móvil) | Una columna, barra inferior con Agregar central. Referencia principal. |
| 768 – 1023 px (iPad en vertical, ventanas medianas) | Contenido en una columna centrada de `{spacing.column-content-max}`; barra inferior centrada con ancho máx. `{spacing.tab-bar-max}`. Formularios y textos largos ≤ `{spacing.column-max}`. [ASSUMPTION] Referencia: [`mockups/key-ancho.html`](mockups/key-ancho.html). |
| ≥ 1024 px (iPad en horizontal, web de escritorio) | Riel lateral izquierdo con Agregar arriba y los cuatro destinos debajo, ícono + etiqueta. Ficha del libro a dos columnas (portada, Estado, Prestado y acciones a la izquierda en `{spacing.ficha-aside-width}`; detalle a la derecha hasta `{spacing.ficha-main-max}`); Biblioteca en cuadrícula de Tarjetas de libro. Formularios ≤ `{spacing.column-max}`. |
| Orientación | Vertical y horizontal permitidas en iPhone, Android, iPad y tabletas Android (`app.json`: `orientation` deja de ser `portrait`). El layout sigue al ancho, no a la orientación. |
| Teléfono en horizontal | Ancho < 1024: barra inferior centrada (máx. `{spacing.tab-bar-max}`); contenido en columna centrada de ≤ `{spacing.column-max}` con desplazamiento vertical. Leyendo: portada del Libro actual a la izquierda y datos a la derecha. Sesión de lectura: anillo a la izquierda, botones a la derecha. Hojas a ≤ `{spacing.column-max}` de ancho, centradas. [ASSUMPTION] El Escáner funciona en ambas orientaciones; solo se fija en vertical si la librería de cámara lo exige. |
| Teclado en web | Ver Interaction Primitives; hover solo como refuerzo, nunca como única forma de ver una acción. `scroll-padding-bottom` según Accessibility Floor. |
| Solo en móvil | Escáner, Capturar cita con la cámara, Widget, Live Activity (iPhone), avisos push de Libro nuevo. En web, sus puntos de entrada no aparecen (no se muestran deshabilitados). |
| Modos de la web | Con modo sin conexión (navegadores aislados, p. ej. Cloudflare Pages en Chrome/Edge/Firefox): igual que móvil, una sola pestaña. Solo con conexión (Safari/WebKit siempre; hoy toda la web en GitHub Pages): ver State Patterns. |
| Exportar | Móvil: hoja de compartir del sistema. Web: descarga (FR-28). |
| Inicio de sesión | Móvil: SDK nativo (Apple nativo en iPhone). Web y Apple en Android: redirección OAuth con pantalla «Terminando de iniciar sesión…». |

## Open Questions

1. ~~**Descubrir necesita FR nuevas en el PRD.**~~ **Resuelta (2026-12-30, `sprint-change-proposal-2026-12-30.md`):** el PRD v0.5 agrega FR-29 a FR-32 (§4.8) y Descubrir se construye en **H3**, junto a Seguir autores (Épica 11); antes, la pestaña muestra «Pronto». (a) Novedades de Autores seguidos reutiliza los datos de FR-24/FR-25 (sigue sujeta a P-3); (b) el fundador cura las listas y publica las novedades de Librerías desde el **panel de Supabase**, sin pantalla de administración; (c) «lo más guardado en Colombia» muestra solo Libros con **10 o más Lectores**, en **rangos** («Más de 50 Lectores»), nunca números exactos ni puestos (la maqueta con «1.240 lectores este mes» queda superada); NFR-5 y la política de privacidad cubren los conteos agregados y anónimos; (d) las novedades y eventos de Librerías van sin precios ni descuentos y no generan notificaciones (SM-C1).
2. **Nombre «Readi».** El fundador verificó que ya existe una marca registrada «Readi» y decidió mantenerlo como nombre de trabajo; requiere revisión legal antes del lanzamiento (Historia 10.5). Hoy la app muestra «Biblioteca» (i18n `welcome.title`, `signIn.title`, política). Si cambia, solo cambia el wordmark. Falta decidir también cómo debe pronunciarlo el lector de pantalla («ready» o «re-a-di»).
3. **Logo e ícono de app.** Solo existe el wordmark; faltan ícono de app (iOS/Android), favicon y pantalla de arranque.
4. **Quitar de mi Biblioteca.** El menú «…» lo ofrece (decidido), pero no hay FR que diga qué pasa con las notas, citas, Sesiones de lectura, calificación, Listas y la marca Prestado del Libro quitado (¿se borran o se conservan si vuelve a agregarlo?), ni si cuenta para la Racha y las Estadísticas ya registradas. Define el texto de la confirmación.
5. **Maquetas que faltan.** En [`mockups/`](mockups/) están, con los tokens actuales y en claro y oscuro: Leyendo, Sesión y Resumen, Biblioteca, Ficha (con el Menú «…» y el Selector de Estado en hoja), Descubrir, pantallas anchas (iPad en vertical y web ≥ 1024 con riel lateral) y una tira de estados (Biblioteca vacía, buscador sin resultados, web solo con conexión, Toast con «Deshacer», Pestaña bloqueada); índice en [`mockups/key-screens-index.html`](mockups/key-screens-index.html). Las exploraciones de base ([`mockups/components-1.html`](mockups/components-1.html), [`mockups/typography-1.html`](mockups/typography-1.html)) siguen siendo anteriores a Nunito y a la píldora activa. Faltan: Biblioteca en cuadrícula (≥ 1024) y teléfono en horizontal; Leyendo vacío con la paleta actual, filtro sin Libros, Descubrir vacío y con Esqueleto, Avisos en línea de «Dónde comprarlo»; hoja de Prestado, Reportar y menú «…» anclado en pantallas anchas; portada de texto; Escáner, Hoja de Resultado, Crear a mano, Autor, Mis Listas, Perfil, Importar / Resumen de importación, Entrada y Onboarding; Widget y Live Activity (H3).
6. **Selector de modo de color.** ¿Basta con seguir el sistema o el Lector puede forzar claro/oscuro?
7. **Gráficas de Estadísticas.** Forma de mes y año (barras, calendario de Racha) sin explorar visualmente; la semana ya tiene regla (`DESIGN.md` § Components → Gráfica de Estadísticas).
8. **Mayúsculas de Libro, Lector y Librería en la interfaz.** Estados, Racha, Meta, Lista y Ficha van con mayúscula (decidido). Libro, Lector y Librería son del Glosario, pero la propia espina y las maquetas los escriben en minúscula en frases («Este libro aún no tiene librerías en tu país», «48 libros»). Decidir una regla para el texto visible y aplicarla a i18n.
