---
title: "PRD – App de biblioteca y lectura (iOS)"
status: draft
created: 2026-10-21
updated: 2026-10-22
source: https://claude.ai/artifact/CAxPxEKRYqaWxFr37dzhpb (rev 8, versión 0.1)
---

# PRD – App de biblioteca y lectura (iOS)

2026-10-21 · @Yeison

## 1. Metas y contexto

**Visión:** la app donde los lectores de Colombia y Latinoamérica gestionan su biblioteca, registran su lectura y saben dónde comprar cada libro al mejor precio.

### Metas del MVP

- Lanzar en el App Store de Colombia una app iOS pública con biblioteca personal, registro de lectura y cotización básica.
- Que un usuario nuevo agregue 5 o más libros en su primera sesión.
- Retener usuarios activos a los 7 y 30 días mediante sesiones de lectura registradas.
- Dejar la base técnica lista para cotización real (Fase 2) e intercambio (Fase 3).

### Contexto

Goodreads, StoryGraph, Bookly y Basmo cubren bien el registro de lectura, pero ninguno resuelve "qué quiero leer y dónde lo compro más barato en mi país". En Latinoamérica el precio y el libro usado pesan mucho en la decisión de compra. Además, los catálogos globales tienen vacíos con editoriales independientes de la región.

**Diferenciador:** biblioteca + lista de deseos + cotización local (nuevo y usado), en español, con catálogo enriquecido por la comunidad.

**Mercado:** Colombia primero; luego México y Chile, donde ya operan Mercado Libre y Buscalibre.

**Metodología:** BMAD, con agentes por rol (Analista, PM, UX, Arquitecto, PO, SM, Dev, QA). Este PRD es la fuente para la arquitectura y para fragmentar épicas en historias.

### Registro de cambios

| Fecha | Versión | Descripción | Autor |
| --- | --- | --- | --- |
| 2026-10-21 | 0.1 | Primer borrador del PRD | PM |

## 2. Requisitos

### Funcionales

- **FR1:** El usuario crea cuenta e inicia sesión con Apple (obligatorio) y, opcionalmente, con correo.
- **FR2:** El usuario puede borrar su cuenta y todos sus datos desde la app.
- **FR3:** El usuario agrega un libro escaneando el código de barras ISBN con la cámara.
- **FR4:** El usuario busca libros por título, autor o ISBN en Google Books y Open Library.
- **FR5:** Si un libro no existe en las fuentes, el usuario lo crea a mano (título, autor, editorial, ISBN, foto de portada) y queda en el catálogo comunitario.
- **FR6:** Cada libro de la biblioteca tiene un estado: Quiero, Tengo, Leyendo, Leído, Abandonado; y una marca opcional de Prestado (a quién y desde cuándo).
- **FR7:** El usuario sigue a un autor, ve su bibliografía y agrega libros a "Quiero" con un toque.
- **FR8:** El usuario recibe aviso cuando un autor seguido publica un libro nuevo (si la fuente lo permite).
- **FR9:** El usuario inicia, pausa y termina una sesión de lectura con temporizador, registrando páginas o porcentaje.
- **FR10:** El temporizador activo se ve en la pantalla bloqueada (Live Activity).
- **FR11:** El usuario ve estadísticas: tiempo leído, páginas, ritmo (páginas/hora), racha diaria y libros terminados.
- **FR12:** El usuario define una meta anual de libros y una meta diaria de minutos.
- **FR13:** El usuario guarda notas y citas por libro; puede capturar una cita con la cámara (reconocimiento de texto).
- **FR14:** El usuario califica y reseña libros leídos (privado por defecto).
- **FR15:** El usuario importa su biblioteca desde un CSV de Goodreads y desde un CSV genérico.
- **FR16:** El usuario exporta su biblioteca a CSV.
- **FR17:** En la ficha de un libro, el usuario ve el precio de Mercado Libre (nuevo y usado) en su país, cuando hay resultados.
- **FR18:** En la ficha de un libro, el usuario abre la búsqueda del libro en otras librerías de su país (Buscalibre, Librería Nacional, Panamericana, Lerner para Colombia).
- **FR19:** El usuario elige su país y moneda; las librerías y precios se filtran por ese país.
- **FR20:** Un widget de inicio muestra el libro actual y el progreso de la meta.

### No funcionales

