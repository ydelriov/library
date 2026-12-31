import { isModerationStatus, type CatalogBook } from '@/domain/catalog';
import { appError, err, ok, type Result } from '@/domain/result';
import type { UserBook } from '@/domain/user-book';

import { cleanListName, LIST_NAME_MAX, type ReadingList } from '@/domain/list';

import { listFromRow, userBookFromRow } from '../db/case';
import type { Database, SqlValue } from '../db/database';
import { pendingColumns } from '../db/outbox';
import type { createWriteQueue, WriteTransaction } from '../db/write-queue-core';
import { authorsOf } from '../repositories/user-book-repository.online';
import { copyCatalogBook } from '../repositories/user-book-repository';
import { getSupabase } from '../supabase/client';
import { isNetworkFailure, REMOTE_READ_TIMEOUT_MS } from '../supabase/network';
import { isSessionError } from './push';
import { SYNC_SCHEMA_VERSION } from './schema-version';

type EnqueueWrite = ReturnType<typeof createWriteQueue>['enqueueWrite'];
type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;

/** `user_books` rows per request of the download. */
export const PULL_PAGE_SIZE = 100;

/** The download's name for `user_books` in `sync_cursors`. */
export const USER_BOOKS_CURSOR = 'user_books';

/** Columns of `user_books` the download asks for (the server's row as it is). */
export const PULL_USER_BOOK_COLUMNS =
  'id, user_id, book_id, status, created_at, client_updated_at, field_clock, server_seq, deleted_at, loaned_to, loaned_since';

/** A Libro of the Catálogo with its authors in order (RLS: only Libros the Reader may read). */
export const PULL_BOOK_COLUMNS =
  'id, isbn13, title, subtitle, publisher, published_year, page_count, cover_url, language, moderation_status, created_by, book_authors(position, authors(name))';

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
    // A Libro created by hand on another device: the Ficha tells its creator it is pending (2.9).
    moderationStatus: isModerationStatus(row.moderation_status) ? row.moderation_status : null,
    createdBy: typeof row.created_by === 'string' ? normalizeId(row.created_by) : null,
  };
}

/**
 * The cursor of `table` on this device, or null when it was never downloaded here. A cursor
 * written by another sync protocol version counts as 0 (see migration 0003): the download then
 * starts over and brings the rows an older app skipped. A plain read, outside the write queue.
 */
export async function readCursor(db: Database, table: string = USER_BOOKS_CURSOR): Promise<number | null> {
  const row = await db.getFirstAsync<{ cursor: number; schema_version: number }>(
    'SELECT cursor, schema_version FROM sync_cursors WHERE table_name = ?',
    [table],
  );
  if (!row) return null;
  return Number(row.schema_version) === SYNC_SCHEMA_VERSION ? Number(row.cursor) : 0;
}

/** Moves the cursor forward (never back), or sets it when it belongs to another protocol version. */
async function writeCursor(db: Database, table: string, cursor: number): Promise<void> {
  await db.runAsync(
    `INSERT INTO sync_cursors (table_name, cursor, schema_version) VALUES (?, ?, ?)
     ON CONFLICT (table_name) DO UPDATE SET
       cursor = CASE WHEN schema_version = excluded.schema_version
                     THEN max(cursor, excluded.cursor) ELSE excluded.cursor END,
       schema_version = excluded.schema_version`,
    [table, cursor, SYNC_SCHEMA_VERSION],
  );
}

/**
 * The Libros the Reader's local `user_books` reference without a local copy: the ones a page
 * brought now, and any left behind by an earlier download (the Libro did not arrive). A Libro
 * whose copy exists is never asked again, even without authors, unless it is still pending in the
 * Catálogo (Historia 2.9: once reviewed, its new moderation replaces the local one), and it already
 * reached the Catálogo (no submit waiting here). A plain read.
 */
async function missingBooks(db: Database, userId: string): Promise<string[]> {
  const rows = await db.getAllAsync<{ book_id: string }>(
    `SELECT DISTINCT ub.book_id FROM user_books ub
     WHERE ub.user_id = ? AND (
       NOT EXISTS (SELECT 1 FROM books b WHERE b.id = ub.book_id)
       OR EXISTS (
         SELECT 1 FROM books b
         WHERE b.id = ub.book_id AND b.moderation_status = 'pending' AND b.submit_state IS NULL
           AND NOT EXISTS (SELECT 1 FROM outbox o WHERE o."table" = 'books' AND o.row_id = b.id)
           AND NOT EXISTS (SELECT 1 FROM outbox_dead o WHERE o."table" = 'books' AND o.row_id = b.id)))
     ORDER BY ub.book_id`,
    [userId],
  );
  return rows.map((row) => row.book_id);
}

