---
title: 'Propuesta de cambio: Descubrir y decisiones de diseño en el PRD'
date: 2026-12-30
status: approved
scope: moderate
trigger: 'Diseño UX finalizado (ux-library-2026-12-29) con la sección Descubrir y decisiones que tocan producto'
---

# Propuesta de cambio: Descubrir y decisiones de diseño

## 1. Resumen

**Qué pasó:** al cerrar el diseño (`ux-designs/ux-library-2026-12-29/`, DESIGN.md y EXPERIENCE.md finales) el fundador resolvió la pregunta abierta P-4: **sí habrá una pestaña Descubrir**, que no existe en el PRD v0.4. El diseño también tomó decisiones que el PRD y las épicas deben reflejar.

**Decisiones del fundador (2026-12-29/30):**
- Descubrir tiene cuatro secciones: (a) novedades de autores seguidos, (b) listas curadas por el fundador ("Listas de Readi"), (c) lo más guardado en Colombia, (d) novedades y eventos de librerías aliadas, sin precios.
- Descubrir se construye en **H3**, junto a Seguir autores; antes, la pestaña muestra un estado "Pronto".
- Las listas curadas y las noticias se administran desde el **panel de Supabase**, sin pantalla de administración.
- "Lo más guardado": un Libro aparece solo si **10 o más Lectores** lo guardaron; se muestran **rangos**, nunca números exactos.
- Navegación: Leyendo · Biblioteca · Agregar (central) · Descubrir · Perfil; **Estadísticas y Metas viven dentro de Leyendo**.
- Nombre de trabajo: **Readi** (existe una marca registrada con ese nombre; revisión legal antes del lanzamiento).

**Tipo:** requisito nuevo del dueño del producto.

## 2. Impacto

| Artefacto | Impacto |
|---|---|
| PRD v0.4 | Nueva §4.8 Descubrir (FR-29 a FR-32), ajustes en FR-19, FR-20, FR-25, NFR-5, §6, §9, §11 (P-4 resuelta), título |
| Arquitectura | Nueva AD-16 (contenido de Descubrir: tablas curadas de solo lectura, conteos agregados con umbral, lectura en línea) y ajustes en AD-1 y AD-5 |
| Épicas | Nueva historia de navegación y design system al inicio de la Épica 2; nueva Épica 11 Descubrir (H3); ajuste de la 7.3 |
| UX | EXPERIENCE.md: cerrar la Open Question 1 con estas decisiones |
| Sprint | Regenerar `sprint-status.yaml` (las historias de la Épica 2 se renumeran; ninguna había empezado) |
| Código | Ninguno todavía |

Ninguna épica queda obsoleta. H1 está terminada; el cambio afecta H2 (navegación) y H3 (Descubrir).

## 3. Enfoque recomendado

**Ajuste directo.** Esfuerzo: +1 historia en la Épica 2 y +4 historias en la nueva Épica 11. Riesgo bajo: la privacidad de "lo más guardado" se controla con el umbral y los rangos; la curaduría por panel evita construir una pantalla de administración.

## 4. Cambios propuestos

### 4.1 PRD v0.4 → v0.5

**Título:** "PRD – Readi (nombre de trabajo): App de biblioteca y lectura (iOS, Android y web)".

**Nueva §4.8 Descubrir** (H3):
- **FR-29 Pestaña Descubrir.** El Lector abre Descubrir desde la barra principal y ve las secciones de FR-25, FR-30, FR-31 y FR-32. Consecuencias: cada sección tiene estado vacío propio; necesita conexión (muestra un aviso sin conexión); antes de H3 la pestaña muestra "Pronto". No hay recomendaciones con IA ni precios.
- **FR-30 Listas de Readi.** El Lector ve listas curadas por el equipo de Readi y agrega cualquiera de sus Libros a Quiero con un toque. Consecuencias: el fundador crea, ordena y publica las listas desde el panel del backend; una lista no publicada no se ve.
- **FR-31 Lo más guardado en Colombia.** El Lector ve los Libros que más Lectores de Colombia tienen en Quiero o Leyendo. Consecuencias: un Libro aparece solo con 10 o más Lectores; se muestran rangos ("Más de 50 Lectores"), nunca números exactos ni quién; se recalcula al menos una vez al día.
- **FR-32 Librerías y eventos.** El Lector ve novedades y eventos de las Librerías de su país (lanzamientos, clubes, ferias), con enlace a la Librería. Consecuencias: sin precios ni descuentos; publicados por el fundador desde el panel; no generan notificaciones (SM-C1).

