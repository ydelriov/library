import { userBookId } from '@/domain/ids';
import type { ReadingStatus } from '@/domain/reading-status';
import { appError, err, ok, type AppErrorCode, type Result } from '@/domain/result';
import type { LibraryEntry, UserBook } from '@/domain/user-book';

import { userBookFromRow } from '../db/case';
import { emitTableChange } from '../db/change-bus';
import type { SqlValue } from '../db/database';
import type { OutboxOp } from '../db/write-queue-core';
import { getSupabase } from '../supabase/client';
import { isNetworkFailure, REMOTE_READ_TIMEOUT_MS } from '../supabase/network';
import { pushEntry } from '../sync/entry';
import { pushBatch as defaultPushBatch, type PushBatch } from '../sync/push';
import { markAppOutdated, reportAccountDeleted } from '../sync/status';
import type { SaveOutcome, UserBookRepository } from './user-book-repository';

const USER_BOOK_COLUMNS =
  'id, user_id, book_id, status, created_at, client_updated_at, field_clock, server_seq, deleted_at';

/** The Libro and its authors, embedded by PostgREST through the foreign keys (RLS applies). */
const LIBRARY_SELECT = `${USER_BOOK_COLUMNS}, books(title, published_year, cover_url, language, book_authors(position, authors(name)))`;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;

function normalizeId(id: string): string {
  return id.trim().toLowerCase();
}

/** A read against Supabase with a timeout. Errors: `sync_network` or `sync_unknown`. */
async function remoteRead<T>(
  query: (signal: AbortSignal) => PromiseLike<{ data: unknown; error: unknown; status: number }>,
  parse: (data: unknown) => T,
): Promise<Result<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REMOTE_READ_TIMEOUT_MS);
  try {
    const { data, error, status } = await query(controller.signal);
    if (error) return err(appError(status === 0 ? 'sync_network' : 'sync_unknown', error));
    return ok(parse(data));
  } catch (cause) {
    return err(appError(isNetworkFailure(cause) ? 'sync_network' : 'sync_unknown', cause));
  } finally {
    clearTimeout(timer);
  }
}

/** The author names of an embedded Libro (`book_authors(position, authors(name))`), in order. */
export function authorsOf(book: Json): string[] {
  const links = Array.isArray(book.book_authors) ? book.book_authors.filter(isObject) : [];
  return links
    .map((link) => ({
      position: typeof link.position === 'number' ? link.position : 0,
      name: isObject(link.authors) && typeof link.authors.name === 'string' ? link.authors.name : null,
    }))
    .filter((link): link is { position: number; name: string } => link.name !== null && link.name.trim() !== '')
    .sort((a, b) => a.position - b.position)
    .map((link) => link.name);
}

/** A row of the Biblioteca from `user_books` with its embedded Libro; none when the Libro is hidden. */
function entryFromRemote(row: unknown): LibraryEntry[] {
  if (!isObject(row)) return [];
  const userBook = userBookFromRow(row);
  const book = row.books;
  if (!userBook || !isObject(book) || typeof book.title !== 'string') return [];
  const year = book.published_year;
  return [
    {
      userBook,
      title: book.title,
      authors: authorsOf(book),
      publishedYear: typeof year === 'number' && Number.isInteger(year) ? year : null,
      coverUrl: typeof book.cover_url === 'string' && book.cover_url.startsWith('https://') ? book.cover_url : null,
      language: typeof book.language === 'string' ? book.language : null,
    },
  ];
}

export interface OnlineUserBookRepositoryOptions {
  push?: PushBatch;
  /** The phone's clock (ms). */
  now?: () => number;
}

/**
 * The Biblioteca without a local database (browsers without `crossOriginIsolated`: Safari/WebKit,
 * GitHub Pages). Reads `user_books` with their Libros from Supabase (RLS: only the Reader's own)
 * and writes each change at once through `sync_push`, with the same entry the phone's outbox would
 * send (the client's clock, one entry with `seq` 1): the server knows a single way to write. After
 * a write the `user_books` listeners are told, so the hooks read again.
 *
 * Errors: `sync_network` (no connection), `sync_unknown` (anything else, retryable),
 * `sync_rejected` (the server refused the change, or kept a newer value: `stale`), `sync_session`
 * (the Reader must sign in again), `app_outdated` (mandatory update; the
 * app shows its screen) and `account_deleted` (the app signs out).
 */
