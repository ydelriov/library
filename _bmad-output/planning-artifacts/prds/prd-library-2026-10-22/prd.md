---
title: "PRD – Readi (nombre de trabajo): App de biblioteca y lectura (iOS, Android y web)"
status: draft
created: 2026-10-21
updated: 2026-12-30
version: 0.5
---

# PRD – Readi (nombre de trabajo): App de biblioteca y lectura (iOS, Android y web)
*Readi es nombre de trabajo: existe una marca registrada con ese nombre; revisión legal antes del lanzamiento.*

## 0. Propósito del documento

Este PRD define qué debe hacer la app y cómo sabremos que funciona. Lo usan el fundador y las skills de BMAD v6 que siguen: `bmad-ux` (diseño), `bmad-architecture` (arquitectura) y `bmad-create-epics-and-stories` (historias). El vocabulario está fijado en el Glosario (§3); los requisitos están agrupados por funcionalidad con IDs globales (FR-N); los supuestos van marcados `[SUPUESTO]` y se listan en §11. Las decisiones técnicas viven en la arquitectura (`_bmad-output/planning-artifacts/architecture/architecture-library-2026-12-15/ARCHITECTURE-SPINE.md`), no aquí; `addendum.md` queda como antecedente histórico. Las decisiones tomadas y sus razones están en `.memlog.md`.

## 1. Visión

Una app para iPhone, Android y navegador web, en español, donde los lectores de Colombia llevan su **Biblioteca** y su registro de lectura, y llegan en un toque a las librerías de su país para comprar los libros que quieren.

La tesis: el registro de lectura es el hábito diario que trae al lector de vuelta; la conexión con librerías locales cierra el ciclo "lo vi → lo quiero → lo compro" que hoy se rompe, porque Goodreads y StoryGraph enlazan a Amazon y tiendas de EE. UU., y sus catálogos fallan con ediciones latinoamericanas.

El negocio sale del mismo gesto: cada **Enlace de librería** lleva parámetros de afiliado, así que el clic que ayuda al lector genera ingresos.

## 2. Usuario objetivo

### 2.1 Trabajos por hacer

- **Funcional:** registrar qué libros tengo, cuáles leo, cuáles leí y cuáles quiero, sin esfuerzo.
- **Funcional:** cuando decido comprar, saber en qué librería de mi país buscarlo, sin abrir cinco webs.
- **Emocional:** sentir que mantengo el hábito de lectura (racha, metas) sin la presión de una red social.
- **Contextual:** agregar un libro en segundos cuando lo veo en una librería física.

### 2.2 No usuarios (v1)

- Lectores fuera de Colombia: la app funciona, pero las librerías son solo de Colombia en el MVP.
- Quien busca una red social de lectura (perfiles públicos, feed, seguidores).
- Quien busca leer libros digitales dentro de la app.

### 2.3 Recorridos de usuario

- **UJ-1. Yeison guarda en la librería un libro que quiere y lo compra en casa.**
  - **Persona + contexto:** Yeison lee varios libros al año y suele descubrirlos hojeando en librerías físicas, pero no siempre los compra en el momento.
  - **Estado de entrada:** sesión iniciada; está en una librería, con el libro en la mano.
  - **Camino:**
    1. Abre la app y toca el botón "+", que abre el **Escáner**.
    2. Escanea el ISBN de la contraportada; la app muestra portada, título y autor.
    3. Elige el **Estado** "Quiero" y guarda. Total: menos de 10 segundos.
    4. Ya en casa, abre la **Biblioteca**, filtra "Quiero" y abre la **Ficha del libro**.
    5. En el bloque "Dónde comprarlo" toca Buscalibre; se abre la búsqueda de ese libro en Buscalibre.
  - **Clímax:** encuentra el libro en Buscalibre y lo compra ahí.
  - **Resolución:** al recibirlo, cambia su **Estado** de "Quiero" a "Tengo".
  - **Caso borde:** el ISBN no está en ninguna fuente → la app ofrece crearlo a mano con el ISBN ya llenado; queda en su Biblioteca de inmediato, aunque no sea visible para otros hasta que se apruebe (FR-6, FR-7).
  - Capacidades → FR-4, FR-5, FR-6, FR-9, FR-12, FR-13, FR-14.