- **NFR1:** iOS 17 o superior; iPhone primero, iPad compatible.
- **NFR2:** La biblioteca y el temporizador funcionan sin conexión y sincronizan al reconectar.
- **NFR3:** Búsqueda y escaneo devuelven resultado en menos de 2 segundos con conexión normal.
- **NFR4:** Español como idioma principal; inglés preparado vía localización.
- **NFR5:** Cumplimiento de las guías del App Store: política de privacidad, etiquetas de privacidad, borrado de cuenta.
- **NFR6:** Datos personales protegidos con seguridad a nivel de fila en la base de datos; ningún dato de lectura es público por defecto.
- **NFR7:** Los precios se consultan por API o afiliados, nunca por scraping que viole términos de las tiendas.
- **NFR8:** Accesibilidad: Dynamic Type, VoiceOver y contraste AA.
- **NFR9:** Costo de infraestructura cercano a cero hasta 1.000 usuarios activos.

## 3. Objetivos de diseño de UI

**Visión de UX:** agregar un libro y empezar a leer debe tomar menos de 10 segundos. La app se siente como una estantería personal, cálida y tranquila, no como una red social.

### Paradigmas de interacción

- Barra de pestañas con 4 secciones: Biblioteca, Leyendo, Descubrir, Perfil.
- Botón flotante "+" siempre visible que abre el escáner, con búsqueda manual como alternativa.
- Gestos: deslizar un libro para cambiar su estado; mantener presionado para acciones rápidas.
- Temporizador de lectura a un toque desde la pestaña Leyendo y desde el widget.

### Pantallas núcleo

1. Onboarding: país, meta anual, importar desde Goodreads o empezar escaneando.
2. Biblioteca: estantes por estado, vista de portadas o lista, filtros y búsqueda.
3. Ficha del libro: datos, estado, progreso, notas, citas y bloque "Dónde comprarlo".
4. Escáner ISBN y resultados de búsqueda.
5. Leyendo: libro actual, temporizador, progreso y racha.
6. Sesión activa: temporizador grande, pausa, registro de página final.
7. Autor: bibliografía y botón Seguir.
8. Estadísticas y metas.
9. Perfil y ajustes: país, moneda, importar/exportar, borrar cuenta.

### Plataforma y estilo

- iOS nativo con SwiftUI, siguiendo las Human Interface Guidelines; modo claro y oscuro.
- Las portadas son el elemento visual principal; tipografía del sistema (SF Pro).
- Accesibilidad WCAG AA (ver NFR8).

## 4. Supuestos técnicos

**Decisión central:** app iOS nativa en SwiftUI con Supabase como backend desde el día uno, para soportar cotización, intercambio y una futura versión Android sin migrar datos.

| Área | Decisión | Nota |
| --- | --- | --- |
| Repositorio | Monorepo: `ios/`, `supabase/` (migraciones y edge functions), `docs/` (PRD, arquitectura, historias) | Facilita que varios agentes trabajen en paralelo |
| App | Swift 5.9+, SwiftUI, arquitectura MVVM con capas Feature / Domain / Data | Una carpeta por feature para reducir conflictos entre agentes |
| Persistencia local | SwiftData como caché offline | Sincroniza con Supabase al reconectar (NFR2) |
| Backend | Supabase: Postgres, Auth (Apple + correo), Storage (portadas), Edge Functions | Seguridad a nivel de fila en todas las tablas (NFR6) |
| Catálogo | Google Books API y Open Library, más tabla propia de catálogo comunitario | Las consultas pasan por una edge function con caché |
| Precios | API de Mercado Libre vía edge function, con caché de 24 h | Enlaces de búsqueda para el resto de librerías |
| Escáner | VisionKit DataScannerViewController | Reconocimiento de texto para citas |
| Extras iOS | ActivityKit (Live Activity), WidgetKit |  |
| Analítica | TelemetryDeck o PostHog, sin datos personales | A definir por el Arquitecto |
| Testing | XCTest para dominio y datos; pruebas de UI en flujos núcleo; pruebas SQL de políticas de seguridad | QA valida criterios de aceptación de cada historia |
| CI/CD | Xcode Cloud o GitHub Actions + TestFlight |  |

**Modelo de datos inicial (para el Arquitecto):** `profiles`, `books` (catálogo global + comunitario), `authors`, `book_authors`, `user_books` (estado, calificación, prestado), `reading_sessions`, `notes`, `quotes`, `author_follows`, `goals`, `price_cache`, `stores` (por país).

**Pendiente de confirmar:** términos vigentes de la API y del programa de afiliados de Mercado Libre y Buscalibre.

## 5. Épicas

El MVP se entrega en 6 épicas secuenciales; cada una deja algo funcional y verificable en TestFlight.

