---
name: Readi
status: draft
created: 2026-12-29
updated: 2026-12-30
sources:
  - _bmad-output/planning-artifacts/prds/prd-library-2026-10-22/prd.md
  - _bmad-output/planning-artifacts/architecture/architecture-library-2026-12-15/ARCHITECTURE-SPINE.md
  - _bmad-output/planning-artifacts/epics.md
---

# Readi — Experience Spine

> Contrato de comportamiento. `DESIGN.md` es la identidad visual; este archivo es la experiencia. Los términos del Glosario del PRD (§3) se usan tal cual: Lector, Libro, Catálogo, Libro comunitario, Biblioteca, Estado, Prestado, Lista, Ficha del libro, Escáner, Sesión de lectura, Racha, Meta, Librería, Enlace de librería, Autor seguido. Las espinas ganan sobre cualquier maqueta de `.working/`.

## Foundation

- **Superficies:** teléfono iPhone y Android como superficie principal; web (navegador de escritorio, iPad y navegador del teléfono) con el mismo código (NFR-1). Un solo producto, multi-superficie.
- **Sistema de UI:** propio, sobre React Native + Expo (Expo Router, react-native-web). No hereda de un sistema de componentes externo; hereda de la plataforma solo la navegación del sistema (gesto atrás en iOS, botón atrás en Android, historial del navegador en web), el tamaño de letra del sistema y los lectores de pantalla. Los componentes visuales compartidos viven en `src/ui` (arquitectura).
- **Identidad visual:** `DESIGN.md` (tokens `{colors.*}`, `{typography.*}`, `{rounded.*}`, `{spacing.*}`, `{components.*}`).
- **Modo de color:** sigue el ajuste del sistema; claro de día, Nocturno de noche. Sin interruptor propio en el MVP. [ASSUMPTION]
- **Idioma:** español (`es-CO`), todas las cadenas por i18n (NFR-4).
- **Datos:** la app lee y escribe en la base local y sincroniza sola (AD-1); la UI no espera a la red salvo en las excepciones de State Patterns.

## Information Architecture

### Navegación principal

Barra inferior con cinco destinos, en este orden: **Leyendo** (inicio) · **Biblioteca** · **Agregar** (botón central destacado) · **Descubrir** · **Perfil**. No hay menú hamburguesa ni cajón. Agregar no es una pestaña: abre un flujo modal y, al cerrarlo, vuelve a la pestaña de origen.

### Superficies

