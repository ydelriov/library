# Informe de validación — PRD – App de biblioteca y lectura (iOS)

- **PRD:** `_bmad-output/planning-artifacts/prds/prd-library-2026-10-22/prd.md`
- **Rúbrica:** `.claude/skills/bmad-prd/assets/prd-validation-checklist.md`
- **Ejecutado:** 2026-10-22
- **Calificación:** Deficiente

## Veredicto general
El PRD tiene una tesis reconocible (biblioteca + cotización local en Colombia, con catálogo comunitario), un alcance MVP explícito y NFRs mayormente concretos. Pero para un lanzamiento público y un documento que alimenta UX, arquitectura e historias, se queda corto. El diferenciador depende de una API y de unos programas de afiliados que no se han validado ("Pendiente de confirmar", §4). Muchos FRs no dicen qué significa "terminado", y algunos no tienen historia. Tampoco hay User Journeys, glosario, supuestos marcados ni preguntas abiertas. Además, el handoff está escrito para BMAD v4 (PO, SM, fragmentación en `docs/`) y no coincide con las herramientas v6 instaladas.

La revisión adversarial endurece el diagnóstico y añade cinco puntos que la rúbrica no vio o vio de pasada: (1) **no hay modelo de monetización** (la rúbrica lo marcaba como medio; el adversarial lo sube a alto porque decide si el proyecto sobrevive al primer año); (2) **falta el cumplimiento de la Ley 1581 de 2012** y el Decreto 1377 de 2013 (coincide con un hallazgo medio de la rúbrica, pero el adversarial lo amplía a los datos de terceros en "Prestado" y a la transferencia internacional); (3) **la API de búsqueda de Mercado Libre podría estar cerrada para apps de terceros**, según la señal de un proyecto comunitario que no se ha podido verificar con fuente oficial, pero que basta para tratar el riesgo como existencial y no "Medio"; (4) **el alcance es de un equipo, no de un fundador solo** (20 FR, 6 épicas, Live Activity, widget, OCR, sync offline, catálogo comunitario); y (5) **cerrar sesión "limpia la caché local" y borra los cambios offline no sincronizados**. Ambos revisores coinciden en el núcleo: un diferenciador no validado que llega al final (E5), una métrica del diferenciador que mide visibilidad y no valor, un catálogo comunitario sin moderación (riesgo de rechazo por la guía 1.2 de Apple), una sincronización offline sin reglas, FR8 sin fuente ni historia y las historias 6.2/6.3 sin criterios. El adversarial añade además la revocación del token de Sign in with Apple, los límites de Live Activity, la pestaña "Descubrir" vacía y la fragilidad de la importación de Goodreads.

## Veredictos por dimensión
- Preparación para decidir — débil
- Sustancia sobre teatro — adecuado
- Coherencia estratégica — débil
- Claridad de "terminado" — roto
- Honestidad de alcance — débil
- Usabilidad aguas abajo — débil
- Ajuste de forma — débil

## Hallazgos por severidad

### Crítico (5)

**[Preparación para decidir]** — El diferenciador depende de una integración no validada (§1 "Diferenciador", §4 "Pendiente de confirmar", FR17, NFR7, Historia 5.1)
Toda la tesis ("dónde lo compro más barato en mi país") depende de que la API de Mercado Libre permita buscar por ISBN o título en MCO y mostrar precio nuevo y usado sin violar sus términos, y de que existan afiliados en Buscalibre y ML Colombia. Hoy es un "pendiente" sin dueño. Si falla, E5 se reduce a enlaces de búsqueda y el producto pierde su razón de existir frente a Goodreads/StoryGraph. También lo señala la revisión adversarial (dos hallazgos críticos).
Corrección: Convertirlo en una pregunta abierta bloqueante con dueño y fecha, hacer un spike técnico antes de la arquitectura (búsqueda por ISBN en ML Colombia, tasa de aciertos con una muestra de 50 libros latinoamericanos) y escribir el plan B explícito (por ejemplo, solo enlaces profundos) junto con su efecto en la métrica "Diferenciador".

**[Claridad de "terminado"]** — FRs sin criterio de "terminado" y FRs sin historia (FR8, FR14, FR15 genérico, FR19; Historias 6.2 y 6.3 sin AC)
bmad-create-epics-and-stories y Dev tendrán que inventar el comportamiento, y en una app que va a revisión de Apple eso genera retrabajo. El adversarial coincide (FR8 sin fuente de datos; 6.2/6.3 sin criterios).
Corrección: Añadir a cada FR al menos una consecuencia verificable (por ejemplo, FR16: "el CSV exportado contiene título, autor, ISBN, estado, calificación, fechas y se puede reimportar con FR15 sin pérdida"). Crear historias o eliminar explícitamente FR8, FR14 y el CSV genérico.

