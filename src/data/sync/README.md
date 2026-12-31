Outbox y sincronización entre la base local y Supabase (AD-2, AD-3). Solo este módulo sube.

- `engine.ts`: motor de subida (un solo motor; lotes en orden de `seq`; reintento creciente).
- `push.ts` / `entry.ts`: la RPC `sync_push` y la forma de cada entrada.
- `backoff.ts`, `schema-version.ts`, `app-config.ts`: espera entre reintentos, versión del protocolo
  y `app_config.min_supported_version`.
- `runtime.ts`: arranque para toda la app (disparadores y `account_deleted`).
- `status.ts`: `app_outdated` y el aviso de cuenta borrada.
- `connectivity.ts` / `.web.ts`: red recuperada (solo el navegador lo informa).