| Superficie | Se llega desde | Propósito | FR / UJ |
|---|---|---|---|
| **Entrada** (`sign-in`) | Primer arranque / sesión cerrada | «Continuar con Google» y «Continuar con Apple» | FR-1 · existe (Épica 1) |
| **Onboarding** (`onboarding`) | Primera entrada sin consentimiento | País (Colombia preseleccionada) + aceptar política; bloquea el resto de la app | FR-3, FR-13 · existe |
| **Política de privacidad** (`/privacidad`) | Onboarding, Perfil | Texto completo de la política | FR-3 · existe |
| **Leyendo** (pestaña) | App abierta, Widget (FR-22) | Wordmark + Chip de Racha; **Libro actual** con «Empezar a leer»; avance de Metas; debajo de la Racha, **Estadísticas** (tiempo, páginas, ritmo, Libros terminados por semana / mes / año) | FR-15, FR-19, FR-20 · UJ-2 |
| **Sesión de lectura** | «Empezar a leer» en Leyendo o en la Ficha | Pantalla completa con Temporizador, «Pausar» y «Terminar» | FR-15 · UJ-2 |
| **Resumen de la sesión** | «Terminar» → página final | Pide página o %; muestra minutos, páginas, progreso y Racha actualizada | FR-15, FR-16, FR-20 · UJ-2 |
| **Biblioteca** (pestaña) | Barra inferior | Chips de filtro por Estado con conteos, Prestado, buscador dentro de la Biblioteca, y las **Listas** del Lector | FR-9, FR-10, FR-11 · UJ-1, UJ-3 |
| **Lista** (detalle) | Biblioteca → Lista | Solo los Libros de esa Lista, con su Estado visible; renombrar y borrar | FR-11 · UJ-3 |
| **Ficha del libro** | Cualquier Tarjeta o Fila de libro | Datos, Selector de Estado, Prestado, Listas, progreso, calificación, notas, citas, «Dónde comprarlo»; acceso a «Empezar a leer» si está en Leyendo; «Reportar» si es Libro comunitario aprobado | FR-8, FR-9–FR-18 · UJ-1, UJ-3 |
| **Dónde comprarlo** (bloque de la Ficha) | Ficha del libro | Filas de Librería del país; cada una abre el Enlace de librería fuera de la app | FR-13, FR-14 · UJ-1 |
| **Notas y citas** | Ficha | Lista, crear, editar, borrar; cita con página; «Capturar con la cámara» en móvil | FR-17, FR-23 |
| **Calificar y reseñar** | Ficha (Estado Leído o Abandonado), sugerencia al llegar a 100 % | Estrellas + reseña privada | FR-16, FR-18 |
| **Agregar** (flujo) | Botón Agregar | Móvil: abre el **Escáner** con acceso a «Buscar» y «Crear a mano». Web: abre ISBN escrito + búsqueda | FR-4, FR-5, FR-6 · UJ-1 |
| **Escáner** (solo iPhone y Android) | Agregar | Cámara a pantalla completa que reconoce ISBN-10/13 | FR-4 · UJ-1 |
| **Resultado del Libro** (hoja) | Escáner o búsqueda | Portada, título, autor, Selector de Estado, «Guardar» | FR-4, FR-5 · UJ-1 |
| **Búsqueda** | Agregar, Escáner | Buscador por título, autor o ISBN; resultados combinados | FR-5 |
| **Crear Libro a mano** | Sin resultado en Escáner o Búsqueda | Título y autor obligatorios; editorial, ISBN (prellenado si vino del Escáner), páginas, portada | FR-6 · UJ-1 |
| **Autor** | Autor en la Ficha | Bibliografía (marca lo que ya está en la Biblioteca), «Seguir», agregar a «Quiero» | FR-24 |
| **Descubrir** (pestaña) | Barra inferior | Cuatro secciones: (a) novedades de Autores seguidos, (b) listas curadas por el fundador, (c) lo más guardado en Colombia (conteos anónimos agregados), (d) novedades y eventos de Librerías aliadas, sin precios | **Sin FR** — ver Open Questions |
| **Perfil** (pestaña) | Barra inferior | País, Autores seguidos, Importar (Goodreads, CSV), Exportar, Política de privacidad, contacto para consultas y reclamos, Cerrar sesión, Borrar cuenta | FR-1, FR-2, FR-3, FR-13, FR-24, FR-26–FR-28 · existe (parcial) |
| **Resumen de importación** | Perfil → Importar | Importados, duplicados, fallidos (con lista) | FR-26, FR-27 |
| **Pestaña bloqueada** (web) | Segunda pestaña del navegador | Pantalla completa «La app ya está abierta en otra pestaña» + «Recargar» | NFR-2 · existe |
| **Aviso solo con conexión** (web) | Navegadores sin modo sin conexión | Aviso en línea discreto | AD-11 · existe (en Perfil) |

Profundidad modal: un nivel. Una hoja puede abrirse sobre una pantalla, nunca sobre otra hoja; la Sesión de lectura es pantalla completa, no hoja. [ASSUMPTION]

[ASSUMPTION] Con varios Libros en Estado Leyendo, el Libro actual es el de la Sesión de lectura más reciente; los demás aparecen debajo como Filas de libro compactas («También estás leyendo»).

[ASSUMPTION] La edición de Metas se abre tocando la Tarjeta de estadística de Metas en Leyendo (FR-19 solo fija dónde se ve el avance).

Referencias de composición (personalidad, no layout final): [`.working/direction-nocturno.html`](.working/direction-nocturno.html) — Leyendo, Sesión de lectura y estado vacío. Esa maqueta muestra una barra con «Listas» y «Estadísticas» que ya no aplica: gana esta tabla.

## Voice and Tone

