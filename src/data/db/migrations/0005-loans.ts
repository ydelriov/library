import type { Migration } from './types';

/**
 * Prestado (Historia 3.1): `user_books` gains `loaned_to` (who has the Libro, 1 to 100 characters)
 * and `loaned_since` (a calendar date `YYYY-MM-DD`), both set or both null. Synced like the other
 * columns (the outbox and `field_clock`; the server checks them in `sync_apply_user_book`). Rows
 * already here have no Prestado. The name is personal data: never in analytics nor error reports.
 *
 * SQLite adds a CHECK only by rebuilding the table, so the same rules as the server's constraints
 * (`user_books_loan_pair`, `user_books_loaned_to_length`) are triggers: a half pair, an empty or
 * longer name, or spaces at the ends or doubled, abort the write.
 */
export const migration0005: Migration = {
  version: 5,
  name: 'loans',
  sql: `
    ALTER TABLE user_books ADD COLUMN loaned_to TEXT;
    ALTER TABLE user_books ADD COLUMN loaned_since TEXT;

    CREATE TRIGGER user_books_loan_check_insert BEFORE INSERT ON user_books
    WHEN (NEW.loaned_to IS NULL) <> (NEW.loaned_since IS NULL)
      OR (NEW.loaned_to IS NOT NULL AND (
        length(NEW.loaned_to) NOT BETWEEN 1 AND 100
        OR trim(NEW.loaned_to) <> NEW.loaned_to
        OR instr(NEW.loaned_to, '  ') > 0))
    BEGIN
      SELECT RAISE(ABORT, 'invalid loan');
    END;

    CREATE TRIGGER user_books_loan_check_update BEFORE UPDATE OF loaned_to, loaned_since ON user_books
    WHEN (NEW.loaned_to IS NULL) <> (NEW.loaned_since IS NULL)
      OR (NEW.loaned_to IS NOT NULL AND (
        length(NEW.loaned_to) NOT BETWEEN 1 AND 100
        OR trim(NEW.loaned_to) <> NEW.loaned_to
        OR instr(NEW.loaned_to, '  ') > 0))
    BEGIN
      SELECT RAISE(ABORT, 'invalid loan');
    END;
  `,
};
