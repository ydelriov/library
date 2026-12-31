import type { CatalogBook } from '@/domain/catalog';
import { bookIdFromIsbn13, newBookId, userBookId } from '@/domain/ids';
import { canBeLoaned, loanFromColumns, sameLoan, type Loan } from '@/domain/loan';
import type { ReadingStatus } from '@/domain/reading-status';
import { appError, err, ok, type AppErrorCode, type Result } from '@/domain/result';
import type { LibraryEntry, UserBook } from '@/domain/user-book';

import { userBookFromRow } from '../db/case';
import { emitTableChange } from '../db/change-bus';
import type { SqlValue } from '../db/database';
import type { RowOp, SyncedTable } from '../db/write-queue-core';
import { uploadCover as defaultUploadCover, type UploadCover } from '../media/covers';
import { getSupabase } from '../supabase/client';
import { isNetworkFailure, REMOTE_READ_TIMEOUT_MS } from '../supabase/network';
import { pushEntry } from '../sync/entry';
import { pushBatch as defaultPushBatch, type PushBatch } from '../sync/push';
import { markAppOutdated, reportAccountDeleted } from '../sync/status';
import { submitBook as defaultSubmitBook, type SubmitBook } from '../sync/submit';
import {
  catalogBookFromRow,
  checkedLoan,
  loanChangeFor,
  loanColumns,
  USER_BOOK_CHILD_TABLES,
  userBookIdOrNull,
  type CreateOutcome,
  type LoanOutcome,
  type RemoveOutcome,
  type SaveOutcome,
  type UserBookRepository,
} from './user-book-repository';

