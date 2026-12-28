---
title: 'Propuesta de cambio: versión web para lectores desde H1'
date: 2026-12-28
status: approved
scope: moderate
trigger: 'Decisión del fundador durante la Historia 1.3'
---

# Propuesta de cambio: versión web para lectores

## 1. Resumen del cambio

**Qué pasó:** con las historias 1.1 y 1.2 construidas y la 1.3 en construcción, el fundador decidió que la app también debe existir **como producto web para lectores**, no solo en iPhone y Android.

**Decisiones del fundador (2026-12-28):**
- La web avanza **desde la etapa 1 (H1)**, junto con iPhone y Android.
- En la web el lector hace **lo mismo que en el móvil, salvo lo propio del teléfono**: sin escáner con cámara, widget, Live Activity, cita con cámara ni notificaciones; agrega libros escribiendo el ISBN o buscando.

**Tipo de cambio:** requisito nuevo del dueño del producto (no es un error ni una limitación técnica).

**Evidencia técnica revisada (expo-sqlite 58, documentación incluida en el paquete):**
- `expo-sqlite` funciona en web (wa-sqlite + OPFS), pero exige los encabezados `Cross-Origin-Embedder-Policy: credentialless` y `Cross-Origin-Opener-Policy: same-origin` en el servidor, y Metro debe empaquetar `.wasm`.
- **`withExclusiveTransactionAsync()` no existe en web.** AD-2 lo usa para la cola de escritura única.
- El sistema de archivos que usa en web (AccessHandlePool sobre OPFS) admite **una sola conexión**: dos pestañas abiertas a la vez no pueden usar la misma base.
- `expo-secure-store`, el SDK nativo de Google y `expo-apple-authentication` no funcionan en web.
- El proyecto ya trae `react-native-web` y `react-dom` (venían con la plantilla de la 1.1).

## 2. Análisis de impacto

### Épicas
| Épica | Impacto |
|---|---|
| 1 Cuenta | **Cambia.** Se agregan dos historias: base web y despliegue, e inicio de sesión en web. La 1.5 (base local) debe cubrir web. |
| 2 Agregar libros | Cambia poco: la 2.9 (escáner) en web abre la entrada de ISBN; la cola de escritura (2.2) necesita su variante web. |
| 3, 4, 5, 6, 7 | Sin cambios de alcance; la regla transversal "funciona también en web" aplica. |
| 8 Extras del teléfono | Solo móvil (sin cambios). |
| 9 Autores | 9.3 (avisos) solo móvil. |
| 10 Lanzamiento | 10.2 exporta descargando el archivo en web; 10.5 agrega el despliegue web de producción. |

Ninguna épica queda obsoleta. No hace falta reordenar épicas.

### Historias ya construidas
- **1.1 (hecha):** sigue válida. `app.json` tiene `web.output: "server"`; pasa a `"static"` en la nueva historia de base web.
- **1.2 (hecha):** sigue válida en móvil. En web, Google se hace con el flujo OAuth de Supabase por redirección (nueva historia); `google.ts` necesita su variante `.web.ts` para que el bundle web no cargue el SDK nativo.
- **1.3 (en construcción):** no se interrumpe. Su camino de Android (OAuth + PKCE) es casi el mismo que necesita la web; la nueva historia de login web lo reutiliza.

### Artefactos
- **PRD:** título, visión, NFR-1, NFR-2, NFR-7, FR-1, FR-4, FR-21 a FR-23, FR-25, FR-28, §9.1.
- **Arquitectura:** AD-1/AD-2 (cola de escritura en web), AD-11 (sesión y login en web), AD-12 (despliegue web, sin EAS Update), Stack, Operación, Deferred.
- **Épicas:** regla transversal, historias nuevas 1.4 y 1.5, renumeración de 1.4→1.6 y 1.5→1.7, ajustes en 2.9, 10.2, 10.5.
- **UX:** no existe documento; `bmad-ux` deberá diseñar también para pantallas anchas.
- **Trabajo diferido:** la entrada que proponía quitar `react-native-web` y `react-dom` deja de aplicar.

### Impacto técnico
- Un solo código (Expo + react-native-web), con archivos `.web.ts` solo donde la plataforma difiere (sesión, login, cola de escritura, escáner).
- Hosting web estático en **Cloudflare Pages** (plan gratuito, permite los encabezados COOP/COEP con un archivo `_headers`). Costo: USD 0.
- Cada historia se verifica también en web; como la web corre en este contenedor y en el iPad, el fundador puede **ver la app sin simulador**.

## 3. Enfoque recomendado

**Ajuste directo** (agregar y modificar historias dentro del plan). No hace falta deshacer trabajo ni recortar el MVP.