**[Revisor: Adversarial general]** — El diferenciador no existe en el MVP (§1 Contexto, FR17, FR18, §5 E5)
La visión promete "saben dónde comprar cada libro al mejor precio" y el diferenciador es "cotización local (nuevo y usado)". Pero el MVP solo trae "el precio de Mercado Libre (nuevo y usado) en su país, cuando hay resultados" (FR17) y para el resto "abre la búsqueda del libro en otras librerías" (FR18). Con un único precio no hay comparación, y por tanto no hay "más barato". La propia meta dice "cotización básica" y deja la "cotización real" para la Fase 2. Se lanza públicamente con la promesa de marca sin cumplirla, y los primeros usuarios, que son los que más pesan en las reseñas del App Store, juzgan por eso. [Coincide con el crítico de la rúbrica en Preparación para decidir.]
Corrección: Decidir entre (a) sacar el precio de la promesa del MVP y posicionarlo como "biblioteca en español + lista de deseos" con precio como experimento, o (b) validar antes de construir: probar con 50–100 ISBN reales de lectores colombianos qué porcentaje devuelve un precio útil en ML y si al menos una segunda fuente (Buscalibre por afiliados/feed) da precio. Sin un ≥60 % de cobertura útil en dos fuentes, el diferenciador no existe.