- **UJ-2. Yeison registra su lectura antes de dormir y ve su racha.**
  - **Persona + contexto:** Yeison quiere leer todas las noches y le motiva ver que no rompe la racha.
  - **Estado de entrada:** sesión iniciada; tiene un libro en **Estado** "Leyendo".
  - **Camino:**
    1. Abre la app en la pestaña Leyendo y toca el libro actual.
    2. Toca "Empezar" y arranca el temporizador de la **Sesión de lectura**.
    3. Lee 30 minutos y toca "Terminar".
    4. La app le pide la página en la que quedó; escribe 142.
  - **Clímax:** la app muestra el resumen: 30 min, 18 páginas, progreso 47%, **Racha** de 5 días.
  - **Resolución:** el progreso del libro queda actualizado y la Racha sumada para hoy.
  - **Caso borde:** si cierra la app con el temporizador corriendo, la sesión sigue contando y la encuentra activa al volver (FR-15).
  - Capacidades → FR-15, FR-16, FR-20.

- **UJ-3. Yeison organiza su Biblioteca con listas propias.**
  - **Persona + contexto:** además de lo que tiene y quiere, Yeison agrupa libros por motivo: "Para regalar", "Club de lectura".
  - **Camino:** desde la **Ficha del libro** toca "Agregar a lista", elige "Para regalar" o crea una nueva; un mismo libro puede estar en varias **Listas**.
  - **Clímax:** en la Biblioteca abre "Para regalar" y ve solo esos libros, con su **Estado** visible.
  - Capacidades → FR-9, FR-11.

## 3. Glosario

Estos términos se usan exactamente así en todo el PRD y en los documentos que deriven de él.

- **Lector** — persona con cuenta en la app. No se usa "usuario" como sinónimo.
- **Libro** — una obra identificada por ISBN (o sin ISBN si se creó a mano). Proviene del **Catálogo**.
- **Catálogo** — conjunto de Libros que la app puede mostrar: resultados de fuentes externas + **Libros comunitarios** aprobados.
- **Libro comunitario** — Libro creado a mano por un Lector. Estado de moderación: *Pendiente*, *Aprobado* o *Rechazado*. Mientras está Pendiente, solo lo ve su creador.
- **Biblioteca** — los Libros que un Lector ha agregado. Cada Libro aparece una sola vez en la Biblioteca de un Lector.
- **Estado** — situación de un Libro en la Biblioteca: Quiero, Tengo, Leyendo, Leído o Abandonado. Exactamente uno por Libro.
- **Prestado** — marca opcional sobre un Libro en Estado Tengo, Leyendo o Leído: nota privada con a quién y desde cuándo.
- **Lista** — agrupación creada por el Lector (p. ej. "Para regalar"). Un Libro puede estar en cero o varias Listas. Independiente del Estado.
- **Ficha del libro** — pantalla con todo sobre un Libro de la Biblioteca.
- **Escáner** — captura de ISBN con la cámara.
- **Sesión de lectura** — intervalo cronometrado de lectura de un Libro, con página o porcentaje final.
- **Racha** — días consecutivos (en la zona horaria del Lector) con al menos una Sesión de lectura de 1 minuto o más.
- **Meta** — objetivo del Lector: anual (número de Libros en Estado Leído) o diaria (minutos de lectura).
- **Librería** — tienda de libros configurada para un país (en el MVP: Colombia).
- **Enlace de librería** — URL de búsqueda de un Libro en una Librería, con parámetros de afiliado cuando existan.
- **Autor seguido** — autor cuyos Libros nuevos el Lector quiere conocer.

## 4. Funcionalidades

### 4.1 Cuenta y privacidad

**Descripción:** el Lector entra con Apple o Google, acepta el tratamiento de datos y puede borrar todo cuando quiera. Ningún dato de lectura es público.

