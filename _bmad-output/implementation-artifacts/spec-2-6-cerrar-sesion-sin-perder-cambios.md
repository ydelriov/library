---
title: 'Historia 2.6: Cerrar sesión sin perder cambios'
type: 'feature'
created: '2026-12-31'
status: 'in-progress'
baseline_revision: 'ea1ec99c7f6784421fcc8c817a254c0255d13b4c'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-2-4-subir-mis-cambios-al-servidor.md'
deferred: []
---

<intent-contract>

## Intent

**Problem:** "Cerrar sesión" (Historia 1.5/1.6) cierra la sesión sin mirar el outbox: con cambios sin subir se pierden en silencio, y la base local del Lector queda en el teléfono.

**Approach:** Un flujo único de cierre de sesión en `src/data` que: con outbox pendiente y conexión, sube primero (`flushSync` de la 2.4) y luego cierra; con pendientes y sin conexión (o si la subida no logra vaciar el outbox), pide confirmación explícita con el número de cambios que se perderían; sin pendientes, cierra. Al cerrar: `signOut` de Supabase (borra la sesión del almacenamiento seguro), cierra y borra el archivo SQLite del `uid` (y en web la base OPFS), y limpia estados del motor.

## Boundaries & Constraints

**Always:** todos los botones de "Cerrar sesión" (Perfil, onboarding, pestaña bloqueada, "Volver a entrar" de sesión vencida) usan este flujo; confirmación en una Hoja accesible (EXPERIENCE: modal, foco al título, Esc/atrás/«Cerrar») con el texto de EXPERIENCE «Tienes cambios sin subir. Si cierras sesión sin conexión, se perderán.» más el conteo («3 cambios»), acción destructiva «Cerrar sesión y perderlos» y «Cancelar»; cancelar no toca nada; la subida previa tiene tope de tiempo (p. ej. 15 s) y muestra estado «Subiendo tus cambios…»; si la subida termina con pendientes (rechazos o fallo), se pasa a la confirmación; `outbox_dead` no cuenta como pendiente pero se menciona en el conteo si existe («y N cambios que no se pudieron guardar»); borrar la base solo después de que `signOut` tuvo éxito o falló por red (la sesión local se borra igual); una sola ejecución a la vez; en modo solo con conexión no hay outbox: cierra directo; analítica sin PII (`sign_out_with_pending` con conteo cuando se confirma la pérdida).

**Sesión vencida:** "Volver a entrar" usa el mismo flujo, pero como no se puede subir sin sesión, va directo a la confirmación si hay pendientes.

**Never:** borrar la base de otro Lector; borrar la base antes de confirmar; cambios en Postgres.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Pendientes con red | Outbox con N entradas | «Subiendo tus cambios…»; outbox vacío → `signOut`, borra base, va a Entrada | Subida falla o no vacía → Hoja de confirmación con lo que queda |
| Pendientes sin red | Sin conexión | Hoja con conteo; «Cancelar» no toca nada; «Cerrar sesión y perderlos» cierra y borra | — |
| Sin pendientes | Outbox vacío | `signOut`, borra archivo SQLite del `uid` y la sesión guardada; va a Entrada | `signOut` falla por red → sesión local se borra igual y se cierra |
| Sesión vencida | `sync_session` | «Volver a entrar» → si hay pendientes, Hoja de confirmación; si no, cierra | — |
| Solo con conexión | Safari / GitHub Pages | Cierra directo | — |
| Toque doble | Dos toques rápidos | Una sola ejecución | — |
| Reentrar mismo Lector | Tras cerrar | Base nueva; primera bajada trae su Biblioteca (2.5) | — |

</intent-contract>

## Code Map

- `src/features/auth/SignOutButton.tsx` y sus usos (Perfil, onboarding, `TabLockedScreen`), `useSignInAgain` de la 2.4 -- puntos de entrada del cierre.
- `src/data/auth/` y `src/data/supabase/client.ts` -- `signOut` actual y almacenamiento de sesión (`secure-storage.ts` / `.web.ts`).
- `src/data/sync/runtime.ts` (`flushSync`, `retrySync`, `forgetAccount`), `status.ts` -- subida a demanda y estados.
- `src/data/db/session-database.ts` (`deleteSessionDatabase`, `deleteReaderDatabase`, `readOutboxCounts`) -- borrar la base del `uid` en nativo y web.
- `src/data/hooks/use-sync-status.ts`, `connectivity.ts` / `.web.ts` -- pendientes y red.
- `src/ui/` -- no hay Hoja todavía: crear `Sheet.tsx` (modal accesible) según DESIGN/EXPERIENCE.
- `tests/web/web-smoke.test.mjs` -- cerrar sesión con OPFS y `sync_push` simulado.

## Tasks & Acceptance

**Execution:**
- [ ] `src/data/auth/sign-out-flow.ts` + pruebas -- `prepareSignOut()` → `{pending, dead}`; `flushBeforeSignOut(timeoutMs)`; `completeSignOut()` (signOut + borrar base + limpiar estados); candado de una ejecución -- flujo
- [ ] `src/data/hooks/use-sign-out.ts` + prueba -- estado `idle`/`uploading`/`confirm`/`signing-out` para la UI -- hook
- [ ] `src/ui/Sheet.tsx` -- Hoja modal accesible (EXPERIENCE: foco al título, Esc/atrás/«Cerrar», `aria-modal`/`accessibilityViewIsModal`, velo) -- componente
- [ ] `src/features/auth/SignOutButton.tsx` + `useSignInAgain` -- usan el hook y la Hoja de confirmación -- UI
- [ ] `src/i18n/locales/es-CO.json`, `src/data/analytics/events.ts` -- textos y `sign_out_with_pending` -- i18n y analítica
- [ ] `tests/web/web-smoke.test.mjs` -- con OPFS: (a) pendientes con red → sube y cierra; al reentrar, la Biblioteca baja del servidor simulado; (b) pendientes sin red → Hoja con conteo; Cancelar conserva; confirmar borra; (c) sin pendientes → cierra y la base local ya no tiene filas -- navegador

**Acceptance Criteria:**
- Given `npm run lint`, `npm test`, `npm run typecheck`, `npm run test:functions`, `npm run test:web`, when se ejecutan, then pasan.
- Given `EXPO_OFFLINE=1 npx expo export --platform android`, `--platform ios` y `npm run web:build`, when se ejecutan, then compilan.

## Spec Change Log

## Review Triage Log

## Design Notes

El borrado de la base usa `deleteSessionDatabase(uid)` de la 2.4 (drena la cola, cierra y borra el archivo / OPFS). El orden es: subir (si procede) → decidir → `signOut` → borrar base → limpiar estados; así un fallo a mitad nunca deja la base borrada con la sesión viva.

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errores
- `npm test` -- expected: verdes
- `npm run typecheck` -- expected: 0 errores
- `npm run test:functions` -- expected: verdes
- `npm run test:web` -- expected: verdes
- `EXPO_OFFLINE=1 npx expo export --platform android` y `--platform ios`, y `npm run web:build` -- expected: compilan