/**
 * Columns of `user_books` the download writes (the server's value unless pending here). Prestado
 * (Historia 3.1): `loaned_to` and `loaned_since` are always written together, so they are pending
 * (or not) together too.
 */
const MERGED_COLUMNS = ['status', 'deleted_at', 'book_id', 'created_at', 'loaned_to', 'loaned_since'] as const;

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
    case 'loaned_to':
      return row.loan?.to ?? null;
    case 'loaned_since':
      return row.loan?.since ?? null;
  }
}

/** Another local row of the Reader for this Libro (a different id): `UNIQUE (user_id, book_id)`. */
async function otherRowFor(tx: WriteTransaction, row: UserBook): Promise<boolean> {
  const other = await tx.db.getFirstAsync<{ id: string }>(
    'SELECT id FROM user_books WHERE user_id = ? AND book_id = ? AND id <> ?',
    [row.userId, row.bookId, row.id],
  );
  return other !== null;
}

/**
 * Merges one server row into the local database (Design Notes of Historia 2.5): a new row takes
 * everything from the server; an existing one takes each column (`status`, `deleted_at`, `book_id`,
 * `created_at`, `loaned_to`, `loaned_since`) and its clock from the server unless the outbox still holds a change of it here —
 * that one stays and the upload settles it by LWW. So a remote `deleted_at` applies unless a
 * `restore` (or a delete) waits here. `server_seq` is always the server's. Never writes the outbox.
 * A row that would break `UNIQUE (user_id, book_id)` (another local row for the same Libro) is not
 * inserted (false); an existing row keeps its `book_id` in that case.
 */