#### FR-1: Iniciar sesión con Apple o Google
El Lector crea su cuenta e inicia sesión con Apple o con Google, en iPhone, Android y web.
**Consecuencias (verificables):**
- Primer inicio de sesión crea la cuenta; los siguientes recuperan la misma Biblioteca.
- La sesión persiste al cerrar y reabrir la app.
- Cerrar sesión con cambios sin sincronizar: la app sincroniza primero; si no hay conexión, avisa y pide confirmación explícita antes de descartar.
**Fuera de alcance:** inicio con correo en el MVP. `[SUPUESTO]` Apple y Google cubren al público de ambas plataformas.

#### FR-2: Borrar cuenta
El Lector borra su cuenta desde Perfil.
**Consecuencias:**
- Pide confirmación explícita.
- Elimina todos sus datos del servidor y del dispositivo, y revoca el token de Apple si el Lector usó Apple.
- Sus Libros comunitarios aprobados quedan en el Catálogo sin vínculo a su cuenta.

#### FR-3: Consentimiento de datos
En el onboarding, el Lector acepta la política de privacidad y la autorización de tratamiento de datos (Ley 1581 de 2012).
**Consecuencias:**
- No se crea la cuenta sin la aceptación registrada (fecha y versión de la política).
- Perfil incluye enlace a la política y un canal de contacto para consultas y reclamos.

### 4.2 Agregar Libros y Catálogo

**Descripción:** el Lector agrega Libros escaneando, buscando o creándolos a mano. Los Libros creados a mano pasan por moderación antes de ser visibles para otros. Realiza UJ-1.

#### FR-4: Escanear ISBN
El Lector agrega un Libro escaneando su código de barras.
**Consecuencias:**
- Reconoce ISBN-10 e ISBN-13.
- Muestra portada, título y autor, y permite elegir Estado antes de guardar.
- Si el Libro ya está en la Biblioteca, lo indica y abre su Ficha en vez de duplicarlo.
- Sin resultado: ofrece crearlo a mano con el ISBN ya llenado (FR-6).
- Solo en iPhone y Android. En web, el botón "+" abre la entrada de ISBN escrito y la búsqueda (FR-5).

#### FR-5: Buscar Libros
El Lector busca por título, autor o ISBN.
**Consecuencias:**
- Resultados combinados de las fuentes externas y los Libros comunitarios aprobados, sin duplicados por ISBN.
- Sin resultados: mensaje claro y opción de crear a mano.

#### FR-6: Crear Libro a mano
El Lector crea un Libro que no aparece en el Catálogo.
**Consecuencias:**
- Obligatorios: título y autor. Opcionales: editorial, ISBN, páginas, portada (foto).
- El Libro entra de inmediato a su Biblioteca con el Estado elegido.
- Queda como Libro comunitario *Pendiente*: invisible para otros Lectores hasta su aprobación.

#### FR-7: Moderar Libros comunitarios
El fundador revisa los Libros comunitarios Pendientes y los aprueba o rechaza.
**Consecuencias:**
- Existe una cola con los Pendientes, más antiguos primero.
- Aprobado → aparece en búsquedas de todos los Lectores. Rechazado → sigue solo en la Biblioteca de su creador.
- `[SUPUESTO]` La herramienta de moderación es interna (panel del backend), no una pantalla de la app pública.

#### FR-8: Reportar un Libro comunitario
Cualquier Lector reporta un Libro comunitario aprobado (contenido ofensivo o datos falsos).
**Consecuencias:**
- El reporte entra a la cola de moderación de FR-7.
- Un Libro con reporte pendiente sigue visible hasta que el fundador decida.

### 4.3 Biblioteca

**Descripción:** el Lector organiza sus Libros por Estado y por Listas propias, y gestiona cada uno desde su Ficha. Realiza UJ-1 y UJ-3.

#### FR-9: Estados
Cada Libro de la Biblioteca tiene un Estado.
**Consecuencias:**
- La Biblioteca se filtra por Estado y muestra conteos por Estado.
- El Estado se cambia desde la Ficha o con un gesto sobre el Libro en la lista.
- Funciona sin conexión.

#### FR-10: Prestado
El Lector marca un Libro como Prestado, con a quién y desde cuándo.
**Consecuencias:**
- La marca es una nota privada del Lector; nunca se comparte.
- Se puede filtrar la Biblioteca por Prestado.

