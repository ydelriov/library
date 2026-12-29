# PRD Quality Review — PRD – App de biblioteca y lectura (iOS)

## Overall verdict
El PRD tiene una tesis reconocible (biblioteca + cotización local en Colombia, con catálogo comunitario), un alcance MVP explícito y NFRs mayormente concretos. Pero para un lanzamiento público y un documento que alimenta UX, arquitectura e historias, se queda corto. El diferenciador depende de una API y de unos programas de afiliados que no se han validado ("Pendiente de confirmar", §4). Muchos FRs no dicen qué significa "terminado", y algunos no tienen historia. Tampoco hay User Journeys, glosario, supuestos marcados ni preguntas abiertas. Además, el handoff está escrito para BMAD v4 (PO, SM, fragmentación en `docs/`) y no coincide con las herramientas v6 instaladas.

## Decision-readiness — thin
Las decisiones técnicas se enuncian como decisiones ("**Decisión central:** app iOS nativa en SwiftUI con Supabase como backend desde el día uno", §4). Las de producto que más pesan están escondidas o sin tomar. El tema más arriesgado del PRD es si la API de Mercado Libre y los afiliados permiten mostrar precios en Colombia, y aparece en una sola línea al final de §4: "**Pendiente de confirmar:** términos vigentes de la API y del programa de afiliados de Mercado Libre y Buscalibre". No es una pregunta abierta con dueño, fecha ni plan B, y aun así §1 la presenta como el "**Diferenciador**".

Los trade-offs solo dicen qué se eligió, nunca qué se cedió. Por qué Supabase y no CloudKit/SwiftData + iCloud en una app solo iOS con "Costo de infraestructura cercano a cero" (NFR9). Por qué SwiftUI nativo si la justificación es "una futura versión Android". Por qué el login por correo es "opcional" (FR1): ¿se construye o no? Hay decisiones aplazadas sin marcar: "TelemetryDeck o PostHog… A definir por el Arquitecto" (§4), y sin analítica no se pueden medir las métricas de §6. "Xcode Cloud o GitHub Actions" (§4). "si la fuente lo permite" (FR8). No hay sección de Preguntas abiertas ni callouts `[NOTE FOR PM]`.

Tampoco se trata el modelo de negocio. Los afiliados aparecen de pasada (NFR7, Historia 5.2) y la "suscripción premium" se manda a Fase 2 (§6). Un fundador solo no puede saber, con este documento, si el MVP es un experimento de producto o el inicio de un negocio.

### Findings
- **critical** El diferenciador depende de una integración no validada (§1 "Diferenciador", §4 "Pendiente de confirmar", FR17, NFR7, Historia 5.1). Toda la tesis ("dónde lo compro más barato en mi país") depende de que la API de Mercado Libre permita buscar por ISBN o título en MCO y mostrar precio nuevo y usado sin violar sus términos, y de que existan afiliados en Buscalibre y ML Colombia. Hoy es un "pendiente" sin dueño. Si falla, E5 se reduce a enlaces de búsqueda y el producto pierde su razón de existir frente a Goodreads/StoryGraph. *Fix:* convertirlo en una pregunta abierta bloqueante con dueño y fecha, hacer un spike técnico antes de la arquitectura (búsqueda por ISBN en ML Colombia, tasa de aciertos con una muestra de 50 libros latinoamericanos) y escribir el plan B explícito (por ejemplo, solo enlaces profundos) junto con su efecto en la métrica "Diferenciador".
- **high** Decisiones aplazadas sin marcar que bloquean a quien sigue (§4 Analítica y CI/CD, FR1 "opcionalmente, con correo", FR8 "si la fuente lo permite"). Arquitectura y épicas tendrán que decidir esto sin criterio de producto. La analítica en particular condiciona si las métricas de §6 se pueden medir. *Fix:* decidir o marcar con `[NOTE FOR PM]` y criterio de decisión. Para FR8, decir qué fuente da la señal de "libro nuevo" o sacarlo del MVP.
- **medium** Faltan los trade-offs de la arquitectura base (§4 "Decisión central"). No se reconoce el costo de Supabase más la sincronización propia frente a CloudKit en una app solo iOS: complejidad de sincronización offline, RLS, mantenimiento por una sola persona. *Fix:* añadir dos o tres líneas con lo que se cede y por qué compensa. En v6, mover esto al addendum (ver Shape fit).
- **medium** No hay modelo de negocio ni de monetización para el MVP (§1 Metas, §6 Fuera del MVP). *Fix:* decir explícitamente si el MVP no busca ingresos (`[NON-GOAL for MVP]`) o si los afiliados son una hipótesis de ingreso que se debe medir.

