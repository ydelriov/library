import type { CatalogBook } from '@/domain/catalog';
import { appError, err, ok, type Result } from '@/domain/result';
import type { UserBook } from '@/domain/user-book';

import { userBookFromRow } from '../db/case';
import type { Database, SqlValue } from '../db/database';
import { pendingColumns } from '../db/outbox';
import type { createWriteQueue, WriteTransaction } from '../db/write-queue-core';
import { authorsOf } from '../repositories/user-book-repository.online';
import { copyCatalogBook } from '../repositories/user-book-repository';
import { getSupabase } from '../supabase/client';
import { isNetworkFailure, REMOTE_READ_TIMEOUT_MS } from '../supabase/network';
import { isSessionError } from './push';

type EnqueueWrite = ReturnType<typeof createWriteQueue>['enqueueWrite'];
type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;

/** `user_books` rows per request of the download. */
export const PULL_PAGE_SIZE = 100;

/** The download's name for `user_books` in `sync_cursors`. */
export const USER_BOOKS_CURSOR = 'user_books';

/** Columns of `user_books` the download asks for (the server's row as it is). */
export const PULL_USER_BOOK_COLUMNS =
  'id, user_id, book_id, status, created_at, client_updated_at, field_clock, server_seq, deleted_at';

/** A Libro of the Catálogo with its authors in order (RLS: only Libros the Reader may read). */
export const PULL_BOOK_COLUMNS =
  'id, isbn13, title, subtitle, publisher, published_year, page_count, cover_url, language, book_authors(position, authors(name))';

/**
 * Where the download reads from: the server (RLS) or, in tests, a fake. Both answer raw rows as
 * PostgREST sends them; errors are `sync_network`, `sync_session` or `sync_unknown`.
 */
export interface PullSource {
  /** The Reader's `user_books` with `server_seq` > `after`, in `server_seq` order, at most `limit`. */
  fetchUserBooks(userId: string, after: number, limit: number): Promise<Result<unknown[]>>;
  /** The Libros with these ids, each with `book_authors(position, authors(name))`. */
  fetchBooks(ids: string[]): Promise<Result<unknown[]>>;
}

/** A read against Supabase with a timeout, sorted into the sync error codes. */
async function remoteRows(
  query: (signal: AbortSignal) => PromiseLike<{ data: unknown; error: unknown; status: number }>,
): Promise<Result<unknown[]>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REMOTE_READ_TIMEOUT_MS);
  try {
    const { data, error, status } = await query(controller.signal);
    if (error) {
      if (status === 0) return err(appError('sync_network', error));
      return err(appError(isSessionError(status, error) ? 'sync_session' : 'sync_unknown', error));
    }
    if (!Array.isArray(data)) return err(appError('sync_unknown', new Error('Unexpected answer')));
    return ok(data);
  } catch (cause) {
    return err(appError(isNetworkFailure(cause) ? 'sync_network' : 'sync_unknown', cause));
  } finally {
    clearTimeout(timer);
  }
}

/** The download over Supabase (PostgREST with RLS: only the Reader's rows and readable Libros). */
export const supabasePullSource: PullSource = {
  fetchUserBooks(userId, after, limit) {
    const supabase = getSupabase();
    if (!supabase) return Promise.resolve(err(appError('sync_unknown', new Error('Supabase is not configured'))));
    return remoteRows((signal) =>
      supabase
        .from('user_books')
        .select(PULL_USER_BOOK_COLUMNS)
        .eq('user_id', userId)
        .gt('server_seq', after)
        .order('server_seq', { ascending: true })
        .limit(limit)
        .abortSignal(signal),
    );
  },
  fetchBooks(ids) {
    const supabase = getSupabase();
    if (!supabase) return Promise.resolve(err(appError('sync_unknown', new Error('Supabase is not configured'))));
    return remoteRows((signal) => supabase.from('books').select(PULL_BOOK_COLUMNS).in('id', ids).abortSignal(signal));
  },
};

/** ISO 8601 UTC with milliseconds, as the phone writes it; the value as it came when unreadable. */
function isoTime(value: string): string {
  const time = Date.parse(value);
  return Number.isNaN(time) ? value : new Date(time).toISOString();
}

function normalizeId(id: string): string {
  return id.trim().toLowerCase();
}

