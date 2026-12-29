---
date: 2026-12-16
verdict: CONCERNS
inputs: [prd v0.3, ARCHITECTURE-SPINE (final), epics.md (final)]
---

# Preparación para implementar — veredicto: CONCERNS

Se puede empezar por la Épica 1. Observaciones abiertas:

1. **Sin diseño UX.** Las historias definen comportamiento, no apariencia ni navegación (incluida P-4, pestaña Descubrir). Hacer `bmad-ux` antes de la Épica 2.
2. **Pruebas en el teléfono vs. TestFlight.** El PRD §9.1 pide publicar cada hito en TestFlight, que exige Apple Developer (USD 99/año); el presupuesto lo difiere hasta abrir a probadores y la Historia 10.5 crea `prod` al final. Decidir al cerrar la Épica 1: firma gratuita con Xcode (reinstalar cada 7 días), APK en Android, o pagar la cuenta.
3. **Extensión de AD-6.** La Historia 5.1 agrega `moderation_status = 'rejected'`; actualizar el spine de arquitectura al implementarla.
4. **Dependencias externas del fundador.** Cuenta personal de Supabase (bloquea la Historia 1.2); cobertura de Google Books para ISBN colombianos (P-2, la mide la Historia 2.1); términos de afiliado de Buscalibre en apps (P-1, antes de activar el código de afiliado).

Nota menor: las claves de historia en `sprint-status.yaml` conservan tildes (p. ej. `1-2-iniciar-sesión-con-google`).