## Substance over theater — adequate
La Visión es específica para la categoría: Colombia/Latinoamérica, comprar "al mejor precio". El Contexto nombra competidores reales y un vacío concreto ("editoriales independientes de la región"). Varios NFRs tienen umbrales propios del producto: NFR1 (iOS 17+), NFR3 (<2 s), NFR7 (sin scraping), NFR8 (AA). No hay teatro de personas. El problema es el contrario: no hay ninguna persona, y todas las historias usan un "lector" genérico (ver Shape fit).

Hay algo de teatro en los NFRs y en la "comunidad". NFR9 "cercano a cero" y NFR3 "con conexión normal" son adjetivos, no límites. "Catálogo enriquecido por la comunidad" (§1) se vende como diferenciador, pero en el MVP solo existe FR5 (crear a mano) y no hay moderación, deduplicación ni corrección comunitaria. Hoy es un catálogo de entradas manuales visibles para todos, no una comunidad. La tabla de Riesgos (§6) es útil pero superficial. "Baja retención frente a apps establecidas" se mitiga con "Importar Goodreads, cotización local y widget", que son las mismas funcionalidades del MVP y no una mitigación.

### Findings
- **medium** NFRs con adjetivos en vez de límites (NFR3 "conexión normal", NFR9 "cercano a cero", NFR2 "sincronizan al reconectar"). *Fix:* NFR3 → "p95 < 2 s en 4G/LTE, medido desde la petición hasta el primer resultado". NFR9 → tope en USD/mes (por ejemplo, ≤ US$25 hasta 1.000 MAU). NFR2 → tiempo máximo de sincronización y política de conflictos.
- **medium** El "catálogo comunitario" se presenta como diferenciador sin mecánica (§1, FR5, Historia 2.3). *Fix:* bajarlo a "creación manual compartida" en el MVP o definir reglas mínimas: deduplicación por ISBN, quién puede editar y cómo se corrigen errores.
- **low** Riesgo de retención con una mitigación circular (§6 Riesgos). *Fix:* sustituirla por una acción verificable (por ejemplo, un experimento de onboarding o un recordatorio de racha) o reconocer que es un riesgo aceptado.

## Strategic coherence — thin
La tesis existe: los lectores latinoamericanos deciden por precio y por libro usado, y nadie les resuelve "dónde lo compro más barato" (§1 Contexto). Pero la priorización no la sigue. "Dónde comprarlo" es la **E5** de 6 épicas secuenciales (§5), detrás de autores (E3) y de un registro de lectura completo (E4: temporizador, Live Activity, OCR de citas, estadísticas por semana/mes/año). El MVP compite sobre todo en el terreno de los incumbentes (registro de lectura) y entrega el diferenciador al final. Si el calendario se aprieta, lo primero que se cae es justo lo que hace distinta la app.

Las métricas tampoco validan la tesis. La meta de retención se apoya en "sesiones de lectura registradas" (§1 Metas) y en "Hábito: 3 sesiones por semana" (§6), que mide a un clon de StoryGraph. La métrica "Diferenciador: 25% abren 'Dónde comprarlo' al menos una vez al mes" mide curiosidad, no valor: no mide clic a la tienda, ni conversión de afiliado, ni si el usuario encontró precio. No hay contra-métricas (por ejemplo, % de fichas sin resultados de precio, o libros manuales duplicados). El tipo de MVP (¿resolver el problema de compra o dar una experiencia de lector?) no se declara.

### Findings
- **high** La priorización contradice la tesis (§5 orden de épicas, §1 Diferenciador). *Fix:* declarar el tipo de MVP. Si la tesis es la cotización local, adelantar E5 (o un corte mínimo: precio de ML en la ficha) antes de E3/E4 y marcar como recortables Live Activity, OCR de citas y estadísticas avanzadas. Si la tesis es el hábito de lectura, reescribir Visión y Diferenciador.
- **high** La métrica del diferenciador mide actividad y no valida la tesis (§6 "Diferenciador: 25% de usuarios abren…"). *Fix:* medir clic de salida a la tienda por usuario activo mensual y % de fichas con precio disponible. Añadir contra-métricas: % de consultas sin resultado y tasa de errores de precio desactualizado.
- **medium** Sin contra-métricas ni línea base (§6 "Los porcentajes son metas iniciales…"). *Fix:* añadir al menos una contra-métrica por métrica de éxito y definir "usuario activo" y "sesión".

