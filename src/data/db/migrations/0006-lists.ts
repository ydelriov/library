import type { Migration } from './types';

/**
 * Listas (Historia 3.2): the Reader's `lists`, with the columns every synced table shares (`id`,
 * `user_id`, `created_at`, `client_updated_at`, `field_clock`, `server_seq`, `deleted_at`) and
 * `name`. The id is a UUID v7 chosen by the phone that creates it (src/domain/ids.ts `newListId`).
 * Synced like `user_books` (the outbox, `field_clock`; the server checks it in `sync_apply_list`)
 * and downloaded with its own cursor (`sync_cursors`, `lists`). Deleting a Lista is `deleted_at`
 * (sticky): its Libros (`list_books`, Historia 3.3) stay in the Biblioteca.
 *
 * Triggers keep the parts of the server's `list_name_is_clean` that SQLite can check: 1 to 60
 * characters, no space at the ends nor doubled, none of the other characters the app treats as
 * spaces (tab, line breaks, U+0085, U+2028, U+2029). The NFC form is not checked here: the
 * repository writes names cleaned in JavaScript (src/domain/list.ts `cleanListName`) and the
 * download takes only names already clean. That a name is used once among the Reader's live
 * Listas (without case nor accents) is checked by the repository, like the server's unique index.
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
      OR trim(NEW.name, ' ') <> NEW.name
      OR instr(NEW.name, '  ') > 0
      OR instr(NEW.name, char(9)) > 0 OR instr(NEW.name, char(10)) > 0 OR instr(NEW.name, char(11)) > 0
      OR instr(NEW.name, char(12)) > 0 OR instr(NEW.name, char(13)) > 0 OR instr(NEW.name, char(133)) > 0
      OR instr(NEW.name, char(8232)) > 0 OR instr(NEW.name, char(8233)) > 0
    BEGIN
      SELECT RAISE(ABORT, 'invalid list name');
    END;

    CREATE TRIGGER lists_name_check_update BEFORE UPDATE OF name ON lists
    WHEN length(NEW.name) NOT BETWEEN 1 AND 60
      OR trim(NEW.name, ' ') <> NEW.name
      OR instr(NEW.name, '  ') > 0
      OR instr(NEW.name, char(9)) > 0 OR instr(NEW.name, char(10)) > 0 OR instr(NEW.name, char(11)) > 0
      OR instr(NEW.name, char(12)) > 0 OR instr(NEW.name, char(13)) > 0 OR instr(NEW.name, char(133)) > 0
      OR instr(NEW.name, char(8232)) > 0 OR instr(NEW.name, char(8233)) > 0
    BEGIN
      SELECT RAISE(ABORT, 'invalid list name');
    END;
  `,
};