/** A server row of `user_books`, checked and with its times in the phone's format. Null if invalid. */
function serverUserBook(row: unknown): UserBook | null {
  if (!isObject(row)) return null;
  const userBook = userBookFromRow(row);
  if (!userBook) return null;
  return {
    ...userBook,
    id: normalizeId(userBook.id),
    userId: normalizeId(userBook.userId),
    bookId: normalizeId(userBook.bookId),
    createdAt: isoTime(userBook.createdAt),
    clientUpdatedAt: isoTime(userBook.clientUpdatedAt),
    deletedAt: userBook.deletedAt === null ? null : isoTime(userBook.deletedAt),
  };
}

/** A Libro of the server's Catálogo as the local copy keeps it. Null if invalid. */
function serverBook(row: unknown): CatalogBook | null {
  if (!isObject(row) || typeof row.id !== 'string' || typeof row.title !== 'string') return null;
  const text = (value: unknown) => (typeof value === 'string' ? value : null);
  const integer = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) ? value : null);
  const cover = text(row.cover_url);
  return {
    id: normalizeId(row.id),
    isbn13: text(row.isbn13),
    title: row.title,
    subtitle: text(row.subtitle),
    authors: authorsOf(row),
    publisher: text(row.publisher),
    publishedYear: integer(row.published_year),
    pageCount: integer(row.page_count),
    coverUrl: cover && cover.startsWith('https://') ? cover : null,
    language: text(row.language),
  };
}

/** The `user_books` cursor on this device, or null when it was never downloaded here. */
export async function readCursor(db: Database, table: string = USER_BOOKS_CURSOR): Promise<number | null> {
  const row = await db.getFirstAsync<{ cursor: number }>('SELECT cursor FROM sync_cursors WHERE table_name = ?', [
    table,
  ]);
  return row ? Number(row.cursor) : null;
}

async function writeCursor(db: Database, table: string, cursor: number): Promise<void> {
  await db.runAsync(
    `INSERT INTO sync_cursors (table_name, cursor) VALUES (?, ?)
     ON CONFLICT (table_name) DO UPDATE SET cursor = max(cursor, excluded.cursor)`,
    [table, cursor],
  );
}

/** Of these Libros, the ones without a local copy, or whose copy has no authors. */
async function missingBooks(db: Database, ids: string[]): Promise<string[]> {
  const missing: string[] = [];
  for (const id of ids) {
    const row = await db.getFirstAsync<{ book: number; authors: number }>(
      `SELECT (SELECT count(*) FROM books WHERE id = ?) AS book,
              (SELECT count(*) FROM book_authors WHERE book_id = ?) AS authors`,
      [id, id],
    );
    if (!row || Number(row.book) === 0 || Number(row.authors) === 0) missing.push(id);
  }
  return missing;
}

/** Columns of `user_books` the download writes (the server's value unless pending here). */
const MERGED_COLUMNS = ['status', 'deleted_at', 'book_id', 'created_at'] as const;

function parseClock(value: unknown): Record<string, string> {
  if (typeof value !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(value);
    return isObject(parsed) && !Array.isArray(parsed)
      ? Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
      : {};
  } catch {
    return {};
  }
}

function columnValue(row: UserBook, name: (typeof MERGED_COLUMNS)[number]): SqlValue {
  switch (name) {
    case 'status':
      return row.status;
    case 'deleted_at':
      return row.deletedAt;
    case 'book_id':
      return row.bookId;
    case 'created_at':
      return row.createdAt;
  }
}

/**
 * Merges one server row into the local database (Design Notes of Historia 2.5): a new row takes
 * everything from the server; an existing one takes each column (`status`, `deleted_at`, `book_id`,
 * `created_at`) and its clock from the server unless the outbox still holds a change of it here —
 * that one stays and the upload settles it by LWW. So a remote `deleted_at` applies unless a
 * `restore` (or a delete) waits here. `server_seq` is always the server's. Never writes the outbox.
 */