## Done-ness clarity — broken
Este es el punto más débil para la creación de historias. Los FRs (§2) son una línea de capacidad cada uno, sin consecuencias verificables. Las historias de §5 traen criterios de aceptación parciales, pero no cubren todos los FRs y varias no tienen ninguno.

Huecos concretos:
- **FR8** (aviso de autor nuevo): no tiene historia ni define el canal (push, in-app) y está condicionado a "si la fuente lo permite".
- **FR14** (calificar y reseñar, "privado por defecto"): no tiene historia. La Historia 4.2 solo "sugiere… calificar". No se dice si la reseña puede ser pública ni dónde se vería.
- **FR15** ("CSV genérico"): la Historia 6.1 solo cubre Goodreads, y no hay formato ni mapeo para el genérico.
- **FR19** (moneda): la Historia 1.3 solo dice "País define moneda y librerías"; no cubre cambiar de país después ni la conversión.
- **Historias 6.2 (Exportar) y 6.3 (Widget)**: no tienen criterios de aceptación.

Hay frases sin límite: "Sin resultados: mensaje claro, sin error" (5.1), "La sesión sobrevive si la app se cierra" (4.1: ¿y si se reinicia el teléfono? ¿y las sesiones olvidadas de 10 horas?), "Funciona sin conexión" (2.4), "Lista de obras sin duplicados de ediciones" (3.1: ¿con qué regla de agrupación?).

### Findings
- **critical** FRs sin criterio de "terminado" y FRs sin historia (FR8, FR14, FR15 genérico, FR19; Historias 6.2 y 6.3 sin AC). bmad-create-epics-and-stories y Dev tendrán que inventar el comportamiento, y en una app que va a revisión de Apple eso genera retrabajo. *Fix:* añadir a cada FR al menos una consecuencia verificable (por ejemplo, FR16: "el CSV exportado contiene título, autor, ISBN, estado, calificación, fechas y se puede reimportar con FR15 sin pérdida"). Crear historias o eliminar explícitamente FR8, FR14 y el CSV genérico.
- **high** Sincronización offline sin reglas (NFR2, Historia 2.4 "Funciona sin conexión", Historia 4.1). No se dice qué gana si el mismo libro cambia de estado en dos dispositivos, ni qué pasa con sesiones de lectura creadas offline o con libros manuales creados offline que luego coinciden por ISBN. Es la decisión de arquitectura más costosa de revertir. *Fix:* definir la política (por ejemplo, last-write-wins por campo, las sesiones solo se añaden) y qué entidades funcionan offline (¿la búsqueda no?).
- **medium** Sesión de lectura sin límites (FR9, FR10, Historia 4.1). Live Activity tiene una duración máxima impuesta por el sistema, y no se dice qué pasa con una sesión olvidada ni si se pueden editar o borrar sesiones. *Fix:* añadir criterios: duración máxima, autocierre, edición manual de sesión y comportamiento al reiniciar.
- **medium** Agrupación de ediciones y deduplicación sin regla (Historias 2.2 "sin duplicados por ISBN", 3.1 "sin duplicados de ediciones"). Un mismo libro tiene varios ISBN, y Google Books y Open Library usan IDs distintos. *Fix:* definir la clave de obra frente a la de edición y la fuente que manda cuando no coinciden.
- **low** Criterios con adjetivos ("mensaje claro", Historia 5.1). *Fix:* especificar el texto o el estado vacío esperado y el enlace de respaldo a búsqueda.

## Scope honesty — thin
"Fuera del MVP" (§6) hace trabajo real: Fase 2, Fase 3, red social, IA y Android quedan explícitos. Pero no hay ningún `[ASSUMPTION]`, `[NOTE FOR PM]` ni lista de Preguntas abiertas, aunque el PRD descansa en muchos supuestos no confirmados:
- Que la API de ML sirve para esto (solo reconocido de pasada).
- Que Google Books y Open Library cubren bien las ediciones latinoamericanas (el propio Riesgo 1 dice que no).
- Que el CSV de Goodreads sigue disponible y estable.
- Que Live Activity y el widget aportan a la retención.
- Que 1.000 usuarios activos caben en el plan gratuito.

Una densidad de pendientes cercana a cero en un PRD que da luz verde a construir y lanzar en público no indica certeza: indica supuestos sin marcar.

