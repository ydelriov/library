Outbox y sincronización entre la base local y Supabase (AD-2, AD-3). Solo este módulo sube y baja.

- `engine.ts`: motor (un solo motor; sube en lotes en orden de `seq` y luego baja; reintento creciente).
- `pull.ts`: bajada de `user_books` por `server_seq` > cursor (`sync_cursors`), con los Libros que
  referencian; no pisa columnas con outbox pendiente ni escribe outbox. Las filas ilegibles se saltan;
  el cursor guarda `SYNC_SCHEMA_VERSION` y vuelve a 0 cuando cambia, para traerlas con la app nueva.
- `push.ts` / `entry.ts`: la RPC `sync_push` y la forma de cada entrada.
- `backoff.ts`, `schema-version.ts`, `app-config.ts`: espera entre reintentos, versión del protocolo
  y `app_config.min_supported_version`.
- `runtime.ts`: arranque para toda la app (disparadores y `account_deleted`).
- `status.ts`: `app_outdated`, sesión vencida, primera bajada por Lector y el aviso de cuenta borrada.
- `connectivity.ts` / `.web.ts`: red recuperada (solo el navegador lo informa).