- **Esfuerzo:** +2 historias en la Épica 1, y entre 15% y 25% más por historia de UI para verificar en web.
- **Riesgos:**
  - Alto: cola de escritura y base local en web (sin transacción exclusiva, una sola pestaña). Se mitiga probándolo temprano, en la nueva Historia 1.4.
  - Medio: encabezados COOP/COEP pueden romper recursos de terceros (portadas de Google Books, PostHog). Se verifica en la 1.4.
  - Bajo: sin conexión en web es "mejor esfuerzo": requiere haber abierto la app antes en ese navegador.
- **Calendario:** H1 se alarga en esas dos historias.

## 4. Cambios propuestos

### 4.1 PRD (v0.3 → v0.4)

**Título y visión**
- ANTES: "PRD – App de biblioteca y lectura (iOS y Android)"; "Una app móvil para iPhone y Android…"
- DESPUÉS: "PRD – App de biblioteca y lectura (iOS, Android y web)"; "Una app para iPhone, Android y navegador web…"

**NFR-1 Plataforma**
- ANTES: "iPhone y Android desde el lanzamiento, con un solo código. Versiones mínimas: las que soporte Expo SDK 58."
- DESPUÉS: "iPhone, Android y web desde el lanzamiento, con un solo código. Versiones mínimas: las que soporte Expo SDK 58; en web, las dos últimas versiones de Safari, Chrome, Edge y Firefox, en escritorio y en el navegador del teléfono."

**NFR-2 Sin conexión** — agregar: "En web, el uso sin conexión requiere haber abierto la app antes en ese navegador, y se usa en una sola pestaña a la vez; una segunda pestaña muestra un aviso."

**NFR-7 Accesibilidad** — agregar: "En web, todos los flujos de UJ-1 a UJ-3 se pueden hacer solo con teclado y con lectores de pantalla."

**FR-1** — ANTES: "…con Apple o con Google, en iPhone y en Android." DESPUÉS: "…con Apple o con Google, en iPhone, Android y web."

**FR-4 Escanear ISBN** — agregar: "Solo en iPhone y Android. En web, el botón "+" abre la entrada de ISBN escrito y la búsqueda (FR-5)."

**FR-21, FR-22, FR-23, FR-25** — agregar a cada una: "Solo en iPhone y Android." (FR-21 sigue siendo solo iPhone.)

**FR-28 Exportar** — ANTES: "El archivo se comparte con la hoja de compartir del sistema." DESPUÉS: "En iPhone y Android el archivo se comparte con la hoja de compartir del sistema; en web se descarga."

**§9.1** — ANTES: "Cada hito se publica en TestFlight y el fundador lo usa a diario…" DESPUÉS: "Cada hito se publica en TestFlight o en un build interno de Android, y en una URL web de vista previa; el fundador lo usa a diario…"

**Memlog:** registrar la decisión con fecha y razón.

### 4.2 Arquitectura (spine)

**AD-2 — cola de escritura**
- ANTES: "Hay una sola cola de escritura serializada en `src/data/db` (`withExclusiveTransactionAsync`)."
- DESPUÉS: "Hay una sola cola de escritura serializada en `src/data/db`. En iPhone y Android usa `withExclusiveTransactionAsync`; en web, que no lo tiene, una cola en memoria serializa las escrituras y cada una corre en `withTransactionAsync`. Las features no ven la diferencia."

**AD-11 — autenticación y sesión**
- Agregar: "En web, Google y Apple usan el flujo OAuth de Supabase con PKCE y redirección a la misma URL web; no hay SDK nativo ni `apple-token-exchange` (solo aplica a iPhone). La sesión de Supabase se guarda en `localStorage` del navegador. La base local de cada usuario vive en OPFS, nombrada por `uid`."
- Agregar: "Web usa una sola pestaña activa: si otra pestaña ya tiene la base abierta, la nueva muestra un aviso y no escribe."

**AD-12 — release**
- Agregar: "La web se publica como sitio estático (`expo export -p web`, `web.output: "static"`) en Cloudflare Pages, con los encabezados `Cross-Origin-Embedder-Policy: credentialless` y `Cross-Origin-Opener-Policy: same-origin`. La web siempre sirve la última versión; `min_supported_version` aplica solo a iPhone y Android."

**Convenciones** — agregar fila: "Diferencias por plataforma: solo en archivos `*.web.ts`/`*.native.ts` dentro de `src/data` (y `src/ui` si es visual); nunca `Platform.OS` repartido por las features."

**Stack** — agregar: `react-native-web` y `react-dom` (ya instalados), Cloudflare Pages (plan gratuito).

**Operación** — agregar filas: "Web: proyectos de Cloudflare Pages `dev` (vista previa por rama) y `prod`; URLs web registradas en las Redirect URLs de Supabase y en el Services ID de Apple."

**Deferred** — agregar: "Notificaciones web (push) y PWA instalable: después del MVP."

### 4.3 Épicas e historias

