import type { Migration } from './types';

/**
 * Prestado (Historia 3.1): `user_books` gains `loaned_to` (who has the Libro, 1 to 100 characters)
 * and `loaned_since` (a calendar date `YYYY-MM-DD`), both set or both null. Synced like the other
 * columns (the outbox and `field_clock`; the server checks them in `sync_apply_user_book`). Rows
 * already here have no Prestado. The name is personal data: never in analytics nor error reports.
 */
export const migration0005: Migration = {
  version: 5,
  name: 'loans',
  sql: `
    ALTER TABLE user_books ADD COLUMN loaned_to TEXT;
    ALTER TABLE user_books ADD COLUMN loaned_since TEXT;
  `,
};