Hay omisiones que el lector tendría que inferir. El catálogo comunitario (FR5) y las portadas subidas por usuarios son contenido generado por usuarios, visible para otros, y no hay moderación, denuncia ni filtro. Es un motivo habitual de rechazo en la revisión de Apple (guía 1.2) y no aparece en NFR5 ni en la Historia 6.4. El cumplimiento legal se limita a Apple: no se menciona la Ley 1581 de 2012 (habeas data) para un lanzamiento en Colombia. FR2 dice que borra "todos sus datos", pero FR5 deja libros "en el catálogo comunitario": no se define qué pasa con lo que el usuario aportó.

### Findings
- **high** Contenido generado por usuarios sin moderación ni cumplimiento (FR5, Historia 2.3, NFR5, Historia 6.4). Riesgo directo de rechazo en el App Store y de catálogo contaminado. *Fix:* añadir un FR de denuncia/ocultación de entradas comunitarias y de revisión de portadas, o hacer que las entradas manuales sean privadas en el MVP (`[NON-GOAL for MVP]`: catálogo público).
- **high** Supuestos críticos sin marcar ni indexar (§1 Contexto, §4, §6 Riesgos). *Fix:* etiquetar con `[ASSUMPTION: …]` los supuestos de API, cobertura de catálogo, formato de Goodreads y costo de Supabase. Añadir un índice de supuestos y una sección de Preguntas abiertas con dueño.
- **medium** Contradicción entre borrar la cuenta y el catálogo comunitario (FR2 "todos sus datos", Historia 1.4, FR5). *Fix:* decidir si las entradas comunitarias se anonimizan o se borran, y escribirlo como criterio de aceptación de la 1.4.
- **medium** Sin cumplimiento de la normativa colombiana de datos (NFR5, NFR6). *Fix:* añadir un NFR de Ley 1581/2012: autorización de tratamiento, política en español, canal de consultas y reclamos. Esto incluye los datos de terceros de "Prestado (a quién)" (FR6).

## Downstream usability — thin
Los IDs son contiguos y únicos (FR1–FR20, NFR1–NFR9, E1–E6, historias X.Y) y algunas historias citan NFRs (2.2 → NFR3). Pero no hay glosario y los sustantivos del dominio cambian:
- "Quiero" / "lista de deseos" / "deseos" (§1, FR7, E3, Historia 3.2).
- "cotización" / "Dónde comprarlo" / "precios" (§1 Metas, §5 E5, FR17).
- "estantes" / "estados" (Historia 2.4, Pantalla 2).
- "Leyendo" como estado (FR6) y como pestaña (§3).
- "Prestado" como "marca" sin definir si es otro estado.

No hay User Journeys, así que bmad-ux no tiene flujos con protagonista de los que extraer información, solo una lista de 9 pantallas. No hay trazabilidad FR → historia (ver Done-ness).

El mayor problema para la cadena es el handoff (§7). Está escrito para BMAD v4: "PO valida el PRD con el checklist de PO", "UX Expert genera la especificación de front-end", "PO fragmenta PRD y arquitectura en archivos por épica dentro de `docs/`", "Scrum Master redacta historias". Los prompts apuntan a `docs/prd.md` y `docs/front-end-spec.md`. Las herramientas instaladas son v6: bmad-ux produce DESIGN.md/EXPERIENCE.md, bmad-architecture produce un documento corto de decisiones, y bmad-create-epics-and-stories y bmad-sprint-planning generan épicas y estado. El PRD vive en `_bmad-output/planning-artifacts/prds/prd-library-2026-10-22/prd.md`, no en `docs/`. Además, §5 incluye épicas e historias dentro del PRD, cuando en v6 eso lo genera bmad-create-epics-and-stories. Esto crea dos fuentes de verdad que se van a separar.

