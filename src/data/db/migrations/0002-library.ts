import type { Migration } from './types';

/**
 * The Biblioteca (Historia 2.3).
 *
 * - `books`, `authors`, `book_authors`: read-only copy of the Catálogo for the Libros the Reader
 *   keeps (AD-1). Written when a Libro is saved and, from Historia 2.5, by the download; never sent
 *   to the server (the outbox does not list them).
 * - `user_books`: the Reader's Libros, with the columns every synced table shares (`id`, `user_id`,
 *   `created_at`, `client_updated_at`, `field_clock`, `server_seq`, `deleted_at`). One row per
 *   Reader and Libro (`id` = UUID v5 of both, src/domain/ids.ts); the Estado only as a code.
 * - `outbox`: every local write of a synced table, in order (`seq`), with the changed columns frozen
 *   as JSON (AD-2). Historia 2.4 uploads it; `outbox_dead` keeps the entries the server refused for
 *   good, so the rest can go on.
 *
 * Dates are ISO 8601 UTC text; `field_clock` and `columns` are JSON text. `table` is quoted: it is
 * an SQL keyword.
 */
export const migration0002: Migration = {
  version: 2,
  name: 'library',
  sql: `
    CREATE TABLE books (
      id TEXT PRIMARY KEY NOT NULL,
      isbn13 TEXT,
      title TEXT NOT NULL,
      subtitle TEXT,
      publisher TEXT,
      published_year INTEGER,
      page_count INTEGER,
      cover_url TEXT,
      language TEXT,
      server_seq INTEGER NOT NULL DEFAULT 0,
      deleted_at TEXT
    );

    CREATE TABLE authors (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL
    );

    CREATE TABLE book_authors (
      book_id TEXT NOT NULL,
      author_id TEXT NOT NULL,
      position INTEGER NOT NULL CHECK (position >= 0),
      PRIMARY KEY (book_id, author_id)
    );

    CREATE INDEX book_authors_author_id_idx ON book_authors (author_id);

    CREATE TABLE user_books (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      book_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('want', 'own', 'reading', 'read', 'abandoned')),
      created_at TEXT NOT NULL,
      client_updated_at TEXT NOT NULL,
      field_clock TEXT NOT NULL DEFAULT '{}',
      server_seq INTEGER NOT NULL DEFAULT 0,
      deleted_at TEXT,
      UNIQUE (user_id, book_id)
    );

    CREATE INDEX user_books_user_id_deleted_at_idx ON user_books (user_id, deleted_at);

    CREATE TABLE outbox (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      "table" TEXT NOT NULL,
      row_id TEXT NOT NULL,
      op TEXT NOT NULL CHECK (op IN ('upsert', 'delete', 'restore')),
      columns TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE outbox_dead (
      seq INTEGER PRIMARY KEY NOT NULL,
      "table" TEXT NOT NULL,
      row_id TEXT NOT NULL,
      op TEXT NOT NULL CHECK (op IN ('upsert', 'delete', 'restore')),
      columns TEXT NOT NULL,
      created_at TEXT NOT NULL,
      failed_at TEXT NOT NULL,
      error_code TEXT
    );
  `,
};