#### FR-11: Listas
El Lector crea, renombra y borra Listas, y agrega o quita Libros de ellas.
**Consecuencias:**
- Un Libro puede estar en varias Listas.
- Borrar una Lista no borra sus Libros de la Biblioteca.
- `[SUPUESTO]` Las Listas son privadas en el MVP.

#### FR-12: Ficha del libro
La Ficha muestra datos del Libro, Estado, Listas, progreso, calificación, notas, citas y el bloque "Dónde comprarlo".
**Consecuencias:**
- Todas las acciones sobre un Libro (FR-9 a FR-11, FR-14 a FR-18) son accesibles desde la Ficha.

### 4.4 Dónde comprarlo

**Descripción:** el Lector abre en un toque la búsqueda del Libro en las Librerías de su país. La app no muestra precios ni disponibilidad. Realiza UJ-1.

#### FR-13: País
El Lector elige su país en el onboarding y lo puede cambiar en Perfil.
**Consecuencias:**
- El país define las Librerías del bloque "Dónde comprarlo".
- En el MVP solo Colombia tiene Librerías; otro país muestra el bloque vacío con un mensaje claro.

#### FR-14: Enlaces de librería
En la Ficha, el bloque "Dónde comprarlo" lista las Librerías del país; cada una abre su Enlace de librería para ese Libro.
**Consecuencias:**
- Colombia: Buscalibre y Bubok (con programa de afiliados), Librería Nacional, Panamericana y Lerner (enlace sin comisión).
- La búsqueda usa el ISBN si existe; si no, título y autor.
- Los Enlaces llevan parámetros de afiliado cuando la Librería tenga programa.
- La lista de Librerías por país se cambia sin publicar una nueva versión de la app.
- Cada toque se registra como evento de analítica (para SM-3).

### 4.5 Registro de lectura

**Descripción:** el Lector cronometra sus Sesiones de lectura, ve su progreso y mantiene su Racha y sus Metas. Realiza UJ-2.

#### FR-15: Sesión de lectura
El Lector inicia, pausa y termina una Sesión de lectura de un Libro en Estado Leyendo.
**Consecuencias:**
- Al terminar pide página o porcentaje final.
- La sesión sigue contando si la app se cierra o el teléfono se reinicia, y se recupera al volver.
- Solo hay una sesión activa a la vez.
- Funciona sin conexión.

#### FR-16: Progreso
El progreso del Libro se actualiza con cada Sesión o a mano.
**Consecuencias:**
- Se expresa en páginas (si el Libro tiene número de páginas) o porcentaje.
- Al llegar al 100% sugiere cambiar el Estado a Leído y calificar.

#### FR-17: Notas y citas
El Lector guarda notas y citas por Libro; cada cita puede llevar página.
**Consecuencias:**
- Se pueden editar y borrar.

#### FR-18: Calificar y reseñar
El Lector califica (1 a 5 estrellas) y escribe una reseña de un Libro en Estado Leído o Abandonado.
**Consecuencias:**
- La reseña es privada; no hay forma de publicarla en el MVP.

#### FR-19: Metas
El Lector define una Meta anual y una Meta diaria; ambas opcionales y editables.
**Consecuencias:**
- La pestaña Leyendo muestra el avance de ambas.
- Metas y Estadísticas se ven en la pestaña Leyendo, debajo de la Racha.

#### FR-20: Estadísticas y Racha
El Lector ve tiempo leído, páginas, ritmo (páginas por hora), Racha y Libros terminados, por semana, mes y año.
**Consecuencias:**
- Al terminar una Sesión de lectura, el resumen muestra la Racha actualizada (UJ-2).
- La Racha se calcula según la definición del Glosario.
- Metas y Estadísticas se ven en la pestaña Leyendo, debajo de la Racha.

### 4.6 Extras del teléfono y autores

**Descripción:** funciones que hacen la app más cómoda; se construyen después del núcleo (hito H3).

#### FR-21: Live Activity
En iPhone, la Sesión de lectura activa se ve en la pantalla bloqueada y la Dynamic Island. Android no tiene Live Activity; FR-21 aplica solo a iPhone.
**Consecuencias:**
- Muestra el Libro y el tiempo transcurrido; permite pausar.
- Si iOS termina la Live Activity por límite de tiempo, la Sesión sigue registrada en la app.