**FR-25** — agregar: "Las novedades de Autores seguidos también aparecen en Descubrir."
**FR-19 / FR-20** — agregar: "Metas y Estadísticas se ven en la pestaña Leyendo, debajo de la Racha."
**NFR-5** — agregar: "Excepción: los conteos agregados y anónimos de FR-31 (mínimo 10 Lectores, en rangos) no son datos personales."
**§6** — agregar: "La política de privacidad informa el uso de conteos agregados y anónimos en Descubrir."
**§9 H3** — "Live Activity, widget, cita con cámara, autores, avisos y Descubrir — FR-21 a FR-25, FR-29 a FR-32."
**§11 P-4** — "Resuelta (2026-12-30): Descubrir existe con cuatro secciones (FR-25, FR-29 a FR-32)."
**Memlog:** registrar la decisión.

### 4.2 Arquitectura

**Nueva AD-16 — Contenido de Descubrir**
- Tablas `curated_lists`, `curated_list_books` y `store_news` (con `country`, `published_at`, `active`): solo lectura para clientes; las escribe el fundador desde el panel con la clave secret.
- `popular_books` (vista materializada o tabla) por `country`, con `book_id` y `range_label`, calculada por una tarea programada diaria desde `user_books` con umbral de 10 Lectores distintos; nunca expone `user_id` ni conteos exactos.
- Descubrir se lee **en línea** vía `src/data` (no baja a SQLite), igual que el Catálogo; sin conexión muestra el aviso.
**AD-1:** agregar Descubrir a los caminos de red permitidos. **AD-5:** agregar las tablas nuevas como solo lectura para clientes.

### 4.3 Épicas

**Nueva Story 2.1: Navegación principal y design system** (las actuales 2.1 a 2.10 pasan a 2.2 a 2.11)
> Como Lector, quiero moverme entre Leyendo, Biblioteca, Agregar, Descubrir y Perfil con una barra clara, para encontrar todo fácil.
- **Given** la app con sesión y onboarding hecho, **When** se abre, **Then** se ve la barra Leyendo · Biblioteca · Agregar (central, destacado) · Descubrir · Perfil según DESIGN.md (píldora solo en el ícono, nombre debajo).
- **Given** la pantalla ancha (1024 px o más), **When** se abre, **Then** se ve el riel lateral con Agregar arriba.
- **Given** Descubrir antes de H3, **When** el Lector lo abre, **Then** ve el estado "Pronto".
- **Given** las pantallas de la Épica 1, **When** se abren, **Then** usan los tokens, Nunito/Literata y componentes de DESIGN.md, en claro y oscuro.

**Story 7.3** — "pantalla Estadísticas" → "sección Estadísticas en Leyendo, debajo de la Racha".

**Nueva Epic 11: Descubrir (H3)**
- **11.1 Pestaña Descubrir con novedades de autores** — reemplaza el "Pronto"; muestra la sección (a) con los datos de la Épica 9; estados vacío y sin conexión.
- **11.2 Listas de Readi** — tablas curadas (migración + RLS solo lectura), sección (b), detalle de lista, "+ Quiero"; guía del panel en `docs/`.
- **11.3 Lo más guardado en Colombia** — cálculo diario con umbral 10 y rangos, sección (c), pruebas SQL de que nunca expone `user_id` ni números exactos.
- **11.4 Librerías y eventos** — tabla `store_news`, sección (d) sin precios, enlace a la Librería, sin notificaciones.

**Mapa de cobertura:** FR-29 a FR-32 → Épica 11; FR-25 → Épicas 9 y 11.

### 4.4 UX
- EXPERIENCE.md, Open Question 1 → resuelta con las decisiones de §1; agregar la regla de umbral y rangos en Descubrir.

## 5. Entrega
- **Alcance:** moderado.
- **Quién:** agente de producto/arquitectura aplica PRD v0.5, AD-16 y epics.md; `bmad-sprint-planning` regenera el seguimiento; desarrollo sigue con la Épica 2 empezando por la nueva 2.1.
- **Éxito:** PRD, spine, epics y EXPERIENCE coherentes; `sprint-status.yaml` con 54 historias.
