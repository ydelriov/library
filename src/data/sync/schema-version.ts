/**
 * Version of the upload protocol this app speaks (the shape of a `sync_push` entry and of the
 * tables it writes). `sync_push` compares it with `app_config.min_supported_version`: an older app
 * gets `app_outdated` and shows the mandatory update screen. Raise it, together with
 * `server_schema_version` in the `sync_push` migration, only when that shape changes in a way old
 * apps cannot follow; then raise `min_supported_version` once the new apps are out.
 */
export const SYNC_SCHEMA_VERSION = 1;