Microcopia. La voz de marca está en `DESIGN.md` § Brand & Style. Tuteo siempre; cálida y sobria; frases cortas y completas; sin exceso de emojis ni exclamaciones; nunca «usuario» ni jerga técnica. Los nombres de Estado, Racha, Meta, Lista y Ficha se escriben con mayúscula inicial como en el Glosario. Copias existentes en `src/i18n/locales/es-CO.json` ya siguen esta voz y se conservan.

| Do | Don't |
|---|---|
| «Llevas 5 días seguidos leyendo.» | «¡¡Increíble racha de 5 días!! 🔥🔥» |
| «Guardado en **Quiero**.» | «Libro agregado exitosamente ✓» |
| «Aún no estás leyendo nada.» + «Agregar un libro» | «No hay datos para mostrar.» |
| «No encontramos este ISBN. ¿Lo creas tú? Ya llenamos el número.» | «Error 404: libro no encontrado» |
| «Sin conexión. Tus cambios quedan guardados en este teléfono y se suben solos.» | «Network error» |
| «Necesitas conexión a internet para aceptar. Revisa tu conexión e inténtalo de nuevo.» (existente) | Mensajes sin salida o sin traducir |
| «¿En qué página quedaste?» | «Ingrese el número de página final» (usted, formal) |
| «Este libro aún no tiene librerías en tu país.» | Empujar compras: «¡Cómpralo ya!» (PRD SM-C1) |
| Confirmaciones destructivas con consecuencia explícita: «Se borrará la Lista "Para regalar". Tus Libros siguen en tu Biblioteca.» | «¿Está seguro?» |

## Component Patterns

Comportamiento. La especificación visual está en `DESIGN.md` § Components, con los mismos nombres.

