/**
 * Version of the upload protocol this app speaks (the shape of a `sync_push` entry and of the
 * tables it writes). `sync_push` compares it with `app_config.min_supported_version`: an older app
 * gets `app_outdated` and shows the mandatory update screen. Raise it, together with
 * `server_schema_version` in the `sync_push` migration, only when that shape changes in a way old
 * apps cannot follow; then raise `min_supported_version` once the new apps are out.
 */
export const SYNC_SCHEMA_VERSION = 2;

// History:
//   1  Historia 2.4: `user_books` with `status` and `deleted_at`.
//   2  Historia 3.1: `user_books` gains Prestado (`loaned_to`, `loaned_since`). An older app skipped
//      those columns while downloading: with a new version its cursor counts as 0 (pull.ts
//      `readCursor`), so the first download after updating brings every row again with them.
//      `min_supported_version` stays 1: older apps can still upload (they never send Prestado).
//   (Historia 3.2 adds `lists` without a new version: the change is additive. Old apps never send
//   nor download `lists`; the new `lists` cursor starts at 0 on its own, so `user_books` is not
//   downloaded again. The server must have the `lists` migration before the app that writes them
//   ships: see docs/setup-google-supabase.md.)
