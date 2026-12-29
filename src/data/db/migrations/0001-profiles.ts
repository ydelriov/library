import type { Migration } from './types';

/**
 * The Reader's profile, as in Supabase `public.profiles`, with the columns every synced table
 * shares (`created_at`, `client_updated_at`, `field_clock`, `server_seq`, `deleted_at`). Dates are
 * ISO 8601 UTC text; `field_clock` is JSON text.
 */
export const migration0001: Migration = {
  version: 1,
  name: 'profiles',
  sql: `
    CREATE TABLE profiles (
      id TEXT PRIMARY KEY NOT NULL,
      country TEXT NOT NULL,
      created_at TEXT NOT NULL,
      client_updated_at TEXT NOT NULL,
      field_clock TEXT NOT NULL DEFAULT '{}',
      server_seq INTEGER NOT NULL DEFAULT 0,
      deleted_at TEXT
    );
  `,
};