#### FR-22: Widget
Un widget de inicio muestra el Libro en Estado Leyendo más reciente y el avance de la Meta. Solo en iPhone y Android.
**Consecuencias:**
- Tocarlo abre la pestaña Leyendo.

#### FR-23: Capturar cita con la cámara
El Lector fotografía una página y la app reconoce el texto para crear una cita. Solo en iPhone y Android.
**Consecuencias:**
- El texto reconocido es editable antes de guardar.

#### FR-24: Seguir autores
El Lector ve la bibliografía de un autor, lo sigue y agrega uno o varios de sus Libros a "Quiero".
**Consecuencias:**
- La bibliografía indica qué Libros ya están en la Biblioteca.
- Perfil lista los Autores seguidos.

#### FR-25: Aviso de Libro nuevo
El Lector recibe una notificación cuando un Autor seguido tiene un Libro nuevo en el Catálogo. Solo en iPhone y Android.
**Consecuencias:**
- `[SUPUESTO]` Se detecta comparando periódicamente la bibliografía del autor en las fuentes externas; si no hay fuente fiable, esta FR se retira (ver P-3).
- Las novedades de Autores seguidos también aparecen en Descubrir.

### 4.7 Portabilidad

**Descripción:** el Lector trae su historial de otras apps y se lleva sus datos. Hito H4.

#### FR-26: Importar desde Goodreads
El Lector importa el CSV de exportación de Goodreads.
**Consecuencias:**
- Mapea los estantes de Goodreads a Estados y conserva calificaciones y fechas de lectura.
- Muestra un resumen: importados, duplicados y fallidos, con la lista de fallidos.

#### FR-27: Importar CSV genérico
El Lector importa un CSV con al menos título y autor (ISBN y Estado opcionales).
**Consecuencias:**
- Muestra el mismo resumen que FR-26.

#### FR-28: Exportar
El Lector exporta su Biblioteca a CSV desde Perfil.
**Consecuencias:**
- Incluye Estado, Listas, calificación, reseña, fechas y progreso de cada Libro.
- En iPhone y Android el archivo se comparte con la hoja de compartir del sistema; en web se descarga.

### 4.8 Descubrir

**Descripción:** el Lector encuentra qué leer después sin salir de la app: novedades de sus Autores seguidos, listas curadas por el equipo de Readi, lo más guardado en Colombia y novedades de Librerías. Sin recomendaciones con IA ni precios. Hito H3.

#### FR-29: Pestaña Descubrir
El Lector abre Descubrir desde la barra principal y ve las secciones de FR-25, FR-30, FR-31 y FR-32.
**Consecuencias:**
- Cada sección tiene estado vacío propio.
- Necesita conexión; sin conexión muestra un aviso.
- Antes de H3 la pestaña muestra "Pronto".
- No hay recomendaciones con IA ni precios.

#### FR-30: Listas de Readi
El Lector ve listas curadas por el equipo de Readi y agrega cualquiera de sus Libros a Quiero con un toque.
**Consecuencias:**
- El fundador crea, ordena y publica las listas desde el panel del backend.
- Una lista no publicada no se ve.

#### FR-31: Lo más guardado en Colombia
El Lector ve los Libros que más Lectores de Colombia tienen en Quiero o Leyendo.
**Consecuencias:**
- Un Libro aparece solo con 10 o más Lectores.
- Se muestran rangos ("Más de 50 Lectores"), nunca números exactos ni quién.
- Se recalcula al menos una vez al día.

#### FR-32: Librerías y eventos
El Lector ve novedades y eventos de las Librerías de su país (lanzamientos, clubes, ferias), con enlace a la Librería.
**Consecuencias:**
- Sin precios ni descuentos.
- Los publica el fundador desde el panel del backend.
- No generan notificaciones (SM-C1).

## 5. Requisitos no funcionales transversales