const USER_BOOK_COLUMNS =
  'id, user_id, book_id, status, created_at, client_updated_at, field_clock, server_seq, deleted_at, loaned_to, loaned_since';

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
  /** A value that is not a UUID (PostgREST `22P02`, a bad link) reads as nothing found. */
  invalidIdIsNothing = false,
): Promise<Result<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REMOTE_READ_TIMEOUT_MS);
  try {
    const { data, error, status } = await query(controller.signal);
    if (error && invalidIdIsNothing && isObject(error) && error.code === '22P02') return ok(parse(null));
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

/**
 * A Libro of the Catálogo with its authors. RLS answers only live Libros that are approved, the
 * Reader's own, or in their Biblioteca (removed too).
 */
const CATALOG_BOOK_SELECT =
  'id, isbn13, title, subtitle, publisher, published_year, page_count, cover_url, language, moderation_status, created_by, book_authors(position, authors(name))';

/** One row change sent through `sync_push`. */
interface RemoteWrite {
  table: SyncedTable;
  id: string;
  op: RowOp;
  columns: Record<string, SqlValue>;
}

export interface OnlineUserBookRepositoryOptions {
  push?: PushBatch;
  /** book-submit (Historia 2.9). */
  submit?: SubmitBook;
  /** The photo of a Libro created by hand, to Storage. */
  upload?: UploadCover;
  /** Child tables removed with a Libro (default USER_BOOK_CHILD_TABLES). */
  childTables?: readonly SyncedTable[];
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
  const submit = options.submit ?? defaultSubmitBook;
  const upload = options.upload ?? defaultUploadCover;
  const childTables = options.childTables ?? USER_BOOK_CHILD_TABLES;
  const clock = options.now ?? Date.now;
  const user = normalizeId(userId);
  // Every write gets a strictly later time, like the write queue on the phone.
  let lastNow = 0;
  const nextNow = (): string => {
    const time = Math.max(clock(), lastNow + 1);
    lastNow = time;
    return new Date(time).toISOString();
  };

  type ServerRow = { status: string; deleted_at: string | null; loan: Loan | null; hasLoan: boolean };

  async function readRow(id: string): Promise<Result<ServerRow | null>> {
    const supabase = getSupabase();
    if (!supabase) return err(appError('sync_unknown', new Error('Supabase is not configured')));
    return remoteRead(
      (signal) =>
        supabase
          .from('user_books')
          .select('status, deleted_at, loaned_to, loaned_since')
          .eq('id', id)
          .abortSignal(signal)
          .maybeSingle(),
      (data) => (isObject(data) && typeof data.status === 'string'
        ? {
            status: data.status,
            deleted_at: typeof data.deleted_at === 'string' ? data.deleted_at : null,
            loan: loanFromColumns(data.loaned_to, data.loaned_since),
            hasLoan: (data.loaned_to ?? null) !== null || (data.loaned_since ?? null) !== null,
          }
        : null),
    );
  }

  /**
   * Sends the writes in one `sync_push` batch (one server transaction), each entry with the same
   * clock. Every one must be applied; a refused or stale one fails the whole call.
   */
  async function sendAll(writes: RemoteWrite[], now: string): Promise<Result<void>> {
    const entries = writes.map((write, index) =>
      pushEntry({ seq: index + 1, table: write.table, rowId: write.id, op: write.op, columns: write.columns, createdAt: now }),
    );
    const response = await push(entries);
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
    const results = entries.map((entry) => answer.results.find((item) => item.seq === entry.seq));
    if (results.some((result) => !result)) return fail('sync_unknown');
    // Something may have landed (or `stale`: the server keeps a newer value, so this change did not
    // land): the listeners of every table in the batch read again to show what the server has.
    for (const table of new Set(writes.map((write) => write.table))) emitTableChange(table);
    const rejected = results.find((result) => result?.status === 'rejected');
    if (rejected && rejected.status === 'rejected') return err(appError('sync_rejected', new Error(rejected.code)));
    if (results.some((result) => result?.status === 'stale')) return err(appError('sync_rejected', new Error('stale')));
    return ok(undefined);
  }

  function send(id: string, op: RowOp, columns: Record<string, SqlValue>, now: string): Promise<Result<void>> {
    return sendAll([{ table: 'user_books', id, op, columns }], now);
  }

  /**
   * The ids of the live rows of a child table that hang from the row `id` (RLS: the Reader's own).
   * Read before the push: a child another device adds between this read and the push stays live
   * (the next download shows it; the phone's local removal has the same window until it syncs).
   */
  async function childIds(table: SyncedTable, id: string): Promise<Result<string[]>> {
    const supabase = getSupabase();
    if (!supabase) return err(appError('sync_unknown', new Error('Supabase is not configured')));
    return remoteRead(
      (signal) => supabase.from(table).select('id').eq('user_book_id', id).is('deleted_at', null).abortSignal(signal),
      (data) =>
        Array.isArray(data) ? data.flatMap((row) => (isObject(row) && typeof row.id === 'string' ? [row.id] : [])) : [],
    );
  }

  async function writeStatus(
    rawBookId: string,
    status: ReadingStatus,
    existingOnly = false,
    restoreLoan?: Loan,
  ): Promise<Result<SaveOutcome>> {
    const bookId = normalizeId(rawBookId);
    const id = userBookId(user, bookId);
    const row = await readRow(id);
    if (!row.ok) return row;
    const current = row.value;
    // setStatus: only an existing row changes (never created nor restored from here).
    if (existingOnly && (!current || current.deleted_at !== null)) return err(appError('library_row_missing'));
    // The same Prestado columns as on the phone (user-book-repository.ts `loanChangeFor`).
    const loan = current
      ? loanChangeFor(
          { status: current.status, deleted: current.deleted_at !== null, loan: current.loan, hasLoan: current.hasLoan },
          status,
          restoreLoan,
        )
      : { columns: {}, cleared: null };
    const cleared = loan.cleared ? { clearedLoan: loan.cleared } : {};
    if (current && current.deleted_at === null && current.status === status && Object.keys(loan.columns).length === 0) {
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
      sent = await send(id, 'restore', { status, deleted_at: null, ...loan.columns }, now);
      change = 'restored';
    } else {
      // One entry with the Estado and, when it changes, the Prestado.
      sent = await send(id, 'upsert', { status, ...loan.columns }, now);
      change = 'status';
    }
    return sent.ok ? ok({ userBookId: id, change, ...cleared }) : sent;
  }

  /** The Prestado of an existing row (or null to clear it) through `sync_push`, as on the phone. */
  async function writeLoan(rawBookId: string, loan: Loan | null): Promise<Result<LoanOutcome>> {
    const id = userBookIdOrNull(user, normalizeId(rawBookId));
    if (!id) return err(appError('library_row_missing'));
    // Checked against the stored date: an unchanged one is fine even if it is «tomorrow» here.
    if (loan && !checkedLoan(loan, loan.since)) return err(appError('loan_invalid'));
    const row = await readRow(id);
    if (!row.ok) return row;
    const current = row.value;
    if (!current || current.deleted_at !== null) return err(appError('library_row_missing'));
    const previous = current.loan;
    const checked = loan ? checkedLoan(loan, previous?.since) : null;
    if (loan && !checked) return err(appError('loan_invalid'));
    if (checked === null) {
      if (!current.hasLoan) return ok({ userBookId: id, change: 'unchanged', previous });
    } else {
      if (!canBeLoaned(current.status as ReadingStatus)) return err(appError('loan_not_allowed'));
      if (sameLoan(previous, checked)) return ok({ userBookId: id, change: 'unchanged', previous });
    }
    const now = nextNow();
    const sent = await send(id, 'upsert', loanColumns(checked), now);
    return sent.ok ? ok({ userBookId: id, change: checked ? 'loaned' : 'returned', previous }) : sent;
  }

  return {
    // The Libro is already in the server's Catálogo (catalog-lookup stored it): nothing to copy.
    saveBook: (book, status) => writeStatus(book.id, status),
    setStatus: (bookId, status, options = {}) => {
      const restore = options.restoreLoan ? checkedLoan(options.restoreLoan, options.restoreLoan.since) : null;
      if (options.restoreLoan && !restore) return Promise.resolve(err(appError('loan_invalid')));
      return writeStatus(bookId, status, true, restore ?? undefined);
    },
    setLoan: (bookId, loan) => writeLoan(bookId, loan),
    clearLoan: (bookId) => writeLoan(bookId, null),
    async createCommunityBook(input, status, cover): Promise<Result<CreateOutcome>> {
      // Without ISBN, the form's id: trying again never creates a second Libro.
      const id = input.isbn13 ? bookIdFromIsbn13(input.isbn13) : normalizeId(input.id ?? newBookId());
      const request = {
        id,
        isbn: input.isbn13,
        title: input.title,
        authors: input.authors,
        publisher: input.publisher,
        pageCount: input.pageCount,
        hasCover: cover !== null,
      };
      // First the Libro (book-submit), then the Reader's row (sync_push), as the phone's outbox.
      const submitted = await submit(request);
      if (!submitted.ok) return submitted;
      const answer = submitted.value;
      if (answer.kind === 'waiting') {
        return err(appError(answer.code === 'book_in_review' ? 'book_in_review' : 'book_rate_limited'));
      }
      if (answer.kind === 'rejected') return err(appError('book_rejected', new Error(answer.code)));
      const book = answer.book;
      const saved = await writeStatus(book.id, status);
      if (!saved.ok) return saved;
      emitTableChange('books');
      // Its photo last, only for the Reader's own pending Libro (an existing one keeps its cover):
      // uploaded, then the Libro is sent again so its cover_url points to it.
      let coverFailed = cover !== null;
      if (cover && book.moderationStatus === 'pending' && book.createdBy === user) {
        const uploaded = await upload(book.id, cover);
        if (uploaded.ok && uploaded.value === 'uploaded') {
          const linked = await submit({ ...request, coverUploaded: true });
          coverFailed = !linked.ok || linked.value.kind !== 'accepted';
          if (!coverFailed) emitTableChange('books');
        }
      }
      return ok({ ...saved.value, bookId: book.id, coverFailed });
    },
    async removeFromLibrary(rawBookId): Promise<Result<RemoveOutcome>> {
      const id = userBookIdOrNull(user, normalizeId(rawBookId));
      if (!id) return err(appError('library_row_missing'));
      const row = await readRow(id);
      if (!row.ok) return row;
      if (!row.value || row.value.deleted_at !== null) return err(appError('library_row_missing'));
      const now = nextNow();
      // The same writes as on the phone (src/data/repositories/user-book-repository.ts
      // `removeUserBook`): the children first, then the row, in one batch.
      const writes: RemoteWrite[] = [];
      for (const table of childTables) {
        const children = await childIds(table, id);
        if (!children.ok) return children;
        for (const child of children.value) writes.push({ table, id: child, op: 'delete', columns: { deleted_at: now } });
      }
      // Its Prestado goes with it, in the same entry (Historia 3.1).
      const clear = row.value.hasLoan ? loanColumns(null) : {};
      writes.push({ table: 'user_books', id, op: 'delete', columns: { deleted_at: now, ...clear } });
      const sent = await sendAll(writes, now);
      return sent.ok ? ok({ userBookId: id, change: 'removed' }) : sent;
    },
    async getCatalogBook(rawBookId): Promise<Result<CatalogBook | null>> {
      if (!normalizeId(rawBookId)) return ok(null);
      const supabase = getSupabase();
      if (!supabase) return err(appError('sync_unknown', new Error('Supabase is not configured')));
      return remoteRead(
        (signal) =>
          supabase
            .from('books')
            .select(CATALOG_BOOK_SELECT)
            .eq('id', normalizeId(rawBookId))
            .abortSignal(signal)
            .maybeSingle(),
        (data) => (isObject(data) ? catalogBookFromRow(data, authorsOf(data)) : null),
        true,
      );
    },
    async getByBookId(bookId): Promise<Result<UserBook | null>> {
      const id = userBookIdOrNull(user, bookId);
      // Not an id (a bad link): no such Libro, without asking the server.
      if (!id) return ok(null);
      const supabase = getSupabase();
      if (!supabase) return err(appError('sync_unknown', new Error('Supabase is not configured')));
      return remoteRead(
        (signal) =>
          supabase
            .from('user_books')
            .select(USER_BOOK_COLUMNS)
            .eq('id', id)
            .is('deleted_at', null)
            .abortSignal(signal)
            .maybeSingle(),
        (data) => userBookFromRow(isObject(data) ? data : null),
        true,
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
