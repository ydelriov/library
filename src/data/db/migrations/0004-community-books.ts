import type { Migration } from './types';

/**
 * Libros created by hand (Historia 2.9).
 *
 * - `books` gains `moderation_status` and `created_by` (the Ficha says «Solo tú ves este Libro
 *   hasta que lo revisemos.» while the Reader's own community Libro is pending; the download and
 *   `book-submit` fill them) and `local_cover_uri`: the photo the Reader chose, compressed (JPEG,
 *   ≤ 1024 px), as a `data:` URI kept on the device (shown at once and while offline; uploaded to
 *   the `covers` bucket through the outbox).
 * - `outbox` and `outbox_dead` accept two more operations: `submit` (table `books`: the Libro goes to
 *   `book-submit` before any `user_books` entry that references it) and `upload` (table `covers`:
 *   its photo, after the submit). SQLite cannot change a CHECK, so both tables are rebuilt with
 *   their rows and the outbox keeps its `seq` counter (`sqlite_sequence`): a `seq` is never reused.
 */
export const migration0004: Migration = {
  version: 4,
  name: 'community-books',
  sql: `
    ALTER TABLE books ADD COLUMN moderation_status TEXT;
    ALTER TABLE books ADD COLUMN created_by TEXT;
    ALTER TABLE books ADD COLUMN local_cover_uri TEXT;
    ALTER TABLE books ADD COLUMN submit_state TEXT CHECK (submit_state IN ('in_review', 'rejected'));

    CREATE TABLE outbox_next (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      "table" TEXT NOT NULL,
      row_id TEXT NOT NULL,
      op TEXT NOT NULL CHECK (op IN ('upsert', 'delete', 'restore', 'submit', 'upload')),
      columns TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    INSERT INTO outbox_next (seq, "table", row_id, op, columns, created_at)
      SELECT seq, "table", row_id, op, columns, created_at FROM outbox ORDER BY seq;
    DELETE FROM sqlite_sequence WHERE name = 'outbox_next';
    INSERT INTO sqlite_sequence (name, seq) VALUES ('outbox_next', max(
      coalesce((SELECT seq FROM sqlite_sequence WHERE name = 'outbox'), 0),
      coalesce((SELECT max(seq) FROM outbox), 0),
      coalesce((SELECT max(seq) FROM outbox_dead), 0)
    ));
    DROP TABLE outbox;
    ALTER TABLE outbox_next RENAME TO outbox;

    CREATE TABLE outbox_dead_next (
      seq INTEGER PRIMARY KEY NOT NULL,
      "table" TEXT NOT NULL,
      row_id TEXT NOT NULL,
      op TEXT NOT NULL CHECK (op IN ('upsert', 'delete', 'restore', 'submit', 'upload')),
      columns TEXT NOT NULL,
      created_at TEXT NOT NULL,
      failed_at TEXT NOT NULL,
      error_code TEXT
    );
    INSERT INTO outbox_dead_next SELECT seq, "table", row_id, op, columns, created_at, failed_at, error_code
      FROM outbox_dead;
    DROP TABLE outbox_dead;
    ALTER TABLE outbox_dead_next RENAME TO outbox_dead;

    CREATE INDEX outbox_table_row_id_idx ON outbox ("table", row_id);
    CREATE INDEX outbox_dead_table_row_id_idx ON outbox_dead ("table", row_id);
  `,
};