| Componente | Uso | Reglas de comportamiento |
|---|---|---|
| Botón primario | Acción principal de la pantalla | Uno por pantalla. Al tocar: estado de carga con texto («Guardando…»), sin spinner suelto; no se puede tocar dos veces. Deshabilitado solo si falta un dato obligatorio, y el motivo se dice en texto cerca. |
| Botón secundario | Acción alternativa («Agregar a lista», «Pausar») | Nunca compite en tamaño con el primario. |
| Enlace | Navegar o abrir fuera («Leer la política», Librería) | Si abre fuera de la app, lo anuncia en su etiqueta accesible («abre en el navegador»). |
| Chip de Estado | Mostrar el Estado de un Libro | Solo lectura en filas y tarjetas; en la Ficha, tocarlo abre el Selector de Estado. |
| Selector de Estado | Elegir o cambiar Estado | Hoja con los cinco Estados; un toque guarda y cierra (sin botón «Guardar»), Toast con «Deshacer» durante 5 s [ASSUMPTION]. Funciona sin conexión (FR-9). Si el Libro estaba Prestado y pasa a Quiero o Abandonado: [ASSUMPTION] la marca Prestado se conserva oculta y se avisa en el Toast. |
| Chip de Racha | Leyendo | Toca → se desplaza a Estadísticas en la misma pestaña. Se actualiza al terminar una Sesión de lectura de 1 minuto o más (Glosario). |
| Chip de filtro | Biblioteca | Selección única entre Estados («Todos» por defecto) + Prestado como filtro adicional [ASSUMPTION]. El conteo se actualiza en vivo. El filtro elegido se recuerda al volver a la pestaña. |
| Tarjeta de libro | Libro actual (Leyendo), resultados | Tocar la tarjeta abre la Ficha; el Botón primario dentro («Empezar a leer») inicia la Sesión de lectura sin pasar por la Ficha. |
| Fila de libro | Biblioteca, Lista, Autor, Descubrir | Tocar → Ficha. Gesto deslizar (móvil) revela «Cambiar Estado» (FR-9); en web y con lector de pantalla, la misma acción está en un botón de menú de la fila y en las acciones accesibles. |
| Portada | Tarjetas, filas, Ficha, Resultado | Carga diferida; mientras carga, Esqueleto con la forma de la portada; sin imagen, portada de texto (DESIGN). |
| Barra de progreso | Tarjetas, Ficha, Metas | Siempre acompañada del valor en texto («Página 142 de 300 · 47 %»). |
| Buscador | Búsqueda, Biblioteca | Busca al escribir con espera de 300 ms [ASSUMPTION]; acepta ISBN con o sin guiones; botón para borrar. Resultado en < 2 s en 4G (NFR-3). |
| Campo de texto | Crear a mano, notas, reseña, página final | Etiqueta visible siempre (no solo placeholder). Validación al salir del campo y al enviar, no a cada tecla. Página final: teclado numérico; acepta página o % (FR-15). |
| Barra inferior | Global | Visible en las cinco superficies raíz; se oculta en Sesión de lectura, Escáner, Onboarding y Entrada. Tocar la pestaña activa vuelve al inicio de su pila y sube al tope. |
| Botón Agregar | Global | Abre el flujo Agregar (Escáner en móvil, ISBN + búsqueda en web). Al guardar, vuelve a la pestaña de origen con un Toast. |
| Toast | Confirmaciones breves | Aparece abajo, sobre la barra; 4 s, o 5 s si trae «Deshacer»; uno a la vez; se anuncia al lector de pantalla (`role="status"`). Nunca para errores que exigen acción (esos van en Aviso en línea). |
| Hoja | Selector de Estado, «Agregar a lista», confirmaciones | Se cierra deslizando abajo, tocando fuera o con Esc; el foco entra al abrir y vuelve al control de origen al cerrar. |
| Aviso en línea | Sin conexión, solo con conexión, errores recuperables | Dentro del contenido, no flotante; con acción («Reintentar») cuando la hay. No bloquea lo que sí funciona. |
| Estado vacío | Toda lista o pestaña sin datos | Una frase que dice qué pasa + una acción que lo resuelve. |
| Esqueleto | Primera carga con datos remotos (búsqueda, Catálogo, Descubrir) | Solo si la espera supera 300 ms [ASSUMPTION]; los datos locales no muestran esqueleto. |
| Temporizador | Sesión de lectura | Cuenta aunque la app se cierre o el teléfono se reinicie (FR-15); al volver muestra el tiempo real. «Pausar» ↔ «Reanudar». «Terminar» pide la página final. Mantiene la pantalla encendida [ASSUMPTION]. En iPhone se refleja en Live Activity (FR-21). |
| Calificación | Calificar y reseñar | Tocar la estrella N fija N; tocar la misma la borra. Solo disponible en Leído o Abandonado (FR-18). |
| Fila de Librería | Dónde comprarlo | Abre el Enlace de librería en el navegador del sistema (fuera de la app) y registra el toque (FR-14). Busca por ISBN o, sin ISBN, por título y autor. |
| Tarjeta de estadística | Estadísticas y Metas en Leyendo | Selector Semana · Mes · Año; las cifras se calculan en el dispositivo y funcionan sin conexión. La de Metas abre la edición de Metas (ambas opcionales; vaciar el campo quita la Meta). |
| Wordmark | Cabecera de Leyendo, Entrada | No es interactivo. Etiqueta accesible «Readi». |
| Anillo de foco | Web y teclado físico | Visible solo con foco de teclado, nunca con toque. |

## State Patterns