1. **E1 – Fundaciones y cuenta:** proyecto, backend, autenticación y perfil.
2. **E2 – Catálogo y biblioteca:** escanear, buscar, agregar y organizar libros.
3. **E3 – Autores:** seguir autores y armar la lista de deseos desde su bibliografía.
4. **E4 – Registro de lectura:** sesiones, progreso, notas, citas, metas y estadísticas.
5. **E5 – Dónde comprarlo:** precios de Mercado Libre y enlaces a librerías por país.
6. **E6 – Importación y lanzamiento:** importar/exportar CSV, widget, pulido y envío al App Store.

### E1 – Fundaciones y cuenta

**Historia 1.1 – Proyecto base.** Como desarrollador, quiero el monorepo con app iOS, Supabase y CI, para que los agentes trabajen en paralelo.

- Compila en CI y genera build en TestFlight.
- Estructura de carpetas por feature según la arquitectura.
- Migraciones de Supabase versionadas en el repo.

**Historia 1.2 – Iniciar sesión con Apple.** Como lector, quiero entrar con mi Apple ID, para no crear otra contraseña.

- Login con Apple crea un registro en `profiles`.
- La sesión persiste al cerrar la app.
- Cerrar sesión limpia la caché local.

**Historia 1.3 – Onboarding.** Como lector nuevo, quiero elegir mi país y una meta anual, para personalizar la app.

- País define moneda y librerías.
- La meta es opcional y editable después.
- Al final ofrece importar desde Goodreads o escanear el primer libro.

**Historia 1.4 – Borrar cuenta.** Como lector, quiero borrar mi cuenta desde ajustes, para controlar mis datos.

- Pide confirmación explícita.
- Elimina todos los datos del usuario en backend y dispositivo.

### E2 – Catálogo y biblioteca

**Historia 2.1 – Escanear ISBN.** Como lector, quiero escanear el código de un libro, para agregarlo en segundos.

- Detecta ISBN-10 e ISBN-13.
- Muestra el libro encontrado y permite elegir estado antes de guardar.
- Si no lo encuentra, ofrece crearlo a mano con el ISBN ya llenado.

**Historia 2.2 – Buscar libros.** Como lector, quiero buscar por título, autor o ISBN, para agregar libros que no tengo a mano.

- Resultados combinados de Google Books, Open Library y catálogo comunitario, sin duplicados por ISBN.
- Responde en menos de 2 segundos (NFR3).

**Historia 2.3 – Crear libro manual.** Como lector, quiero crear un libro que no aparece, para no quedarme sin registrarlo.

- Campos: título y autor obligatorios; editorial, ISBN, páginas y portada opcionales.
- El libro queda disponible en el catálogo comunitario.

**Historia 2.4 – Estados y estantes.** Como lector, quiero organizar mis libros por estado, para ver qué tengo, qué leo y qué quiero.

- Estados: Quiero, Tengo, Leyendo, Leído, Abandonado.
- Cambio de estado deslizando el libro.
- Marca de Prestado con persona y fecha.
- Funciona sin conexión.

**Historia 2.5 – Ficha del libro.** Como lector, quiero ver todo sobre un libro en una pantalla, para gestionarlo.

- Muestra datos, estado, progreso, calificación, notas y citas.
- Deja espacio para el bloque "Dónde comprarlo" (E5).

### E3 – Autores

**Historia 3.1 – Página de autor.** Como lector, quiero ver la bibliografía de un autor, para descubrir sus libros.

- Lista de obras sin duplicados de ediciones.
- Indica cuáles ya están en mi biblioteca.

**Historia 3.2 – Seguir autor y agregar a deseos.** Como lector, quiero seguir a un autor y agregar sus libros a "Quiero" con un toque.

- Botón Seguir/Dejar de seguir.
- Agregar uno o varios libros a la vez.
- Lista de autores seguidos en el Perfil.

### E4 – Registro de lectura

**Historia 4.1 – Sesión con temporizador.** Como lector, quiero cronometrar mi lectura, para saber cuánto leo.

- Iniciar, pausar y terminar; al terminar pide página final.
- La sesión sobrevive si la app se cierra.
- Live Activity visible en pantalla bloqueada.

**Historia 4.2 – Progreso.** Como lector, quiero ver mi avance en cada libro.

- Progreso por páginas o porcentaje.
- Al llegar al 100% sugiere marcar como Leído y calificar.

**Historia 4.3 – Notas y citas.** Como lector, quiero guardar notas y citas, para recordar lo importante.

- Citas con página.
- Captura de cita con la cámara y reconocimiento de texto editable.

**Historia 4.4 – Metas y estadísticas.** Como lector, quiero metas y estadísticas, para mantener el hábito.

- Meta anual de libros y diaria de minutos.
- Estadísticas por semana, mes y año: tiempo, páginas, ritmo, racha y libros terminados.