- **NFR-1 Plataforma:** iPhone, Android y web desde el lanzamiento, con un solo código. Versiones mínimas: las que soporte Expo SDK 58; en web, las dos últimas versiones de Safari, Chrome, Edge y Firefox, en escritorio y en el navegador del teléfono.
- **NFR-2 Sin conexión:** Biblioteca, Listas y Sesiones de lectura funcionan sin conexión y se sincronizan al reconectar. Ningún cambio local se pierde por un conflicto ni por cerrar sesión (ver FR-1). Las reglas de resolución de conflictos las define la arquitectura. En web, el uso sin conexión requiere haber abierto la app antes en ese navegador, y se usa en una sola pestaña a la vez; una segunda pestaña muestra un aviso.
- **NFR-3 Rapidez:** escanear o buscar muestra resultado en menos de 2 segundos en el 90% de los casos con conexión 4G.
- **NFR-4 Idioma:** español como idioma principal; textos preparados para traducción.
- **NFR-5 Privacidad:** ningún dato de lectura, Lista, nota ni reseña es visible para otros Lectores. Solo los Libros comunitarios aprobados son compartidos. Excepción: los conteos agregados y anónimos de FR-31 (mínimo 10 Lectores, en rangos) no son datos personales.
- **NFR-6 Fuentes de datos:** no se hace scraping que viole términos de las tiendas o fuentes.
- **NFR-7 Accesibilidad:** Dynamic Type, VoiceOver en todos los flujos de UJ-1 a UJ-3, y contraste WCAG AA. En web, todos los flujos de UJ-1 a UJ-3 se pueden hacer solo con teclado y con lectores de pantalla.
- **NFR-8 Costo:** infraestructura por debajo de USD 25 al mes hasta 1.000 Lectores activos mensuales. `[SUPUESTO]` cifra a validar en arquitectura.

## 6. Cumplimiento

- **Ley 1581 de 2012 y Decreto 1377 de 2013 (Colombia):** autorización previa (FR-3), política de tratamiento publicada, canal de consultas y reclamos, y borrado a solicitud (FR-2). Los datos se alojan fuera de Colombia `[SUPUESTO]`: la política debe informarlo. `[NOTE FOR PM]` Revisión por un abogado antes de H4.
- **Descubrir:** la política de privacidad informa el uso de conteos agregados y anónimos en Descubrir (FR-31).
- **App Store y Google Play:** borrado de cuenta desde la app (FR-2), etiquetas de privacidad y de seguridad de datos, Sign in with Apple junto a Google (guía 4.8 de Apple), y moderación y reporte de contenido creado por usuarios (FR-7, FR-8; guía 1.2).

## 7. Monetización