| Estado | Superficie | Tratamiento |
|---|---|---|
| Vacío — nada en Leyendo | Leyendo | Estado vacío «Aún no estás leyendo nada» · «Elige tu próximo libro…» + «Agregar un libro» (primario) y «Escanear código ISBN» (secundario, solo móvil). Chip de Racha en reposo. Referencia: `direction-nocturno.html`, tercera pantalla. |
| Vacío — Biblioteca | Biblioteca | «Tu Biblioteca está vacía.» + «Agregar un libro». |
| Vacío — filtro sin Libros | Biblioteca | «No tienes Libros en Quiero.» sin acción extra; los chips siguen visibles. |
| Vacío — Lista | Lista | «Esta Lista no tiene Libros. Agrégalos desde la Ficha de cada Libro.» |
| Vacío — sin Listas | Biblioteca | Fila «Crear una Lista». |
| Vacío — Metas | Leyendo | Tarjeta de estadística de Metas con «Define una Meta» (opcional, FR-19). |
| Vacío — Notas y citas | Ficha | «Aún no tienes notas ni citas de este Libro.» + «Agregar nota». |
| Vacío — Estadísticas | Leyendo | «Tus estadísticas aparecen después de tu primera Sesión de lectura.» |
| Vacío — Dónde comprarlo fuera de Colombia | Ficha | «Este libro aún no tiene librerías en tu país.» + Enlace «Cambiar país» (FR-13). |
| Vacío — Descubrir sin Autores seguidos | Descubrir | La sección (a) invita a seguir autores desde la Ficha; las demás secciones se muestran igual. [ASSUMPTION] |
| Cargando — datos locales | Todas | Sin indicador; la base local responde de inmediato. |
| Cargando — remoto | Búsqueda, Resultado, Descubrir, Autor | Esqueleto con la forma final. |
| Sin resultados | Búsqueda | «No encontramos nada con "…".» + «Crear a mano» (FR-5). |
| Sin resultado de ISBN | Escáner | Hoja «No encontramos este ISBN» + «Crearlo a mano» con ISBN prellenado (FR-4, FR-6). |
| Ya en la Biblioteca | Escáner / Búsqueda | Toast «Ya está en tu Biblioteca» y abre su Ficha (FR-4). |
| Libro comunitario Pendiente | Ficha (creador) | Aviso en línea «Solo tú ves este Libro hasta que lo revisemos.» Rechazado: [ASSUMPTION] mismo aviso con «No fue aprobado; sigue en tu Biblioteca». |
| Sin conexión — móvil y web con modo sin conexión | Global | Biblioteca, Listas, Estados, Sesiones, notas: funcionan igual; sin banner permanente. Toast único al perder conexión: «Sin conexión. Tus cambios quedan guardados y se suben solos.» Lo que necesita red (búsqueda, Escáner con consulta al Catálogo, Descubrir, Dónde comprarlo, importar) muestra Aviso en línea en su lugar con «Reintentar». El Escáner sin conexión ofrece crear a mano con el ISBN leído. |
| Sin conexión al cerrar sesión con cambios pendientes | Perfil | Hoja de confirmación explícita: «Tienes cambios sin subir. Si cierras sesión sin conexión, se perderán.» (FR-1). |
| Solo con conexión (web) | Web en Safari/iPad/iPhone, y hoy toda la web en GitHub Pages | Aviso en línea discreto en Perfil y una vez por sesión en Leyendo [ASSUMPTION]: «Sin modo sin conexión en este navegador: necesitas internet para usar la app.» (existente). Si además se pierde la conexión: Aviso en línea en cada pantalla, acciones de escritura deshabilitadas con el motivo en texto, nada se da por guardado. |
| Pestaña bloqueada (web) | Segunda pestaña | Pantalla completa existente: «La app ya está abierta en otra pestaña» + «Recargar». No escribe. |
| Onboarding sin verificar | Onboarding | Si no se puede comprobar si el Lector ya aceptó: «No pudimos comprobar si ya aceptaste. Revisa tu conexión y vuelve a intentarlo.» + «Reintentar»; opción de cerrar sesión. Aceptar sin conexión: aviso y el consentimiento no se registra (Historia 1.6). |
| Borrar cuenta | Perfil | Hoja de confirmación explícita que nombra lo que se borra (Biblioteca, Listas, lecturas, notas) y que es irreversible; requiere conexión; en curso, «Borrando…» sin poder cancelar; al terminar vuelve a la Entrada (FR-2). |
| Importar — archivo no válido | Perfil → Importar | Aviso en línea «Este archivo no parece un CSV de Goodreads» (o «…sin columnas de título y autor») sin importar nada; resultado parcial → Resumen de importación con fallidos listados (FR-26, FR-27). |
| Libro Prestado | Ficha | La Ficha muestra «Prestado a … desde …» bajo el Chip de Estado; solo disponible en Tengo, Leyendo o Leído (Glosario); privado (FR-10). |
| Error de inicio de sesión | Entrada | Cancelar: mensaje breve, sin error. Red: mensaje + «Reintentar» (existente). |
| Error recuperable | Cualquiera | Aviso en línea con texto de `AppError.code` traducido + «Reintentar». Nunca se pierde lo escrito. |
| Base local no disponible | Global | «No pudimos abrir los datos guardados en este dispositivo. La app seguirá funcionando con conexión a internet.» (existente). |
| Permiso de cámara negado | Escáner, Capturar cita | Explicación + «Abrir ajustes» + alternativa «Buscar por título o ISBN». |
| Notificaciones negadas | Autor seguido (FR-25) | Se sigue mostrando en Descubrir (a); sin insistir. [ASSUMPTION] |
| Sesión de lectura activa al volver | Leyendo / Sesión | La app abre la Sesión activa con el tiempo real (FR-15). Si se intenta iniciar otra: hoja «Ya tienes una Sesión activa de "…"» con «Ir a esa sesión». |
| Sesión < 1 minuto | Resumen | Se guarda, y el resumen dice «Las sesiones de menos de 1 minuto no suman a tu Racha.» |
| Progreso 100 % | Resumen / Ficha | Sugerencia «¿Lo terminaste? Márcalo como Leído y califícalo.» (FR-16); no cambia el Estado sola. |
| Foco | Web | Anillo de foco en todo control; orden de foco = orden de lectura. |