### E5 – Dónde comprarlo

**Historia 5.1 – Precio en Mercado Libre.** Como lector, quiero ver el precio de un libro en mi país, para decidir dónde comprarlo.

- Muestra precio mínimo nuevo y usado, con enlace a la publicación.
- Precios en caché por 24 h; muestra la fecha de consulta.
- Sin resultados: mensaje claro, sin error.

**Historia 5.2 – Enlaces a librerías.** Como lector, quiero abrir la búsqueda del libro en otras librerías de mi país.

- Lista de librerías configurable por país desde la tabla `stores`.
- Colombia: Buscalibre, Librería Nacional, Panamericana, Lerner.
- Enlaces con parámetros de afiliado cuando existan.

### E6 – Importación y lanzamiento

**Historia 6.1 – Importar Goodreads.** Como lector que viene de Goodreads, quiero importar mi biblioteca, para no empezar de cero.

- Lee el CSV oficial de exportación de Goodreads.
- Mapea estantes a estados y conserva calificaciones y fechas.
- Muestra resumen: importados, duplicados y fallidos.

**Historia 6.2 – Exportar CSV.** Como lector, quiero exportar mis datos.

**Historia 6.3 – Widget.** Como lector, quiero ver mi libro actual y mi meta en la pantalla de inicio.

**Historia 6.4 – Preparación para el App Store.** Como dueño del producto, quiero cumplir los requisitos de Apple, para que la app sea aprobada.

- Política de privacidad publicada y etiquetas de privacidad completas.
- Capturas, descripción en español y ficha de la tienda.
- Prueba completa en TestFlight con usuarios externos.

## 6. Alcance, riesgos y métricas

### Fuera del MVP

- **Fase 2:** precios automáticos de más librerías, alertas de bajada de precio, suscripción premium.
- **Fase 3:** préstamos entre amigos, clubes de lectura y luego intercambio entre desconocidos.
- Red social pública (perfiles, feed, seguidores), recomendaciones con IA, versión Android.

### Riesgos

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| Catálogo incompleto para ediciones latinoamericanas | Alto | Creación manual + catálogo comunitario (FR5) |
| Cambios o límites en la API de Mercado Libre | Medio | Caché de 24 h y enlaces de búsqueda como respaldo |
| Rechazo en revisión del App Store | Medio | Historia 6.4 y revisión temprana de guías |
| Baja retención frente a apps establecidas | Alto | Importar Goodreads, cotización local y widget |
| Conflictos entre agentes trabajando en paralelo | Medio | Carpetas por feature, historias pequeñas y revisión de QA por historia |

### Métricas de éxito

- **Activación:** 60% de usuarios nuevos agregan 5 o más libros en la primera sesión.
- **Retención:** 30% a 7 días y 15% a 30 días.
- **Hábito:** promedio de 3 sesiones de lectura por semana por usuario activo.
- **Diferenciador:** 25% de usuarios abren "Dónde comprarlo" al menos una vez al mes.

Los porcentajes son metas iniciales para revisar tras el primer mes de datos reales.

## 7. Siguientes pasos (handoff BMAD)

El orden de trabajo de los agentes es secuencial en la planeación y paralelo en el desarrollo.

1. **PO valida el PRD** con el checklist de PO y aprueba la versión 1.0.
2. **UX Expert** genera la especificación de front-end y los flujos de las 9 pantallas núcleo.
3. **Arquitecto** produce `docs/architecture.md`: estructura del repo, esquema de Supabase con políticas de seguridad, contratos de edge functions y estándares de código Swift.
4. **PO fragmenta** PRD y arquitectura en archivos por épica dentro de `docs/`.
5. **Scrum Master** redacta historias detalladas una a una, empezando por la 1.1.
6. **Dev y QA** trabajan por historia; varios agentes Dev en paralelo solo en historias de features distintas y sin dependencias.

### Prompt para el UX Expert

Lee `docs/prd.md` y crea la especificación de front-end para una app iOS en SwiftUI: flujos, jerarquía de pantallas, componentes y estados vacíos y de error para las 9 pantallas núcleo, en español.

### Prompt para el Arquitecto

Lee `docs/prd.md` y `docs/front-end-spec.md` y diseña la arquitectura: app iOS SwiftUI + SwiftData offline, backend Supabase (Postgres, Auth con Apple, Storage, Edge Functions), integración con Google Books, Open Library y Mercado Libre. Define el esquema con seguridad a nivel de fila, la estrategia de sincronización y una estructura de carpetas que permita a varios agentes Dev trabajar en paralelo sin conflictos.