export function createOnlineUserBookRepository(
  userId: string,
  options: OnlineUserBookRepositoryOptions = {},
): UserBookRepository {
  const push = options.push ?? defaultPushBatch;
  const clock = options.now ?? Date.now;
  const user = normalizeId(userId);
  // Every write gets a strictly later time, like the write queue on the phone.
  let lastNow = 0;
  const nextNow = (): string => {
    const time = Math.max(clock(), lastNow + 1);
    lastNow = time;
    return new Date(time).toISOString();
  };

  async function readRow(id: string): Promise<Result<{ status: string; deleted_at: string | null } | null>> {
    const supabase = getSupabase();
    if (!supabase) return err(appError('sync_unknown', new Error('Supabase is not configured')));
    return remoteRead(
      (signal) => supabase.from('user_books').select('status, deleted_at').eq('id', id).abortSignal(signal).maybeSingle(),
      (data) => (isObject(data) && typeof data.status === 'string'
        ? { status: data.status, deleted_at: typeof data.deleted_at === 'string' ? data.deleted_at : null }
        : null),
    );
  }

  async function send(
    id: string,
    op: OutboxOp,
    columns: Record<string, SqlValue>,
    now: string,
  ): Promise<Result<void>> {
    const response = await push([pushEntry({ seq: 1, table: 'user_books', rowId: id, op, columns, createdAt: now })]);
    if (!response.ok) return response;
    const answer = response.value;
    const fail = (code: AppErrorCode) => err(appError(code));
    if (answer.kind === 'app_outdated') {
      markAppOutdated();
      return fail('app_outdated');
    }
    if (answer.kind === 'account_deleted') {
      reportAccountDeleted(user);
      return fail('account_deleted');
    }
    const result = answer.results.find((item) => item.seq === 1);
    if (!result) return fail('sync_unknown');
    if (result.status === 'rejected') return err(appError('sync_rejected', new Error(result.code)));
    // `stale`: the server keeps a newer value (or another one with the same clock), so this change
    // did not land. The hooks read again to show what the server has.
    emitTableChange('user_books');
    if (result.status === 'stale') return err(appError('sync_rejected', new Error('stale')));
    return ok(undefined);
  }

  async function writeStatus(
    rawBookId: string,
    status: ReadingStatus,
    existingOnly = false,
  ): Promise<Result<SaveOutcome>> {
    const bookId = normalizeId(rawBookId);
    const id = userBookId(user, bookId);
    const row = await readRow(id);
    if (!row.ok) return row;
    const current = row.value;
    // setStatus: only an existing row changes (never created nor restored from here).
    if (existingOnly && (!current || current.deleted_at !== null)) return err(appError('library_row_missing'));
    if (current && current.deleted_at === null && current.status === status) {
      return ok({ userBookId: id, change: 'unchanged' });
    }
    const now = nextNow();
    let sent: Result<void>;
    let change: SaveOutcome['change'];
    if (!current) {
      sent = await send(id, 'upsert', { user_id: user, book_id: bookId, created_at: now, status }, now);
      change = 'created';
    } else if (current.deleted_at !== null) {
      // Only a restore brings a removed row back (AD-3).
      sent = await send(id, 'restore', { status, deleted_at: null }, now);
      change = 'restored';
    } else {
      sent = await send(id, 'upsert', { status }, now);
      change = 'status';
    }
    return sent.ok ? ok({ userBookId: id, change }) : sent;
  }

  return {
    // The Libro is already in the server's Catálogo (catalog-lookup stored it): nothing to copy.
    saveBook: (book, status) => writeStatus(book.id, status),
    setStatus: (bookId, status) => writeStatus(bookId, status, true),
    async getByBookId(bookId): Promise<Result<UserBook | null>> {
      const supabase = getSupabase();
      if (!supabase) return err(appError('sync_unknown', new Error('Supabase is not configured')));
      return remoteRead(
        (signal) =>
          supabase
            .from('user_books')
            .select(USER_BOOK_COLUMNS)
            .eq('id', userBookId(user, bookId))
            .is('deleted_at', null)
            .abortSignal(signal)
            .maybeSingle(),
        (data) => userBookFromRow(isObject(data) ? data : null),
      );
    },
    async listLibrary(): Promise<Result<LibraryEntry[]>> {
      const supabase = getSupabase();
      if (!supabase) return err(appError('sync_unknown', new Error('Supabase is not configured')));
      return remoteRead(
        (signal) =>
          supabase
            .from('user_books')
            .select(LIBRARY_SELECT)
            .eq('user_id', user)
            .is('deleted_at', null)
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .abortSignal(signal),
        (data) => (Array.isArray(data) ? data.flatMap(entryFromRemote) : []),
      );
    },
  };
}
