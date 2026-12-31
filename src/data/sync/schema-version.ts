/**
 * Version of the upload protocol this app speaks (the shape of a `sync_push` entry and of the
 * tables it writes). `sync_push` compares it with `app_config.min_supported_version`: an older app
 * gets `app_outdated` and shows the mandatory update screen. Raise it, together with
 * `server_schema_version` in the `sync_push` migration, only when that shape changes in a way old
 * apps cannot follow; then raise `min_supported_version` once the new apps are out.
 */
export const SYNC_SCHEMA_VERSION = 3;

// History:
//   1  Historia 2.4: `user_books` with `status` and `deleted_at`.
//   2  Historia 3.1: `user_books` gains Prestado (`loaned_to`, `loaned_since`). An older app skipped
//      those columns while downloading: with a new version its cursor counts as 0 (pull.ts
//      `readCursor`), so the first download after updating brings every row again with them.
//      `min_supported_version` stays 1: older apps can still upload (they never send Prestado).
//   3  Historia 3.2: Listas (`lists`). `sync_push` dispatches each entry by its `table` and
//      refuses a Lista whose name another live Lista of the Reader has (`duplicate_name`). An older
//      app never sends nor downloads `lists`; with the new version its cursors count as 0 once, so
//      the first download after updating brings every row again. `min_supported_version` stays 1.