### Findings
- **high** El handoff y las rutas son de BMAD v4 y no coinciden con las herramientas v6 instaladas (§7 completo, §1 "Metodología", Historia 1.1, tabla §4 "`docs/` (PRD, arquitectura, historias)"). Un agente que siga §7 al pie de la letra buscará `docs/prd.md` y roles (PO, SM, UX Expert) que no existen. *Fix:* reescribir §7 como la secuencia v6: bmad-ux → bmad-architecture → bmad-create-epics-and-stories → bmad-sprint-planning → bmad-build, con las rutas reales de `_bmad-output/planning-artifacts/`. Eliminar los prompts embebidos y la "fragmentación" del PO.
- **high** No hay User Journeys en un producto de consumo que alimenta UX (§3 solo enumera pantallas). *Fix:* añadir 4–5 UJs con protagonista nombrado y contexto, por ejemplo: "Laura, 28, Bogotá, migra desde Goodreads"; "Andrés escanea en una feria del libro y compara precio usado"; "sesión de lectura nocturna con Live Activity"; "libro de editorial independiente que no existe".
- **medium** Épicas e historias dentro del PRD duplican el trabajo de bmad-create-epics-and-stories (§5). *Fix:* reducir §5 a una lista de capacidades priorizadas o moverla a un insumo para esa skill. Que las historias se generen desde los FRs y no al revés.
- **medium** No hay glosario y hay deriva de términos (ver arriba). *Fix:* añadir un glosario con Biblioteca, Estado, Estante, Prestado, Lista de deseos (= estado "Quiero"), Catálogo comunitario, Ficha, Sesión de lectura, Cotización/"Dónde comprarlo", Racha, Usuario activo. Usar los términos de forma uniforme.

## Shape fit — thin
El producto es una app de consumo con UX importante y el PRD está en la cima de la cadena. Debería tener UJs como columna vertebral, y no tiene ninguno: está poco formalizado justo donde importa. A la vez está sobreformalizado en lo que v6 saca del cuerpo del PRD. §4 "Supuestos técnicos" fija el stack (SwiftUI, MVVM Feature/Domain/Data, SwiftData, Supabase, VisionKit `DataScannerViewController`, ActivityKit, XCTest) y un modelo de datos de 12 tablas. §3 fija "SwiftUI" y "SF Pro". La convención v6 pone las elecciones de tecnología e implementación en un addendum, para que el PRD siga hablando de qué y por qué, y bmad-architecture decida el cómo con criterio. Hoy el PRD le dice al arquitecto que "Define el esquema" sobre un esquema ya escrito.

### Findings
- **medium** Decisiones técnicas y de implementación dentro del cuerpo del PRD (§4 completo, §3 "Plataforma y estilo", Historia 1.1, Historia 1.2 "crea un registro en `profiles`", Historia 5.2 "tabla `stores`"). *Fix:* mover §4 y el modelo de datos a `addendum.md` como restricciones o preferencias para bmad-architecture. Dejar en el PRD solo las restricciones de producto (iOS 17+, offline, sin scraping) y reescribir los criterios de aceptación sin nombres de tablas.
- **low** Historias orientadas al desarrollador dentro del PRD ("Como desarrollador, quiero el monorepo…", Historia 1.1). *Fix:* sacarlas a la fase de épicas/arquitectura.

## Mechanical notes
- **IDs:** FR1–FR20 y NFR1–NFR9 son contiguos y sin duplicados. Faltan referencias cruzadas FR → historia, y las referencias que existen (FR5 en Riesgos, NFR2/NFR6 en §4, NFR3 en 2.2, NFR8 en §3) sí resuelven.
- **Índice de supuestos:** no existe y no hay etiquetas `[ASSUMPTION]` inline, así que no hay nada que comprobar. Ver Scope honesty.
- **UJs:** no hay. Las historias usan "lector" genérico, "lector nuevo", "lector que viene de Goodreads" y "dueño del producto", sin protagonista con contexto.
- **Deriva de glosario:** Quiero / lista de deseos / deseos; cotización / Dónde comprarlo / precios; estado / estante; "Leyendo" como estado y como pestaña; "Fase 2" (§1) frente a la lista de Fase 2 (§6), que menciona "cotización real" en un sitio y "precios automáticos de más librerías" en otro.
- **Metadatos:** el front-matter dice `updated: 2026-10-22`, pero el Registro de cambios solo tiene la 0.1 del 2026-10-21 con autor "PM" (en la cabecera aparece "@Yeison"). `source:` apunta a un artifact "rev 8, versión 0.1": no queda claro cuál es la fuente canónica.
- **Inconsistencias menores:** FR5 lista "foto de portada" pero no "páginas", mientras que la Historia 2.3 incluye "páginas". El onboarding (§3 Pantalla 1) incluye "meta anual" y la Historia 1.3 la hace opcional, lo cual es coherente, pero la meta diaria (FR12) no aparece en el onboarding. "Accesibilidad WCAG AA (ver NFR8)" usa "ver" como referencia y está bien, pero §7 usa "las 9 pantallas núcleo" como dato que depende de §3.
- **Secciones requeridas para lanzamiento público de consumo:** faltan User Journeys, Glosario, Preguntas abiertas e índice de supuestos. Están presentes Visión, Metas, FR/NFR, Fuera de alcance, Riesgos y Métricas.