async function mergeUserBook(tx: WriteTransaction, row: UserBook): Promise<boolean> {
  const existing = await tx.db.getFirstAsync<{ field_clock: string; book_id: string }>(
    'SELECT field_clock, book_id FROM user_books WHERE id = ?',
    [row.id],
  );
  if (!existing) {
    if (await otherRowFor(tx, row)) return false;
    await tx.db.runAsync(
      `INSERT INTO user_books
         (id, user_id, book_id, status, created_at, client_updated_at, field_clock, server_seq, deleted_at,
          loaned_to, loaned_since)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        row.loan?.to ?? null,
        row.loan?.since ?? null,
      ],
    );
    return true;
  }
  const pending = await pendingColumns(tx.db, 'user_books', row.id);
  const collides = existing.book_id !== row.bookId && (await otherRowFor(tx, row));
  const applied = MERGED_COLUMNS.filter((name) => !pending.has(name) && !(name === 'book_id' && collides));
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
  return true;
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
  /**
   * Rows passed over: not readable by this app, of another Reader, or clashing with another local
   * row for the same Libro. The cursor moves past them (see migration 0003).
   */
  skipped: number;
}

/** Local failures (the database) as the engine reports them. */
function localError(cause: unknown): Result<never> {
  return err(appError('db_unavailable', cause));
}

/** Libro ids per `fetchBooks` request (they go in the URL). */
const BOOK_IDS_PER_REQUEST = 100;

/**
 * The download of `user_books` (AD-3, Historia 2.5): asks the server for the Reader's rows with a
 * `server_seq` greater than this device's cursor, a page at a time in `server_seq` order, until a
 * page comes back empty; each page is merged (see mergeUserBook) in one transaction of the write
 * queue that also moves the cursor to the page's highest `server_seq`. Then it brings the Libros
 * (with authors) that local rows reference and the device does not have — those of this download
 * and any an earlier one could not bring — and copies them in one more transaction. A failure
 * leaves what earlier transactions committed and the cursor where it was, so the next download
 * goes on from there. The `user_books` and `books` listeners hear about every change.
 *
 * Never throws. Errors: `sync_network`, `sync_session`, `sync_unknown` (from the server, or a full
 * page that does not move the cursor forward) and `db_unavailable` (the local database).
 */
export async function pullUserBooks(options: PullOptions): Promise<Result<PullOutcome>> {
  const { db, enqueueWrite, source = supabasePullSource, pageSize = PULL_PAGE_SIZE, onCursorRead } = options;
  const userId = normalizeId(options.userId);

  let stored: number | null;
  try {
    stored = await readCursor(db);
  } catch (cause) {
    return localError(cause);
  }
  onCursorRead?.(stored);
  let cursor = stored ?? 0;
  let pulled = 0;
  let skipped = 0;
  let marked = false;

  for (;;) {
    const page = await source.fetchUserBooks(userId, cursor, pageSize);
    if (!page.ok) return page;
    const rows = page.value;
    if (rows.length === 0) break;
    const valid = rows.map(serverUserBook).filter((row): row is UserBook => row !== null && row.userId === userId);
    // The page's highest server_seq, also from rows skipped as invalid: they are never asked again
    // with this protocol version.
    const highest = rows.reduce<number>((max, row) => {
      const seq = isObject(row) ? Number(row.server_seq) : NaN;
      return Number.isSafeInteger(seq) && seq > max ? seq : max;
    }, cursor);
    // Rows that do not move the cursor forward: asking again would loop for ever.
    if (highest <= cursor) return err(appError('sync_unknown', new Error('The download did not move forward')));

    const written = await enqueueWrite(db, async (tx) => {
      let merged = 0;
      for (const row of valid) if (await mergeUserBook(tx, row)) merged += 1;
      await writeCursor(tx.db, USER_BOOKS_CURSOR, highest);
      if (merged > 0) tx.touch('user_books');
      return merged;
    });
    if (!written.ok) return localError(written.error.cause);
    pulled += written.value;
    skipped += rows.length - written.value;
    cursor = highest;
    marked = true;
  }

  // The first download leaves its mark even when the server has nothing: this device is up to date.
  if (!marked && stored === null) {
    const mark = await enqueueWrite(db, (tx) => writeCursor(tx.db, USER_BOOKS_CURSOR, cursor));
    if (!mark.ok) return localError(mark.error.cause);
  }

  let missing: string[];
  try {
    missing = await missingBooks(db, userId);
  } catch (cause) {
    return localError(cause);
  }
  if (missing.length > 0) {
    const wanted = new Set(missing);
    const books: CatalogBook[] = [];
    for (let start = 0; start < missing.length; start += BOOK_IDS_PER_REQUEST) {
      const fetched = await source.fetchBooks(missing.slice(start, start + BOOK_IDS_PER_REQUEST));
      if (!fetched.ok) return fetched;
      for (const book of fetched.value.map(serverBook)) if (book && wanted.has(book.id)) books.push(book);
    }
    if (books.length > 0) {
      const copied = await enqueueWrite(db, async (tx) => {
        for (const book of books) await copyCatalogBook(tx, book, book.id);
      });
      if (!copied.ok) return localError(copied.error.cause);
    }
  }
  return ok({ pulled, skipped });
}

/** The download's name for `lists` in `sync_cursors` (Historia 3.2). */
export const LISTS_CURSOR = 'lists';

/** Columns of `lists` the download asks for. */
export const PULL_LIST_COLUMNS = 'id, user_id, name, created_at, client_updated_at, field_clock, server_seq, deleted_at';

/** Where the download of `lists` reads from: the server (RLS) or, in tests, a fake. */
export interface ListPullSource {
  /** The Reader's `lists` with `server_seq` > `after`, in `server_seq` order, at most `limit`. */
  fetchLists(userId: string, after: number, limit: number): Promise<Result<unknown[]>>;
}

/** The download of `lists` over Supabase (PostgREST with RLS: only the Reader's Listas). */
export const supabaseListPullSource: ListPullSource = {
  fetchLists(userId, after, limit) {
    const supabase = getSupabase();
    if (!supabase) return Promise.resolve(err(appError('sync_unknown', new Error('Supabase is not configured'))));
    return remoteRows((signal) =>
      supabase
        .from('lists')
        .select(PULL_LIST_COLUMNS)
        .eq('user_id', userId)
        .gt('server_seq', after)
        .order('server_seq', { ascending: true })
        .limit(limit)
        .abortSignal(signal),
    );
  },
};

/**
 * Whether a failed read says the table does not exist on the server (PostgREST `PGRST205`, or
 * Postgres `42P01`): a server without the `lists` migration.
 */
export function isMissingTable(cause: unknown): boolean {
  const code = isObject(cause) ? cause.code : undefined;
  return code === 'PGRST205' || code === '42P01';
}

/** A server row of `lists`, checked and with its times in the phone's format. Null if invalid. */
function serverList(row: unknown): ReadingList | null {
  if (!isObject(row)) return null;
  const list = listFromRow(row);
  // A name the local checks would refuse (never expected: the server has the same rules).
  if (!list || cleanListName(list.name) !== list.name || [...list.name].length > LIST_NAME_MAX) return null;
  return {
    ...list,
    id: normalizeId(list.id),
    userId: normalizeId(list.userId),
    createdAt: isoTime(list.createdAt),
    clientUpdatedAt: isoTime(list.clientUpdatedAt),
    deletedAt: list.deletedAt === null ? null : isoTime(list.deletedAt),
  };
}

/** Columns of `lists` the download writes (the server's value unless pending here). */
const MERGED_LIST_COLUMNS = ['name', 'deleted_at', 'created_at'] as const;

function listColumnValue(row: ReadingList, name: (typeof MERGED_LIST_COLUMNS)[number]): SqlValue {
  switch (name) {
    case 'name':
      return row.name;
    case 'deleted_at':
      return row.deletedAt;
    case 'created_at':
      return row.createdAt;
  }
}

/**
 * Merges one server row of `lists` into the local database, like mergeUserBook: a new row takes
 * everything from the server; an existing one takes each column (`name`, `deleted_at`,
 * `created_at`) and its clock unless the outbox still holds a change of it here (the upload settles
 * it by LWW). `server_seq` is always the server's. Never writes the outbox. A Lista of another
 * Reader with the same id (never expected: ids are UUID v7) is not touched (false).
 */
async function mergeList(tx: WriteTransaction, row: ReadingList): Promise<boolean> {
  const existing = await tx.db.getFirstAsync<{ field_clock: string; user_id: string }>(
    'SELECT field_clock, user_id FROM lists WHERE id = ?',
    [row.id],
  );
  if (!existing) {
    await tx.db.runAsync(
      `INSERT INTO lists (id, user_id, name, created_at, client_updated_at, field_clock, server_seq, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.id,
        row.userId,
        row.name,
        row.createdAt,
        row.clientUpdatedAt,
        JSON.stringify(row.fieldClock),
        row.serverSeq,
        row.deletedAt,
      ],
    );
    return true;
  }
  if (existing.user_id !== row.userId) return false;
  const pending = await pendingColumns(tx.db, 'lists', row.id);
  const applied = MERGED_LIST_COLUMNS.filter((name) => !pending.has(name));
  const clock = parseClock(existing.field_clock);
  for (const name of applied) {
    const serverClock = row.fieldClock[name];
    if (serverClock) clock[name] = serverClock;
  }
  const sets = applied.map((name) => `${name} = ?`);
  const values = applied.map((name) => listColumnValue(row, name));
  if (pending.size === 0) {
    sets.push('client_updated_at = ?');
    values.push(row.clientUpdatedAt);
  }
  await tx.db.runAsync(
    `UPDATE lists SET ${[...sets, 'field_clock = ?', 'server_seq = ?'].join(', ')} WHERE id = ?`,
    [...values, JSON.stringify(clock), row.serverSeq, row.id],
  );
  return true;
}

