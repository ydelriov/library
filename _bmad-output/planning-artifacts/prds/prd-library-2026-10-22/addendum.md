---
title: "Addendum técnico – App de biblioteca y lectura (iOS)"
updated: 2026-12-15
---

# Addendum técnico

Decisiones y preferencias técnicas que vienen del PRD 0.1. No son requisitos: son el punto de partida para `bmad-architecture`, que puede cambiarlas con razones.

## Decisión central

App iOS nativa en SwiftUI con Supabase como backend desde el día uno, para soportar Catálogo comunitario, sincronización entre dispositivos y una futura versión Android sin migrar datos.

## Preferencias por área

| Área | Preferencia | Nota |
| --- | --- | --- |
| Repositorio | Monorepo: `ios/`, `supabase/` (migraciones y edge functions) | Los documentos de BMAD viven en `_bmad-output/` |
| App | Swift 5.9+, SwiftUI, MVVM con capas Feature / Domain / Data | Una carpeta por feature para que varios agentes trabajen sin conflictos |
| Persistencia local | SwiftData como caché offline | NFR-2 |
| Backend | Supabase: Postgres, Auth (Apple), Storage (portadas), Edge Functions | Seguridad a nivel de fila en todas las tablas (NFR-5) |
| Catálogo | Google Books API y Open Library, más tabla propia de Libros comunitarios | Consultas por una edge function con caché |
| Moderación | Panel de Supabase o vista interna sobre la tabla de Libros comunitarios | FR-7, FR-8 |
| Librerías | Tabla de Librerías por país con plantilla de URL de búsqueda y parámetros de afiliado | FR-14: cambia sin publicar versión |
| Escáner y OCR | VisionKit `DataScannerViewController` | FR-4, FR-23 |
| Extras iOS | ActivityKit (Live Activity), WidgetKit | FR-21, FR-22 |
| Analítica | TelemetryDeck o PostHog, sin datos personales | Necesaria para SM-1 a SM-5; decidir en arquitectura |
| Testing | XCTest para dominio y datos; pruebas de UI en UJ-1 a UJ-3; pruebas SQL de políticas de seguridad | |
| CI/CD | Xcode Cloud o GitHub Actions + TestFlight | |

## Modelo de datos inicial

`profiles`, `books` (Catálogo: externos cacheados + comunitarios con estado de moderación), `authors`, `book_authors`, `user_books` (Estado, calificación, reseña, Prestado), `lists`, `list_books`, `reading_sessions`, `notes`, `quotes`, `author_follows`, `goals`, `stores` (Librerías por país), `reports` (reportes de Libros comunitarios), `consents` (aceptación de política, FR-3).

## Puntos que la arquitectura debe resolver

- Reglas de conflicto de sincronización (NFR-2). Sugerencia: las Sesiones de lectura solo se agregan, nunca se editan en conflicto; para Estado y progreso, gana el cambio más reciente por campo.
- Cómo sobrevive una Sesión de lectura a cierre de app y reinicio (FR-15): guardar la hora de inicio, no un contador.
- Revocación del token de Sign in with Apple al borrar la cuenta (FR-2).
- Límites de Live Activity (FR-21).

## Descartado

- Precios de Mercado Libre vía API: fuera del MVP. Su API de búsqueda podría no estar disponible para apps de terceros (sin confirmar con fuente oficial).
