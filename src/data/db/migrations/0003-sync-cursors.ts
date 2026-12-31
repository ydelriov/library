import type { Migration } from './types';

/**
 * The download (Historia 2.5, AD-3): per synced table, the highest `server_seq` already brought
 * from the server. The next download asks only for rows with a greater `server_seq` (never by
 * `client_updated_at`). Written in the same transaction as the rows it covers, so a failed download
 * never moves it. A table without a row has never been downloaded on this device.
 */
export const migration0003: Migration = {
  version: 3,
  name: 'sync-cursors',
  sql: `
    CREATE TABLE sync_cursors (
      table_name TEXT PRIMARY KEY NOT NULL,
      cursor INTEGER NOT NULL
    );
  `,
};