export interface PullListsOptions {
  db: Database;
  userId: string;
  enqueueWrite: EnqueueWrite;
  source?: ListPullSource;
  pageSize?: number;
}

/**
 * The download of `lists` (Historia 3.2), like pullUserBooks: the Reader's rows with a
 * `server_seq` greater than this device's `lists` cursor, a page at a time, each page merged (see
 * mergeList) in one transaction of the write queue that also moves the cursor. The `lists`
 * listeners hear about every change. Never throws; errors as pullUserBooks.
 */
export async function pullLists(options: PullListsOptions): Promise<Result<PullOutcome>> {
  const { db, enqueueWrite, source = supabaseListPullSource, pageSize = PULL_PAGE_SIZE } = options;
  const userId = normalizeId(options.userId);

  let stored: number | null;
  try {
    stored = await readCursor(db, LISTS_CURSOR);
  } catch (cause) {
    return localError(cause);
  }
  let cursor = stored ?? 0;
  let pulled = 0;
  let skipped = 0;
  let marked = false;

  for (;;) {
    const page = await source.fetchLists(userId, cursor, pageSize);
    if (!page.ok) {
      // A server without the `lists` migration (published in the wrong order): this download is
      // skipped, not a failure of the run. Only the code goes to the log.
      if (!isMissingTable(page.error.cause)) return page;
      console.warn('[sync] lists download skipped: the server has no lists table', { code: 'lists_missing' });
      break;
    }
    const rows = page.value;
    if (rows.length === 0) break;
    const valid = rows.map(serverList).filter((row): row is ReadingList => row !== null && row.userId === userId);
    const highest = rows.reduce<number>((max, row) => {
      const seq = isObject(row) ? Number(row.server_seq) : NaN;
      return Number.isSafeInteger(seq) && seq > max ? seq : max;
    }, cursor);
    if (highest <= cursor) return err(appError('sync_unknown', new Error('The download did not move forward')));

    const written = await enqueueWrite(db, async (tx) => {
      let merged = 0;
      for (const row of valid) if (await mergeList(tx, row)) merged += 1;
      await writeCursor(tx.db, LISTS_CURSOR, highest);
      // The first cursor too: Mis Listas waits for it before saying there are none.
      if (merged > 0 || stored === null) tx.touch('lists');
      return merged;
    });
    if (!written.ok) return localError(written.error.cause);
    pulled += written.value;
    skipped += rows.length - written.value;
    cursor = highest;
    marked = true;
  }

  if (!marked && stored === null) {
    const mark = await enqueueWrite(db, async (tx) => {
      await writeCursor(tx.db, LISTS_CURSOR, cursor);
      tx.touch('lists');
    });
    if (!mark.ok) return localError(mark.error.cause);
  }
  return ok({ pulled, skipped });
}