**Regla transversal (en el Resumen de epics.md):** "Toda historia funciona en iPhone, Android y web, salvo las marcadas como solo móvil (2.9, 8.1, 8.2, 8.3, 9.3). Cada historia con UI se verifica también en web."

**Nueva Historia 1.4: Versión web base y despliegue**
> Como Lector, quiero abrir la app en el navegador, para usar mi Biblioteca también en el computador.
- **Given** el proyecto, **When** se ejecuta `npx expo export -p web`, **Then** genera un sitio estático (`web.output: "static"`) con la bienvenida y la entrada, y Metro empaqueta `.wasm`.
- **Given** el sitio en Cloudflare Pages (o el servidor de desarrollo), **When** se abre, **Then** responde con COOP `same-origin` y COEP `credentialless`, y `crossOriginIsolated` es verdadero.
- **Given** la web, **When** la sesión de Supabase se guarda, **Then** usa `localStorage` mediante el adaptador `.web.ts`, sin cargar `expo-secure-store`.
- **Given** la web, **When** se carga, **Then** no importa los SDK nativos de Google ni Apple; el botón de Google queda deshabilitado con un mensaje hasta la Historia 1.5.
- **Given** una pantalla ancha, **When** se ve la entrada, **Then** el contenido queda centrado con ancho máximo legible y se puede usar solo con teclado.
- **Given** la rama de trabajo, **When** se publica, **Then** existe una URL de vista previa documentada en `docs/`.

**Nueva Historia 1.5: Iniciar sesión en la web con Google y Apple**
> Como Lector en el navegador, quiero entrar con Google o Apple, para ver la misma Biblioteca que en mi teléfono.
- **Given** la web, **When** toca "Continuar con Google" o "Continuar con Apple", **Then** se usa `signInWithOAuth` con PKCE y redirección a la URL web, y al volver se canjea el código por la sesión.
- **Given** el mismo usuario que entró en el teléfono, **When** entra en web con la misma cuenta, **Then** obtiene el mismo `uid`.
- **Given** el Lector cancela o falla la red, **When** vuelve, **Then** se comporta como en la 1.2 (silencio al cancelar, reintentar en error de red).
- **Given** la web, **When** se cierra sesión, **Then** se borra la sesión del navegador y vuelve a la entrada.
- **Given** la guía de `docs/`, **When** el fundador la sigue, **Then** sabe registrar las URLs web en Supabase, Google y el Services ID de Apple.

**Renumeración:** la actual 1.4 (Onboarding) pasa a **1.6** y la 1.5 (Base local) pasa a **1.7**.

**Historia 1.7 (antes 1.5): Base local por Lector** — agregar criterios:
- **Given** la web, **When** se abre la base, **Then** usa un archivo por `uid` en OPFS y las mismas migraciones.
- **Given** la web con otra pestaña ya abierta, **When** se abre una segunda pestaña, **Then** muestra un aviso de "la app ya está abierta en otra pestaña" y no escribe.

**Historia 2.2** — agregar: "**Given** la web, **When** se guarda un Libro, **Then** la cola usa la variante web (cola en memoria + `withTransactionAsync`) con el mismo resultado; las pruebas del motor corren para ambas variantes."

**Historia 2.9 Escanear** — agregar: "Solo iPhone y Android. **Given** la web, **When** el Lector toca "+", **Then** se abre la entrada de ISBN escrito y la búsqueda."

**Historias 8.1, 8.2, 8.3, 9.3** — agregar al título "(solo móvil)".

**Historia 10.2 Exportar** — agregar: "**Given** la web, **When** el archivo está listo, **Then** se descarga con el nombre `biblioteca-<fecha>.csv`."

**Historia 10.5 Lanzamiento** — agregar: "**Given** el proyecto de Cloudflare Pages `prod` con dominio propio, **When** se publica, **Then** sirve la versión de producción con los encabezados COOP/COEP y su URL está en las Redirect URLs de Supabase y del Services ID de Apple."

**Mapa de cobertura:** FR-1 agrega "Épica 1 (1.5: web)".

**sprint-status.yaml:** regenerar; las claves de las historias 1.4 a 1.7 cambian (ninguna había empezado).

**deferred-work.md:** la entrada de poda de dependencias ya no debe quitar `react-native-web` ni `react-dom`.

## 5. Entrega

- **Alcance:** moderado (reorganización del backlog, sin replantear el producto).
- **Quién:** el agente de producto/arquitectura actualiza PRD, spine y epics.md; `bmad-sprint-planning` regenera el seguimiento; el agente de desarrollo construye 1.4 y 1.5 después de cerrar la 1.3.
- **Criterios de éxito:**
  - PRD v0.4, spine y epics.md actualizados y coherentes entre sí.
  - `sprint-status.yaml` con 49 historias.
  - La 1.4 deja una URL web de vista previa que el fundador abre desde el iPad, con `crossOriginIsolated` verdadero.