**[Revisor: Adversarial general]** — La API de búsqueda de Mercado Libre puede no estar disponible para este uso (§4 Precios, NFR7, Riesgos)
El PRD supone una "API de Mercado Libre vía edge function" y califica el riesgo como "Medio", con "Pendiente de confirmar: términos vigentes". Un proyecto comunitario (README de `lumile/mercadolibre-mcp`, https://cdn.jsdelivr.net/gh/lumile/mercadolibre-mcp@main/README.md) afirma que "due to changes in MercadoLibre's API policies, it is no longer possible to access their search API" y retiró su herramienta de búsqueda. La documentación oficial de ML (https://developers.mercadolibre.com.ar/error-403, https://developers.mercadolibre.com.ar/permisos-funcionales) describe 403 por permisos funcionales y tokens que no pertenecen al dueño de los datos. No pude confirmar con fuente oficial que `/sites/MCO/search` esté cerrado para apps de terceros, pero la señal basta para que este riesgo sea existencial y no "Medio": si la búsqueda no está accesible, FR17 queda muerto y NFR7 prohíbe el plan B (scraping). Además, buscar por ISBN en ML es poco fiable porque muchos vendedores no publican el ISBN en el título ni en los atributos, así que "precio mínimo" puede salir de otra edición, de un lote, de un libro usado en mal estado o de una falsificación. [Hallazgo nuevo del adversarial; no verificado con fuente oficial.]
Corrección: Convertir la verificación de la API en un spike de la semana 1, antes de E1: app registrada en DevCenter, token de app, consulta real por ISBN y título sobre una muestra de 100 libros, revisión de los términos sobre mostrar precios en apps de terceros y del programa de afiliados de ML Colombia. Si falla, rediseñar E5 antes de escribir código.

**[Revisor: Adversarial general]** — La tesis no se puede refutar con las métricas definidas (§6 Métricas)
La única métrica del diferenciador es "25% de usuarios abren 'Dónde comprarlo' al menos una vez al mes". Pero el bloque vive dentro de la ficha del libro (pantalla 3: "bloque 'Dónde comprarlo'"), así que abrir una ficha cuenta como "abrir". Mide visibilidad, no valor. No hay métrica de clic saliente, de cobertura de precio (ficha con precio / ficha abierta), de compra atribuida ni de usuarios que llegan o se quedan por el precio. Activación, retención y hábito miden una app de tracking y no la diferencia frente a Goodreads. [Coincide con el alto de la rúbrica en Coherencia estratégica.]
Corrección: Definir eventos concretos (`price_shown`, `price_empty`, `store_link_tapped`, `affiliate_conversion`), una métrica de cobertura (≥X % de libros "Quiero" con precio) y una pregunta en el onboarding o en una encuesta ("¿por qué instalaste?"). Fijar de antemano un umbral de abandono de la tesis, por ejemplo "si <10 % toca un enlace saliente en 30 días, se pivota".

### Alto (15)

**[Preparación para decidir]** — Decisiones aplazadas sin marcar que bloquean a quien sigue (§4 Analítica y CI/CD, FR1 "opcionalmente, con correo", FR8 "si la fuente lo permite")
Arquitectura y épicas tendrán que decidir esto sin criterio de producto. La analítica en particular condiciona si las métricas de §6 se pueden medir. El adversarial coincide (analítica "a definir", FR8 sin fuente).
Corrección: Decidir o marcar con `[NOTE FOR PM]` y criterio de decisión. Para FR8, decir qué fuente da la señal de "libro nuevo" o sacarlo del MVP.

**[Coherencia estratégica]** — La priorización contradice la tesis (§5 orden de épicas, §1 Diferenciador)
El adversarial coincide y va más lejos: el alcance completo es de un equipo, no de un fundador solo.
Corrección: Declarar el tipo de MVP. Si la tesis es la cotización local, adelantar E5 (o un corte mínimo: precio de ML en la ficha) antes de E3/E4 y marcar como recortables Live Activity, OCR de citas y estadísticas avanzadas. Si la tesis es el hábito de lectura, reescribir Visión y Diferenciador.

**[Coherencia estratégica]** — La métrica del diferenciador mide actividad y no valida la tesis (§6 "Diferenciador: 25% de usuarios abren…")
El adversarial lo marca como crítico: la tesis no se puede refutar con las métricas definidas.
Corrección: Medir clic de salida a la tienda por usuario activo mensual y % de fichas con precio disponible. Añadir contra-métricas: % de consultas sin resultado y tasa de errores de precio desactualizado.

**[Claridad de "terminado"]** — Sincronización offline sin reglas (NFR2, Historia 2.4 "Funciona sin conexión", Historia 4.1)
No se dice qué gana si el mismo libro cambia de estado en dos dispositivos, ni qué pasa con sesiones de lectura creadas offline o con libros manuales creados offline que luego coinciden por ISBN. Es la decisión de arquitectura más costosa de revertir. El adversarial coincide y añade que cerrar sesión borra los cambios no sincronizados.
Corrección: Definir la política (por ejemplo, last-write-wins por campo, las sesiones solo se añaden) y qué entidades funcionan offline (¿la búsqueda no?).

**[Honestidad de alcance]** — Contenido generado por usuarios sin moderación ni cumplimiento (FR5, Historia 2.3, NFR5, Historia 6.4)
Riesgo directo de rechazo en el App Store y de catálogo contaminado. El adversarial coincide (alto) y añade que crear un libro expone que el usuario lo tiene, en contra de NFR6.
Corrección: Añadir un FR de denuncia/ocultación de entradas comunitarias y de revisión de portadas, o hacer que las entradas manuales sean privadas en el MVP (`[NON-GOAL for MVP]`: catálogo público).

**[Honestidad de alcance]** — Supuestos críticos sin marcar ni indexar (§1 Contexto, §4, §6 Riesgos)
El adversarial ataca uno de ellos de frente: la cobertura de Google Books / Open Library para ediciones LatAm está sobrevalorada.
Corrección: Etiquetar con `[ASSUMPTION: …]` los supuestos de API, cobertura de catálogo, formato de Goodreads y costo de Supabase. Añadir un índice de supuestos y una sección de Preguntas abiertas con dueño.

**[Usabilidad aguas abajo]** — El handoff y las rutas son de BMAD v4 y no coinciden con las herramientas v6 instaladas (§7 completo, §1 "Metodología", Historia 1.1, tabla §4 "`docs/` (PRD, arquitectura, historias)")
Un agente que siga §7 al pie de la letra buscará `docs/prd.md` y roles (PO, SM, UX Expert) que no existen.
Corrección: Reescribir §7 como la secuencia v6: bmad-ux → bmad-architecture → bmad-create-epics-and-stories → bmad-sprint-planning → bmad-build, con las rutas reales de `_bmad-output/planning-artifacts/`. Eliminar los prompts embebidos y la "fragmentación" del PO.

**[Usabilidad aguas abajo]** — No hay User Journeys en un producto de consumo que alimenta UX (§3 solo enumera pantallas)
Corrección: Añadir 4–5 UJs con protagonista nombrado y contexto, por ejemplo: "Laura, 28, Bogotá, migra desde Goodreads"; "Andrés escanea en una feria del libro y compara precio usado"; "sesión de lectura nocturna con Live Activity"; "libro de editorial independiente que no existe".

**[Revisor: Adversarial general]** — No existe un modelo de negocio (§6 Fuera del MVP, NFR9)
"suscripción premium" aparece en la Fase 2 sin contenido. Los afiliados se mencionan como "cuando existan". NFR9 solo cubre "hasta 1.000 usuarios activos". No hay hipótesis de ingresos, ni precio, ni momento, ni qué se cobraría. Para una app pública de un fundador solo, eso decide si el proyecto sobrevive al primer año (cuota de Apple Developer, Supabase Pro cuando se supere el plan gratuito, costo de cuota de Google Books). [La rúbrica lo marca como medio en Preparación para decidir.]
Corrección: Añadir una sección "Monetización" con la hipótesis (afiliados ML/Buscalibre primero, premium de estadísticas después), qué se instrumenta en el MVP para validarla (clics de afiliado) y el punto de costo en el que se activa.

**[Revisor: Adversarial general]** — Falta cumplimiento legal colombiano (NFR5, §5 Historia 6.4)
Solo se citan "las guías del App Store". No aparece la Ley 1581 de 2012 ni el Decreto 1377 de 2013: autorización previa y expresa para tratar datos, política de tratamiento con un responsable identificado, canal para consultas y reclamos (habeas data) con plazos legales, y la posible inscripción en el RNBD ante la SIC según el caso. Hay datos de terceros: "Prestado (a quién y desde cuándo)" guarda nombres de personas que no dieron consentimiento. Hay transferencia internacional (Supabase, TelemetryDeck/PostHog fuera de Colombia). [La rúbrica lo marca como medio en Honestidad de alcance.]
Corrección: Añadir un NFR de cumplimiento con la Ley 1581, que la Historia 1.3 recoja la autorización en el onboarding, una política de tratamiento y un canal de reclamos, y aclarar en la política la transferencia internacional. Para "Prestado", usar texto libre local o un alias y no sincronizarlo, o advertirlo.

**[Revisor: Adversarial general]** — Catálogo comunitario sin moderación ni modelo de privacidad (FR5, Historia 2.3, NFR6)
"queda en el catálogo comunitario" sin opción de no hacerlo, sin moderación y sin edición ni reporte. Las portadas son fotos que sube el usuario a Storage y se muestran a otros. Eso abre la puerta a imágenes ofensivas o con material protegido y a spam: libros falsos con URLs, títulos con insultos, libros "autopublicados" como publicidad. Contradice "ningún dato de lectura es público por defecto" (NFR6): crear un libro expone que ese usuario lo tiene, y el PRD no dice si queda anónimo. Apple (guía 1.2) exige filtrar, reportar y bloquear en apps con contenido generado por usuarios, lo que también es riesgo de rechazo. [Coincide con el alto de la rúbrica en Honestidad de alcance.]
Corrección: En el MVP, los libros manuales son privados para su creador. Se promueven al catálogo compartido solo tras N usuarios distintos con el mismo ISBN, o con revisión. Las portadas de usuarios nunca se muestran a terceros sin moderación. Añadir "Reportar" y anonimizar al creador.

**[Revisor: Adversarial general]** — Cobertura de Google Books / Open Library para ediciones LatAm sobrevalorada, y su mitigación traslada el costo al usuario (FR3, FR4, Riesgos)
El propio PRD reconoce "Catálogo incompleto para ediciones latinoamericanas – Alto", y la mitigación es que el usuario lo cree a mano. Eso choca de frente con la meta "agregar un libro y empezar a leer debe tomar menos de 10 segundos" y con "60% de usuarios nuevos agregan 5 o más libros en la primera sesión". Si un tercio de los escaneos de editoriales colombianas (Planeta Colombia, Penguin Random House Grupo Editorial Colombia, independientes) no da resultado o da una portada o edición de España, la activación se cae. No hay ningún dato de cobertura, solo una suposición. [La rúbrica lo cita como supuesto sin marcar.]
Corrección: Antes de E2, medir la cobertura con 200 ISBN reales de estantes colombianos (incluir independientes) en ambas fuentes. Si es baja, evaluar fuentes adicionales (ISBNdb de pago; la Agencia ISBN de Colombia, Cámara Colombiana del Libro, si ofrece consulta) y optimizar el flujo manual (OCR de portada y contraportada para prellenar).

**[Revisor: Adversarial general]** — Alcance excesivo para un fundador con agentes; muchos FR no prueban la tesis (§2, §5)
FR7–FR8 (autores y avisos), FR10 (Live Activity), FR13 con OCR, FR11 con 5 estadísticas por semana, mes y año, FR15 con CSV genérico, FR16, FR20 (widget), iPad, la sincronización offline bidireccional y el catálogo comunitario. Ninguno valida "dónde lo compro más barato". Son paridad con StoryGraph/Bookly, que llevan años puliéndola, así que el MVP compite justo donde es más débil. Las épicas son "secuenciales" y E5, el diferenciador, va en penúltimo lugar: si el proyecto se retrasa, lo que se recorta o llega flojo es la tesis. [Coincide con el alto de la rúbrica sobre priorización en Coherencia estratégica.]
Corrección: Reordenar: E1 → E2 (escáner y búsqueda) → E5 (precio y enlaces) → lista de deseos → beta. Mover a "post-lanzamiento" FR8, FR10, FR13-OCR, FR15-CSV genérico, FR16 (o dejar un export mínimo), FR20, el soporte de iPad y la mitad de FR11. Medir la tesis con 100 usuarios de TestFlight antes de construir el tracking completo.

**[Revisor: Adversarial general]** — FR8 no tiene fuente de datos (FR8, E3)
"recibe aviso cuando un autor seguido publica un libro nuevo (si la fuente lo permite)". Ni Google Books ni Open Library ofrecen feeds ni webhooks de novedades por autor. Habría que hacer polling periódico por autor, con fechas de publicación poco fiables, duplicados por edición y traducciones, y autores homónimos (el modelo `authors` no define cómo desambiguar). Hacen falta además push notifications (APNs), un job programado y un costo de cuota, y nada de eso aparece en §4 ni en las historias: E3 no tiene ninguna historia para FR8. [Coincide con la rúbrica: FR8 sin historia y decisión aplazada.]
Corrección: Eliminar FR8 del MVP o reescribirlo como "se marca 'Nuevo' en la página del autor al abrirla", sin push. Si se mantiene, especificar la fuente, la frecuencia, la desambiguación de autores y la infraestructura de push.

**[Revisor: Adversarial general]** — Offline-first + sync multi-tabla subestimado (NFR2, §4 Persistencia local)
"La biblioteca y el temporizador funcionan sin conexión y sincronizan al reconectar" se despacha en una línea: "SwiftData como caché offline". Una sincronización bidireccional SwiftData↔Postgres con RLS, resolución de conflictos (dos dispositivos, iPhone+iPad según NFR1), borrados, IDs generados en el cliente y sesiones de lectura que se solapan es el componente más difícil del sistema, y no tiene historia ni criterio de aceptación. Hay una contradicción adicional: "caché" implica que el servidor es la fuente de verdad, pero el offline exige que el cliente escriba primero. Y la Historia 1.2 dice "Cerrar sesión limpia la caché local", lo que destruye cambios no sincronizados. [Coincide con el alto de la rúbrica en Claridad de "terminado"; lo del cierre de sesión es nuevo.]
Corrección: Añadir una historia explícita de sincronización con su estrategia (last-write-wins por campo, cola de outbox, IDs UUID en el cliente), criterios de aceptación para conflictos y un bloqueo o advertencia al cerrar sesión con cambios pendientes. O reducir el alcance: solo iPhone, un dispositivo por cuenta en el MVP.

### Medio (21)

**[Preparación para decidir]** — Faltan los trade-offs de la arquitectura base (§4 "Decisión central")
No se reconoce el costo de Supabase más la sincronización propia frente a CloudKit en una app solo iOS: complejidad de sincronización offline, RLS, mantenimiento por una sola persona.
Corrección: Añadir dos o tres líneas con lo que se cede y por qué compensa. En v6, mover esto al addendum (ver Ajuste de forma).

**[Preparación para decidir]** — No hay modelo de negocio ni de monetización para el MVP (§1 Metas, §6 Fuera del MVP)
El adversarial lo eleva a alto ("No existe un modelo de negocio").
Corrección: Decir explícitamente si el MVP no busca ingresos (`[NON-GOAL for MVP]`) o si los afiliados son una hipótesis de ingreso que se debe medir.

**[Sustancia sobre teatro]** — NFRs con adjetivos en vez de límites (NFR3 "conexión normal", NFR9 "cercano a cero", NFR2 "sincronizan al reconectar")
El adversarial añade que NFR9 no se sostiene con el diseño y que NFR3 es incompatible con la búsqueda combinada.
Corrección: NFR3 → "p95 < 2 s en 4G/LTE, medido desde la petición hasta el primer resultado". NFR9 → tope en USD/mes (por ejemplo, ≤ US$25 hasta 1.000 MAU). NFR2 → tiempo máximo de sincronización y política de conflictos.

**[Sustancia sobre teatro]** — El "catálogo comunitario" se presenta como diferenciador sin mecánica (§1, FR5, Historia 2.3)
Corrección: Bajarlo a "creación manual compartida" en el MVP o definir reglas mínimas: deduplicación por ISBN, quién puede editar y cómo se corrigen errores.

**[Coherencia estratégica]** — Sin contra-métricas ni línea base (§6 "Los porcentajes son metas iniciales…")
Corrección: Añadir al menos una contra-métrica por métrica de éxito y definir "usuario activo" y "sesión".

**[Claridad de "terminado"]** — Sesión de lectura sin límites (FR9, FR10, Historia 4.1)
Live Activity tiene una duración máxima impuesta por el sistema, y no se dice qué pasa con una sesión olvidada ni si se pueden editar o borrar sesiones. El adversarial coincide.
Corrección: Añadir criterios: duración máxima, autocierre, edición manual de sesión y comportamiento al reiniciar.

**[Claridad de "terminado"]** — Agrupación de ediciones y deduplicación sin regla (Historias 2.2 "sin duplicados por ISBN", 3.1 "sin duplicados de ediciones")
Un mismo libro tiene varios ISBN, y Google Books y Open Library usan IDs distintos.
Corrección: Definir la clave de obra frente a la de edición y la fuente que manda cuando no coinciden.

**[Honestidad de alcance]** — Contradicción entre borrar la cuenta y el catálogo comunitario (FR2 "todos sus datos", Historia 1.4, FR5)
El adversarial coincide y añade la revocación del token de Sign in with Apple.
Corrección: Decidir si las entradas comunitarias se anonimizan o se borran, y escribirlo como criterio de aceptación de la 1.4.

**[Honestidad de alcance]** — Sin cumplimiento de la normativa colombiana de datos (NFR5, NFR6)
El adversarial lo eleva a alto e incluye el Decreto 1377 de 2013, la transferencia internacional y el posible registro en el RNBD.
Corrección: Añadir un NFR de Ley 1581/2012: autorización de tratamiento, política en español, canal de consultas y reclamos. Esto incluye los datos de terceros de "Prestado (a quién)" (FR6).

**[Usabilidad aguas abajo]** — Épicas e historias dentro del PRD duplican el trabajo de bmad-create-epics-and-stories (§5)
Corrección: Reducir §5 a una lista de capacidades priorizadas o moverla a un insumo para esa skill. Que las historias se generen desde los FRs y no al revés.

**[Usabilidad aguas abajo]** — No hay glosario y hay deriva de términos (todo el documento)
Corrección: Añadir un glosario con Biblioteca, Estado, Estante, Prestado, Lista de deseos (= estado "Quiero"), Catálogo comunitario, Ficha, Sesión de lectura, Cotización/"Dónde comprarlo", Racha, Usuario activo. Usar los términos de forma uniforme.

**[Ajuste de forma]** — Decisiones técnicas y de implementación dentro del cuerpo del PRD (§4 completo, §3 "Plataforma y estilo", Historias 1.1, 1.2, 5.2)
Historia 1.2 "crea un registro en `profiles`", Historia 5.2 "tabla `stores`".
Corrección: Mover §4 y el modelo de datos a `addendum.md` como restricciones o preferencias para bmad-architecture. Dejar en el PRD solo las restricciones de producto (iOS 17+, offline, sin scraping) y reescribir los criterios de aceptación sin nombres de tablas.

**[Revisor: Adversarial general]** — Borrado de cuenta con Sign in with Apple incompleto (FR1, FR2, Historia 1.4)
Apple exige que, al borrar la cuenta en apps con Sign in with Apple, se revoquen los tokens del usuario mediante la REST API de Apple (`/auth/revoke`). La Historia 1.4 solo dice "Elimina todos los datos... en backend y dispositivo". También faltan: el borrado de portadas en Storage, qué pasa con los libros que el usuario aportó al catálogo comunitario y la purga en la analítica. Por otro lado, "Apple (obligatorio)" en FR1 es ambiguo: ¿el correo solo sirve como alternativa? Si el plan Android sigue en pie (§4), una cuenta solo-Apple obliga a usar el flujo web de Apple en Android.
Corrección: Añadir a 1.4 la revocación del token de Apple, el borrado de Storage, la anonimización de los aportes comunitarios y la purga de analítica. Aclarar FR1 ("Apple y correo, ambos de primera clase") y crear una historia para el login por correo, que hoy no tiene ninguna.

**[Revisor: Adversarial general]** — Live Activity con límites de duración no contemplados (FR10, Historia 4.1)
ActivityKit termina las Live Activities tras unas 8 horas activas (y las retira de la pantalla bloqueada a las 12 horas como máximo), y las actualizaciones en segundo plano tienen restricciones. "La sesión sobrevive si la app se cierra" exige persistir el `startDate` y calcular el tiempo transcurrido, no contar ticks. Una sesión olvidada (el usuario se duerme) contamina las estadísticas de ritmo y racha.
Corrección: Usar `Text(timerInterval:)` con la fecha de inicio persistida, un cierre automático o una pregunta tras N horas, edición manual de sesiones y la exclusión de outliers en "ritmo". Añadir esos criterios a 4.1.

**[Revisor: Adversarial general]** — "Descubrir" es una pestaña sin requisitos (§3 Paradigmas, Pantallas núcleo)
La barra tiene "Biblioteca, Leyendo, Descubrir, Perfil", pero ninguna de las 9 pantallas núcleo es "Descubrir", ningún FR la define y no hay historia. A la vez, "recomendaciones con IA" y "red social" están fuera de alcance. El UX Expert y el Arquitecto recibirán una pestaña vacía que rellenarán inventando.
Corrección: Eliminarla (3 pestañas) o definirla explícitamente, por ejemplo como "Lista de deseos + autores seguidos + precios", que de paso daría al diferenciador una superficie propia.

**[Revisor: Adversarial general]** — Contradicciones entre metas, alcance y métricas (§1 Metas, §6)
(1) La meta dice "Retener... mediante sesiones de lectura registradas", pero la promesa diferencial es de compra y no de hábito: la retención mide el producto commodity. (2) "60 % agrega 5+ libros en la primera sesión" pero el onboarding empuja a "importar desde Goodreads": una importación de 300 libros cumple la meta de forma trivial e infla la métrica. (3) "Hábito: 3 sesiones/semana por usuario activo" no define "usuario activo", y el denominador condiciona el resultado (sobrevivientes). (4) No hay contramétricas: tasa de libros creados a mano (señal de mala cobertura), errores o vacíos de precio, crashes, desinstalación tras la primera sesión, reseñas de 1 estrella.
Corrección: Separar la activación por camino (importado vs. escaneado/buscado), definir "usuario activo" (p. ej. ≥1 acción con libro en 7 días), y añadir contramétricas y la tasa de "precio no encontrado".

**[Revisor: Adversarial general]** — Analítica "a definir" pero las métricas dependen de ella (§4 Analítica, §6)
"TelemetryDeck o PostHog, sin datos personales — A definir por el Arquitecto". Calcular la retención a 7 y 30 días y la activación de la primera sesión exige un identificador estable por usuario o dispositivo (que es dato personal según la Ley 1581, aunque sea seudónimo) y una definición de "sesión". Ninguna historia instrumenta eventos, así que en la práctica la analítica llegará tarde o nunca.
Corrección: Convertirla en una decisión de producto en el PRD, con un plan de eventos mínimo y una historia en E1 ("instrumentación base") y otra en E5 (eventos de precio). Declararla en las etiquetas de privacidad y en la política.

**[Revisor: Adversarial general]** — NFR9 "costo cercano a cero" no se sostiene con el diseño (NFR9, §4)
Edge functions para catálogo y precio con caché, Storage de portadas subidas por usuarios, polling de autores (FR8) y Postgres con sync. El plan gratuito de Supabase pausa proyectos inactivos y tiene límites de egress y Storage; un proyecto de producción con usuarios reales prácticamente obliga a Supabase Pro (de pago). La cuota gratuita de Google Books es limitada y se agota con búsqueda incremental. "1.000 usuarios activos" no define la ventana (¿MAU?).
Corrección: Reescribir NFR9 con un presupuesto mensual explícito (p. ej. ≤ USD 50/mes hasta 1.000 MAU), estimar llamadas por usuario, comprimir y redimensionar las portadas y evitar la búsqueda en cada pulsación de tecla (debounce).

**[Revisor: Adversarial general]** — NFR3 "<2 s" incompatible con la búsqueda combinada (NFR3, Historia 2.2)
"Resultados combinados de Google Books, Open Library y catálogo comunitario, sin duplicados por ISBN" en menos de 2 s, pasando por una edge function (con cold start), con Open Library a menudo lenta y la latencia desde Colombia. Además, deduplicar "por ISBN" no resuelve libros sin ISBN, ISBN-10 vs. ISBN-13, ni ediciones distintas con el mismo título (la Historia 3.1 exige "sin duplicados de ediciones", que es aún más difícil: hace falta un concepto de "obra" que el modelo de datos no tiene).
Corrección: Definir NFR3 como p95 con streaming de resultados (mostrar la primera fuente y luego completar), con un timeout por fuente. Añadir la entidad `works` o aceptar duplicados de edición en el MVP.

**[Revisor: Adversarial general]** — Precio "mínimo" engañoso y sin normalizar (Historia 5.1, FR19)
"Muestra precio mínimo nuevo y usado" sin filtros: ML devuelve accesorios, lotes, ediciones distintas, envío no incluido y vendedores con mala reputación. Un precio mínimo falso destruye la confianza en el diferenciador más rápido que no mostrar nada. FR19 deja elegir "su país y moneda", pero ML devuelve la moneda del sitio: ¿se convierte? ¿con qué tasa?
Corrección: Mostrar un rango o la mediana de los N resultados con coincidencia de ISBN o atributo, excluir lotes y usar heurísticas por título, indicar si incluye envío y quitar "moneda" como elección independiente: la moneda es la del país.

**[Revisor: Adversarial general]** — Importación de Goodreads frágil y de alto riesgo para la primera impresión (FR15, Historia 6.1)
El export existe hoy, pero según guías de terceros solo desde la web de escritorio y no desde la app móvil (https://pickupreader.com/blog/how-to-export-goodreads-library-2026; no verificado con Goodreads). El usuario en iPhone tiene que pasar por un navegador de escritorio y luego hacer llegar el archivo a la app (Files/AirDrop): mucha fricción en el onboarding. El CSV trae ISBN con formato `="..."`, muchas filas sin ISBN y estantes personalizados. Cada libro importado requiere resolver metadatos en Google Books/OL, y con cientos de libros eso cuesta cuota, tiempo y precisión.
Corrección: Documentar el flujo real con capturas paso a paso, procesar en segundo plano con progreso, guardar primero los datos del CSV y enriquecer después, y mapear los estantes personalizados a etiquetas. Probar con 5 exports reales antes de dar la historia por estimada.

### Bajo (6)

**[Sustancia sobre teatro]** — Riesgo de retención con una mitigación circular (§6 Riesgos)
Corrección: Sustituirla por una acción verificable (por ejemplo, un experimento de onboarding o un recordatorio de racha) o reconocer que es un riesgo aceptado.

**[Claridad de "terminado"]** — Criterios con adjetivos (Historia 5.1 "mensaje claro")
Corrección: Especificar el texto o el estado vacío esperado y el enlace de respaldo a búsqueda.

**[Ajuste de forma]** — Historias orientadas al desarrollador dentro del PRD (Historia 1.1 "Como desarrollador, quiero el monorepo…")
Corrección: Sacarlas a la fase de épicas/arquitectura.

**[Revisor: Adversarial general]** — Lista de librerías y afiliados sin verificar (FR18, Historia 5.2)
"Enlaces con parámetros de afiliado cuando existan". No se sabe si Librería Nacional, Panamericana o Lerner tienen URL de búsqueda estable por ISBN ni programa de afiliados. Un enlace de búsqueda que devuelve "0 resultados" es peor que no tener enlace.
Corrección: Verificar las URL de búsqueda por ISBN y por título de cada tienda, guardar en `stores` la plantilla de URL con una prueba automática periódica, y priorizar las tiendas con afiliado.

**[Revisor: Adversarial general]** — Historias sin criterios de aceptación (§5 Historias 6.2, 6.3)
"Historia 6.2 – Exportar CSV. Como lector, quiero exportar mis datos." y la 6.3 no tienen criterios. FR12 (metas) no define qué cuenta como "libro terminado" para la meta anual (¿relecturas? ¿abandonados?), y FR11 "racha diaria" no define zona horaria ni umbral mínimo. En un flujo con agentes, los huecos se rellenan inventando. [Coincide con el crítico de la rúbrica en Claridad de "terminado".]
Corrección: Añadir criterios: columnas del CSV (compatibles con Goodreads para facilitar la salida, que además genera confianza), contenido y tamaños del widget, y definiciones de racha y de libro terminado.

**[Revisor: Adversarial general]** — Riesgo de dependencia de agentes subestimado y sin plan de revisión humana (§1 Metodología, Riesgos)
Se presentan 8 roles de agente y "varios agentes Dev en paralelo", pero el cuello de botella real es la revisión humana de un fundador solo: RLS mal escritas, el borrado de cuenta y la sync son errores de seguridad o pérdida de datos que QA-agente no detecta de forma fiable.
Corrección: Marcar como "revisión humana obligatoria" las historias de RLS, sync, borrado de cuenta e import, y añadir pruebas SQL de políticas como bloqueo de CI (ya mencionado en Testing, pero no en los criterios de las historias).

## Notas mecánicas
- **IDs:** FR1–FR20 y NFR1–NFR9 son contiguos y sin duplicados. Faltan referencias cruzadas FR → historia, y las referencias que existen (FR5 en Riesgos, NFR2/NFR6 en §4, NFR3 en 2.2, NFR8 en §3) sí resuelven.
- **Índice de supuestos:** no existe y no hay etiquetas `[ASSUMPTION]` inline, así que no hay nada que comprobar. Ver Honestidad de alcance.
- **UJs:** no hay. Las historias usan "lector" genérico, "lector nuevo", "lector que viene de Goodreads" y "dueño del producto", sin protagonista con contexto.
- **Deriva de glosario:** Quiero / lista de deseos / deseos; cotización / Dónde comprarlo / precios; estado / estante; "Leyendo" como estado y como pestaña; "Fase 2" (§1) frente a la lista de Fase 2 (§6), que menciona "cotización real" en un sitio y "precios automáticos de más librerías" en otro.
- **Metadatos:** el front-matter dice `updated: 2026-10-22`, pero el Registro de cambios solo tiene la 0.1 del 2026-10-21 con autor "PM" (en la cabecera aparece "@Yeison"). `source:` apunta a un artifact "rev 8, versión 0.1": no queda claro cuál es la fuente canónica.
- **Inconsistencias menores:** FR5 lista "foto de portada" pero no "páginas", mientras que la Historia 2.3 incluye "páginas". El onboarding (§3 Pantalla 1) incluye "meta anual" y la Historia 1.3 la hace opcional, lo cual es coherente, pero la meta diaria (FR12) no aparece en el onboarding. "Accesibilidad WCAG AA (ver NFR8)" usa "ver" como referencia y está bien, pero §7 usa "las 9 pantallas núcleo" como dato que depende de §3.
- **Secciones requeridas para lanzamiento público de consumo:** faltan User Journeys, Glosario, Preguntas abiertas e índice de supuestos. Están presentes Visión, Metas, FR/NFR, Fuera de alcance, Riesgos y Métricas.

## Archivos de revisión
- `review-rubric.md`
- `review-adversarial-general.md`