async function mergeUserBook(tx: WriteTransaction, row: UserBook): Promise<void> {
  const existing = await tx.db.getFirstAsync<{ field_clock: string }>('SELECT field_clock FROM user_books WHERE id = ?', [
    row.id,
  ]);
  if (!existing) {
    await tx.db.runAsync(
      `INSERT INTO user_books
         (id, user_id, book_id, status, created_at, client_updated_at, field_clock, server_seq, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.id,
        row.userId,
        row.bookId,
        row.status,
        row.createdAt,
        row.clientUpdatedAt,
        JSON.stringify(row.fieldClock),
        row.serverSeq,
        row.deletedAt,
      ],
    );
    return;
  }
  const pending = await pendingColumns(tx.db, 'user_books', row.id);
  const applied = MERGED_COLUMNS.filter((name) => !pending.has(name));
  const clock = parseClock(existing.field_clock);
  for (const name of applied) {
    const serverClock = row.fieldClock[name];
    if (serverClock) clock[name] = serverClock;
  }
  const sets = applied.map((name) => `${name} = ?`);
  const values = applied.map((name) => columnValue(row, name));
  // With nothing pending here, the row is the server's as a whole.
  if (pending.size === 0) {
    sets.push('client_updated_at = ?');
    values.push(row.clientUpdatedAt);
  }
  await tx.db.runAsync(
    `UPDATE user_books SET ${[...sets, 'field_clock = ?', 'server_seq = ?'].join(', ')} WHERE id = ?`,
    [...values, JSON.stringify(clock), row.serverSeq, row.id],
  );
}

export interface PullOptions {
  db: Database;
  userId: string;
  enqueueWrite: EnqueueWrite;
  source?: PullSource;
  pageSize?: number;
  /** Told once the cursor is read: null when this device never downloaded before. */
  onCursorRead?: (cursor: number | null) => void;
}

export interface PullOutcome {
  /** Rows of `user_books` merged into the local database. */
  pulled: number;
}

/** Local failures (the database) as the engine reports them. */
function localError(cause: unknown): Result<never> {
  return err(appError('db_unavailable', cause));
}

/**
 * The download of `user_books` (AD-3, Historia 2.5): asks the server for the Reader's rows with a
 * `server_seq` greater than this device's cursor, a page at a time in `server_seq` order, brings
 * the Libros (with authors) those rows reference and are not on the device yet, and in one
 * transaction of the write queue merges the rows (see mergeUserBook), copies the Libros and moves
 * the cursor to the page's highest `server_seq`. A failure leaves what earlier pages committed and
 * the cursor where it was, so the next download goes on from there. Repeats until a page comes back
 * short. The `user_books` and `books` listeners hear about every page that changed something.
 *
 * Never throws. Errors: `sync_network`, `sync_session`, `sync_unknown` (from the server) and
 * `db_unavailable` (the local database).
 */
export async function pullUserBooks(options: PullOptions): Promise<Result<PullOutcome>> {
  const { db, enqueueWrite, source = supabasePullSource, pageSize = PULL_PAGE_SIZE, onCursorRead } = options;
  const userId = normalizeId(options.userId);

  const read = await enqueueWrite(db, (tx) => readCursor(tx.db));
  if (!read.ok) return localError(read.error.cause);
  onCursorRead?.(read.value);
  let cursor = read.value ?? 0;
  const firstTime = read.value === null;
  let pulled = 0;

  for (;;) {
    const page = await source.fetchUserBooks(userId, cursor, pageSize);
    if (!page.ok) return page;
    const rows = page.value;
    const valid = rows.map(serverUserBook).filter((row): row is UserBook => row !== null && row.userId === userId);
    // The page's highest server_seq, also from rows skipped as invalid: they are never asked again.
    const highest = rows.reduce<number>((max, row) => {
      const seq = isObject(row) ? Number(row.server_seq) : NaN;
      return Number.isSafeInteger(seq) && seq > max ? seq : max;
    }, cursor);

    if (rows.length === 0) {
      // The first download that finds nothing still leaves its mark: this device is up to date.
      if (firstTime && pulled === 0) {
        const marked = await enqueueWrite(db, (tx) => writeCursor(tx.db, USER_BOOKS_CURSOR, cursor));
        if (!marked.ok) return localError(marked.error.cause);
      }
      return ok({ pulled });
    }

    const bookIds = [...new Set(valid.map((row) => row.bookId))];
    const missing = await enqueueWrite(db, (tx) => missingBooks(tx.db, bookIds));
    if (!missing.ok) return localError(missing.error.cause);
    let books: CatalogBook[] = [];
    if (missing.value.length > 0) {
      const fetched = await source.fetchBooks(missing.value);
      if (!fetched.ok) return fetched;
      const wanted = new Set(missing.value);
      books = fetched.value.map(serverBook).filter((book): book is CatalogBook => book !== null && wanted.has(book.id));
    }

    const written = await enqueueWrite(db, async (tx) => {
      for (const book of books) await copyCatalogBook(tx, book, book.id);
      for (const row of valid) await mergeUserBook(tx, row);
      await writeCursor(tx.db, USER_BOOKS_CURSOR, highest);
      if (valid.length > 0) tx.touch('user_books');
    });
    if (!written.ok) return localError(written.error.cause);
    pulled += valid.length;
    // Never loop on a server that does not move the cursor forward.
    if (rows.length < pageSize || highest <= cursor) return ok({ pulled });
    cursor = highest;
  }
}