## Interaction Primitives

- **Tocar** para actuar; **deslizar** sobre una Fila de libro para cambiar Estado (móvil); **arrastrar abajo** para cerrar hojas; **atrás del sistema** siempre funciona y nunca descarta datos escritos sin confirmar.
- **Teclado en web:** Tab / Shift+Tab en orden de lectura; Enter y Espacio activan; Esc cierra hojas y Toast; flechas mueven la selección entre Chips de filtro y dentro del Selector de Estado. [ASSUMPTION] Atajo «/» enfoca el buscador en Biblioteca y Búsqueda; sin más atajos en el MVP.
- **Guardado:** automático y local para Estados, Listas, Prestado, progreso; explícito («Guardar») solo en formularios (crear a mano, nota, reseña).
- **Deshacer** en vez de confirmar para acciones reversibles (cambiar Estado, quitar de Lista). Confirmación explícita solo para lo irreversible (borrar Lista, borrar nota, borrar cuenta, cerrar sesión con cambios sin subir).
- **Háptica** ligera al guardar un Libro y al terminar una Sesión, solo en móvil y respetando el ajuste del sistema. [ASSUMPTION]
- **Movimiento:** transiciones cortas (≤ 250 ms) y sobrias; el Chip de Racha puede hacer una sola animación breve al subir. [ASSUMPTION]
- **Prohibido:** confeti y celebraciones, badges rojos de pendientes, notificaciones o banners para empujar compras (SM-C1), premiar más minutos de lectura (SM-C2), carruseles automáticos, pantallas de bienvenida de varias páginas, modales sobre modales.

## Accessibility Floor

Comportamiento. El contraste visual está en `DESIGN.md` (todo par WCAG AA verificado).

- **Tamaño de letra:** Dynamic Type (iOS), escala de fuente (Android) y zoom del navegador hasta **200 %** sin truncar controles ni perder contenido: las filas crecen en alto, las tarjetas pasan a una columna (portada encima del texto), la barra inferior conserva ícono + etiqueta en hasta dos líneas. Base: `{typography.body}` 17 px; mínimo `{typography.label}` 13 px.
- **Lectores de pantalla:** VoiceOver y TalkBack en todos los flujos UJ-1 a UJ-3 (NFR-7), y lectores de pantalla en web. Todo control tiene etiqueta, rol y estado («Quiero, Estado, seleccionado»). Tarjetas y filas se leen como un solo elemento («Cien años de soledad, Gabriel García Márquez, Leyendo, 47 %»). El Temporizador anuncia el tiempo al pausar y al terminar, no cada segundo. El Toast y los Avisos se anuncian como estado. Cambiar de pestaña anuncia la pantalla.
- **Teclado (web):** UJ-1 a UJ-3 completos solo con teclado (NFR-7); sin trampas de foco; Esc cierra; el foco vuelve al origen al cerrar una hoja; enlace «Saltar al contenido» [ASSUMPTION].
- **Áreas táctiles:** ≥ 44 pt en iOS y ≥ 48 dp en Android; en la práctica `{spacing.target-min}` 48 en todas las plataformas.
- **Movimiento reducido:** con «Reducir movimiento» activo no hay resplandores animados, ni animación del Chip de Racha, ni pulso del Esqueleto (queda fijo); las transiciones pasan a fundido instantáneo.
- **Color:** nunca es el único portador de información (Estados con texto, errores con ícono y texto, progreso con valor).
- **Escáner:** alternativa sin cámara siempre visible (escribir ISBN o buscar).
- **Gestos:** todo gesto (deslizar, arrastrar) tiene un botón equivalente.

