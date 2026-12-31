import type { Migration } from './types';

/**
 * Listas (Historia 3.2): the Reader's `lists`, with the columns every synced table shares (`id`,
 * `user_id`, `created_at`, `client_updated_at`, `field_clock`, `server_seq`, `deleted_at`) and
 * `name`. The id is a UUID v7 chosen by the phone that creates it (src/domain/ids.ts `newListId`).
 * Synced like `user_books` (the outbox, `field_clock`; the server checks it in `sync_apply_list`)
 * and downloaded with its own cursor (`sync_cursors`, `lists`). Deleting a Lista is `deleted_at`
 * (sticky): its Libros (`list_books`, Historia 3.3) stay in the Biblioteca.
 *
 * The same rules as the server's check on `name` are triggers (1 to 60 characters, no spaces at the
 * ends nor doubled). That a name is used once among the Reader's live Listas (without case nor
 * accents) is checked by the repository: SQLite cannot fold accents like the server.
 */
export const migration0006: Migration = {
  version: 6,
  name: 'lists',
  sql: `
    CREATE TABLE lists (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      client_updated_at TEXT NOT NULL,
      field_clock TEXT NOT NULL DEFAULT '{}',
      server_seq INTEGER NOT NULL DEFAULT 0,
      deleted_at TEXT
    );

    CREATE INDEX lists_user_id_deleted_at_idx ON lists (user_id, deleted_at);

    CREATE TRIGGER lists_name_check_insert BEFORE INSERT ON lists
    WHEN length(NEW.name) NOT BETWEEN 1 AND 60
      OR trim(NEW.name) <> NEW.name
      OR instr(NEW.name, '  ') > 0
    BEGIN
      SELECT RAISE(ABORT, 'invalid list name');
    END;

    CREATE TRIGGER lists_name_check_update BEFORE UPDATE OF name ON lists
    WHEN length(NEW.name) NOT BETWEEN 1 AND 60
      OR trim(NEW.name) <> NEW.name
      OR instr(NEW.name, '  ') > 0
    BEGIN
      SELECT RAISE(ABORT, 'invalid list name');
    END;
  `,
};