- Ingreso por comisión de afiliados en los Enlaces de librería (FR-14). La app es gratuita en el MVP.
- Las compras ocurren en la web de cada Librería; no hay compras dentro de la app.
- Programas confirmados por el fundador: **Buscalibre Colombia** ([afiliados](https://www.buscalibre.com.co/afiliados); comisión acreditada al mes siguiente del despacho; prohíbe autocompras) y **Bubok Colombia** ([afiliados](https://bubok.co/programa-de-afiliados-bubok)). Librería Nacional, Panamericana y Lerner se enlazan sin comisión.
- `[SUPUESTO]` Los términos de Buscalibre permiten enlaces de afiliado dentro de una app; el programa menciona redes sociales y sitios web (P-1).

## 8. No objetivos

- No comparar precios ni mostrar disponibilidad en el MVP.
- No ser una red social: sin perfiles públicos, feed, seguidores ni reseñas públicas.
- No recomendaciones con IA.
- No lector de libros digitales.
- No vender libros dentro de la app.

## 9. Alcance del MVP

### 9.1 Dentro, por hitos

Cada hito se publica en TestFlight o en un build interno de Android, y en una URL web de vista previa; el fundador lo usa a diario antes de pasar al siguiente.

| Hito | Contenido | FR |
|---|---|---|
| H1 – Mi biblioteca | Cuenta, agregar Libros, Catálogo y moderación, Biblioteca, Listas, Ficha, Dónde comprarlo | FR-1, FR-3 a FR-14 |
| H2 – Mi lectura | Sesiones, progreso, notas y citas, calificación, Metas, estadísticas y Racha | FR-15 a FR-20 |
| H3 – Extras | Live Activity, widget, cita con cámara, autores, avisos y Descubrir | FR-21 a FR-25, FR-29 a FR-32 |
| H4 – Lanzamiento | Borrar cuenta, importar y exportar, revisión legal, ficha del App Store | FR-2, FR-26 a FR-28 |

`[NOTE FOR PM]` El fundador decidió mantener todas las FR en el MVP sabiendo que, para una sola persona, es mucho alcance. Si H2 tarda más de lo esperado, H3 es el primer candidato a pasar a v1.1.

### 9.2 Fuera del MVP

- Precio de Mercado Libre y otras tiendas (antes FR17): depende de una API cuyo acceso no está confirmado.
- Alertas de bajada de precio, suscripción premium.
- Préstamos entre amigos, clubes de lectura e intercambio.
- Librerías de México y Chile.
- Inicio de sesión con correo.

## 10. Métricas de éxito

**Principal**
- **SM-1 Clics a librerías:** % de Lectores activos mensuales que tocan al menos un Enlace de librería en el mes. Meta: 25%. Valida la tesis de compra (FR-14).

**Secundarias**
- **SM-2 Activación:** % de Lectores nuevos que agregan 5 o más Libros en sus primeras 24 horas. Meta: 60%. Valida FR-4 a FR-6.
- **SM-3 Hábito:** promedio de Sesiones de lectura por semana por Lector activo. Meta: 3. Valida FR-15 y FR-20.
- **SM-4 Retención:** Lectores que vuelven a los 7 días (meta 30%) y a los 30 días (meta 15%).
- **SM-5 Cobertura del Catálogo:** % de escaneos resueltos sin crear el Libro a mano. Meta: 80%. Valida la viabilidad de UJ-1.
- **SM-6 Ingresos:** compras atribuidas por afiliados al mes, una vez activo algún programa.

**Contra-métricas (no optimizar)**
- **SM-C1 Insistencia comercial:** no se envían notificaciones ni banners para empujar compras. Equilibra SM-1: la app es una estantería tranquila, no una tienda.
- **SM-C2 Duración de sesiones:** no se premia leer más minutos. Equilibra SM-3: la Racha exige 1 minuto, no una cantidad.

**Criterio de revisión:** si SM-1 queda por debajo de 10% tras 3 meses de lanzamiento, la tesis de compra se revisa.

Las metas son iniciales y se ajustan tras el primer mes de datos reales.

## 11. Preguntas abiertas

1. **P-1.** Buscalibre y Bubok tienen programa de afiliados (respondido). Queda por confirmar: ¿sus términos permiten enlaces desde una app móvil, y cómo se atribuye la compra cuando el enlace abre en el navegador? Preguntar a Buscalibre antes de H1.
2. **P-2.** ¿Qué tan bien cubren Google Books y Open Library las ediciones colombianas? Primera medición con 24 ISBN reales del fundador (prefijos 978-628 y 978-958): **Open Library encontró 1 de 24**. Google Books queda por medir. Si también falla, SM-5 (80%) es inalcanzable con estas fuentes y hay que buscar otra (p. ej. la Cámara Colombiana del Libro / ISBN Colombia) o apoyarse en el Catálogo comunitario. Responder antes de H1.
3. **P-3.** ¿Hay una fuente fiable para detectar Libros nuevos de un autor (FR-25)? Responder antes de H3.
4. **P-4.** Resuelta (2026-12-30): Descubrir existe con cuatro secciones (FR-25, FR-29 a FR-32).
5. **P-5.** ¿Sigue disponible la exportación CSV de Goodreads y en qué formato? Verificar antes de H4.

## 12. Índice de supuestos

- §4.1 FR-1 — Apple y Google bastan; sin correo en el MVP.
- §4.2 FR-7 — La moderación se hace desde un panel interno del backend.
- §4.3 FR-11 — Las Listas son privadas.
- §4.6 FR-25 — Libros nuevos se detectan comparando bibliografías; si no hay fuente, se retira la FR.
- §5 NFR-8 — Costo menor a USD 25 al mes hasta 1.000 Lectores activos.
- §6 — Los datos se alojan fuera de Colombia.
- §7 — Los términos de afiliados de Buscalibre permiten enlaces desde una app.