## Key Flows

### Flujo 0 — Primer ingreso (Yeison, instala la app un domingo por la tarde) — Épica 1

1. Yeison abre Readi; ve la Entrada con el wordmark y «Continuar con Google» / «Continuar con Apple».
2. Toca Google y elige su cuenta.
3. Llega al Onboarding: Colombia ya está elegida; lee el resumen y toca «Aceptar».
4. **Clímax:** entra a Leyendo y ve el estado vacío con la lámpara encendida y «Agregar un libro»: la app ya es suya y le dice qué hacer.

Fallo: sin conexión al aceptar → aviso y no avanza; cancelar Google → vuelve a la Entrada sin error.

### UJ-1. Yeison guarda en la librería un libro que quiere y lo compra en casa

1. En la librería, toca el Botón Agregar; se abre el Escáner.
2. Apunta a la contraportada; el ISBN se reconoce y aparece la hoja de Resultado con portada, título y autor.
3. Toca «Quiero» en el Selector de Estado y «Guardar». Toast «Guardado en Quiero». Menos de 10 segundos.
4. En casa, abre Biblioteca, toca el Chip de filtro «Quiero» y abre la Ficha del libro.
5. En «Dónde comprarlo» toca Buscalibre; se abre la búsqueda de ese Libro en el navegador.
6. **Clímax:** encuentra el Libro en Buscalibre y lo compra ahí.
7. Resolución: al recibirlo, toca el Chip de Estado en la Ficha y elige «Tengo».

Fallos: ISBN sin resultado → «Crearlo a mano» con ISBN prellenado; queda en su Biblioteca como Libro comunitario Pendiente. Ya en la Biblioteca → abre su Ficha. Sin conexión en la librería → crea a mano con el ISBN leído. Permiso de cámara negado → búsqueda. País sin Librerías → mensaje del bloque vacío. En web, el paso 1 abre ISBN escrito + búsqueda.

### UJ-2. Yeison registra su lectura antes de dormir y ve su racha

1. A las 10 p. m. abre Readi (modo Nocturno); Leyendo muestra el Libro actual y el Chip de Racha «Racha de 4 días».
2. Toca «Empezar a leer»; se abre la Sesión de lectura y arranca el Temporizador.
3. Lee 30 minutos y toca «Terminar».
4. «¿En qué página quedaste?» — escribe 142 y confirma.
5. **Clímax:** el Resumen muestra 30 min, 18 páginas, progreso 47 % y el Chip de Racha sube a «Racha de 5 días» — «Llevas 5 días seguidos leyendo.»
6. Resolución: vuelve a Leyendo con el progreso actualizado y la Racha sumada para hoy.

Fallos: cierra la app con el Temporizador corriendo → al volver encuentra la Sesión activa con el tiempo real. Sin conexión → todo funciona y se sincroniza después. Página menor que la inicial → [ASSUMPTION] el campo lo señala y pide confirmar. Sesión de menos de 1 minuto → se guarda pero no suma a la Racha (aviso en el Resumen).

### UJ-3. Yeison organiza su Biblioteca con listas propias

1. En la Ficha del libro toca «Agregar a lista».
2. Se abre una hoja con sus Listas (con check en las que ya contienen el Libro) y «Crear una Lista».
3. Elige «Para regalar» (o crea «Club de lectura» escribiendo el nombre); Toast «Agregado a Para regalar».
4. Va a Biblioteca y abre la Lista «Para regalar».
5. **Clímax:** ve solo esos Libros, cada uno con su Chip de Estado visible.

Fallos: nombre de Lista repetido → [ASSUMPTION] se permite pero el campo lo advierte. Borrar la Lista → confirmación que aclara que los Libros siguen en la Biblioteca (FR-11).

### Descubrir

Sin flujo: las fuentes no tienen FR ni recorrido para Descubrir. Ver Open Questions.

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
| Teléfono (iPhone, Android, web móvil) | Una columna, barra inferior con Agregar central. Referencia principal. |
| iPad y web ancha ≥ 768 px [ASSUMPTION] | Contenido en columna centrada; la Ficha del libro pasa a dos columnas (portada y acciones a la izquierda, detalle a la derecha); la Biblioteca muestra cuadrícula de Tarjetas de libro. Formularios y textos largos ≤ `{spacing.column-max}`. |
| Web de escritorio ≥ 1024 px [ASSUMPTION] | La barra inferior pasa a riel lateral izquierdo con los mismos cinco destinos en el mismo orden; Agregar como Botón primario arriba del riel. Ver Open Questions. |
| Teclado en web | Ver Interaction Primitives; hover solo como refuerzo, nunca como única forma de ver una acción. |
| Solo en móvil | Escáner, Capturar cita con la cámara, Widget, Live Activity (iPhone), avisos push de Libro nuevo. En web, sus puntos de entrada no aparecen (no se muestran deshabilitados). |
| Modos de la web | Con modo sin conexión (navegadores aislados, p. ej. Cloudflare Pages en Chrome/Edge/Firefox): igual que móvil, una sola pestaña. Solo con conexión (Safari/WebKit siempre; hoy toda la web en GitHub Pages): ver State Patterns. |
| Exportar | Móvil: hoja de compartir del sistema. Web: descarga (FR-28). |
| Inicio de sesión | Móvil: SDK nativo (Apple nativo en iPhone). Web y Apple en Android: redirección OAuth con pantalla «Terminando de iniciar sesión…». |

## Open Questions

1. **Descubrir necesita FR nuevas en el PRD.** La pestaña y sus cuatro secciones están decididas (memlog), pero no hay FR, recorrido ni historias. Antes de construirla: `bmad-correct-course` o `bmad-prd`. Puntos a resolver allí: (a) novedades de Autores seguidos depende de FR-24/FR-25 y de P-3 (fuente de libros nuevos); (b) herramienta para que el fundador cure listas; (c) «lo más guardado en Colombia» debe conciliarse con NFR-5 (umbral mínimo de agregación, aviso en la política); (d) qué es una «Librería aliada» y cómo se publican sus novedades sin chocar con SM-C1 (no empujar compras). Falta un recorrido con protagonista y clímax para escribir el Key Flow.
2. **Nombre «Readi».** Pendiente verificar disponibilidad en App Store, Google Play, dominio y marca (SIC Colombia). Hoy la app muestra «Biblioteca» (i18n `welcome.title`, `signIn.title`, política). Si cambia, solo cambia el wordmark.
3. **Logo e ícono de app.** Solo existe el wordmark; faltan ícono de app (iOS/Android), favicon y pantalla de arranque.
4. **Navegación en pantallas anchas.** ¿Riel lateral en escritorio o barra inferior en todas partes? Supuesto actual en Responsive & Platform.
5. **Mock de pantallas clave.** Solo hay maquetas de dirección (Leyendo, Sesión, vacío) con la paleta anterior y hojas de tokens/componentes. Ficha del libro, Biblioteca, Escáner, Resumen de la sesión, Estadísticas, Descubrir y Perfil se construirían solo desde las espinas. Widget y Live Activity no tienen diseño.
6. **Selector de modo de color.** ¿Basta con seguir el sistema o el Lector puede forzar claro/oscuro?
7. **Gráficas de Estadísticas.** Forma (barras, calendario de Racha) sin explorar visualmente.
