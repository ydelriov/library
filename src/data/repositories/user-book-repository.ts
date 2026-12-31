import { isModerationStatus, isSubmitState, type CatalogBook } from '@/domain/catalog';
import type { CommunityBookInput } from '@/domain/community-book';
import { authorIdFromName, bookIdFromIsbn13, newBookId, userBookId } from '@/domain/ids';
import { canBeLoaned, loanFromColumns, localDate, sameLoan, validateLoan, type Loan } from '@/domain/loan';
import type { ReadingStatus } from '@/domain/reading-status';
import { appError, err, ok, type Result } from '@/domain/result';
import type { LibraryEntry, UserBook } from '@/domain/user-book';

import { userBookFromRow } from '../db/case';
import type { Database, SqlValue } from '../db/database';
import { reviveDeadChain } from '../db/outbox';
import { enqueueWrite as defaultEnqueueWrite, type WriteTransaction } from '../db/write-queue';
import type { SyncedTable } from '../db/write-queue-core';
import { submitColumns } from '../sync/submit';

/**
 * What saving did: `created` (new in the Biblioteca), `status` (another Estado), `restored` (it had
 * been removed and comes back) or `unchanged` (already there with that Estado: nothing written).
 */
export type SaveChange = 'created' | 'status' | 'restored' | 'unchanged';

export interface SaveOutcome {
  userBookId: string;
  change: SaveChange;
  /**
   * The Prestado this write removed (Historia 3.1): the Estado left Tengo, Leyendo and Leído, or a
   * removed Libro came back (a restore never brings back an old Prestado). «Deshacer» gives it back
   * with the previous Estado. Absent when there was none.
   */
  clearedLoan?: Loan;
}

/** Options of `setStatus`. */
export interface SetStatusOptions {
  /** «Deshacer» of a change that removed the Prestado: written back with the Estado, in one write. */
  restoreLoan?: Loan;
}

/**
 * What a Prestado write did (Historia 3.1): `loaned` (marked or changed), `returned` («Ya me lo
 * devolvieron») or `unchanged` (already so: nothing written). `previous`: the Prestado before, for
 * «Deshacer».
 */
export interface LoanOutcome {
  userBookId: string;
  change: 'loaned' | 'returned' | 'unchanged';
  previous: Loan | null;
}

/**
 * What creating a Libro by hand did (Historia 2.9): like saving, plus the Libro's id (UUID v5 of
 * its ISBN, or a new UUID v7) and, online only, whether its photo could not be uploaded (the Libro
 * is saved without it).
 */
export interface CreateOutcome extends SaveOutcome {
  bookId: string;
  coverFailed: boolean;
}

/** What removing did: the Reader's row for the Libro now has `deleted_at`. */
export interface RemoveOutcome {
  userBookId: string;
  change: 'removed';
}

/**
 * Synced tables whose rows hang from a `user_books` row through `user_book_id` (Listas, Prestado,
 * Sesiones de lectura in later épicas). Removing a Libro from the Biblioteca removes them too, in the
 * same transaction (AD-3: the delete cascades to the children). Empty today: each épica adds its
 * table here.
 */
export const USER_BOOK_CHILD_TABLES: readonly SyncedTable[] = [];

/**
 * The Reader's Biblioteca in their local database. Every write goes through the write queue (one
 * transaction: the row, its `field_clock` and an outbox entry). Never throws: reads fail with
 * `db_unavailable`, writes with `db_write_failed`.
 */
export interface UserBookRepository {
  /**
   * Saves a Libro of the Catálogo with an Estado: copies the Libro and its authors to the local
   * Catálogo and writes `user_books`, all in one transaction.
   */
  saveBook(book: CatalogBook, status: ReadingStatus): Promise<Result<SaveOutcome>>;
  /**
   * Creates a Libro by hand (Historia 2.9) and saves it with an Estado: a community Libro, pending
   * and visible only to the Reader until it is reviewed. `cover`: its photo, compressed, as a
   * `data:image/jpeg;base64,…` URI, or null. With a local database, in one transaction: the Libro
   * in the local Catálogo with its final id, then the outbox entries `books`/`submit`,
   * `user_books`/`upsert` and (with a photo) `covers`/`upload`, in that order; the sync engine sends
   * the submit to `book-submit` before the `user_books` entry. A Libro already on the device (same
   * ISBN) is not submitted again: only its Estado is saved. Online only: `book-submit` at once, then
   * `sync_push`, then the photo.
   */
  createCommunityBook(input: CommunityBookInput, status: ReadingStatus, cover: string | null): Promise<Result<CreateOutcome>>;
  /**
   * Sets the Estado of a Libro already in the Biblioteca (its row exists and is not removed). Never
   * creates nor restores a row: a missing or removed one fails with `library_row_missing`. Leaving
   * Tengo, Leyendo and Leído removes its Prestado in the same write (`clearedLoan`);
   * `options.restoreLoan` (the «Deshacer» of that) writes the Prestado back with the Estado, also in
   * one write. A Prestado kept while the Estado was Quiero or Abandonado (an app of protocol 1) is
   * cleared by the next change of Estado, silently (it was hidden).
   */
  setStatus(bookId: string, status: ReadingStatus, options?: SetStatusOptions): Promise<Result<SaveOutcome>>;
  /**
   * Marks a Libro of the Biblioteca as Prestado (or changes who has it, or since when): one write
   * with `loaned_to` and `loaned_since`. Only in Tengo, Leyendo or Leído (`loan_not_allowed`), with a
   * valid Prestado (`loan_invalid`: src/domain/loan.ts `validateLoan`); a missing or removed row
   * fails with `library_row_missing`.
   */
  setLoan(bookId: string, loan: Loan): Promise<Result<LoanOutcome>>;
  /** «Ya me lo devolvieron»: both columns to null in one write. Without a Prestado, `unchanged`. */
  clearLoan(bookId: string): Promise<Result<LoanOutcome>>;
  /**
   * Removes a Libro from the Biblioteca: op `delete` with `deleted_at` on its row and on every child
   * row (USER_BOOK_CHILD_TABLES), in one transaction. Its Prestado goes in the same write (both
   * columns null): coming back, it never brings an old one. The row stays (soft delete): saving the Libro
   * again restores it with op `restore`. A missing or already removed row fails with
   * `library_row_missing`.
   */
  removeFromLibrary(bookId: string): Promise<Result<RemoveOutcome>>;
  /**
   * The Libro as the Catálogo knows it (the local copy, or the server's in online mode), whether or
   * not it is in the Biblioteca; null when it is not there (or the Reader may not read it).
   */
  getCatalogBook(bookId: string): Promise<Result<CatalogBook | null>>;
  /** The Reader's row for this Libro, or null when it is not in the Biblioteca (or was removed). */
  getByBookId(bookId: string): Promise<Result<UserBook | null>>;
  /** The Biblioteca, most recently added first. */
  listLibrary(): Promise<Result<LibraryEntry[]>>;
}

type EnqueueWrite = typeof defaultEnqueueWrite;

const USER_BOOK_COLUMNS =
  'id, user_id, book_id, status, created_at, client_updated_at, field_clock, server_seq, deleted_at, loaned_to, loaned_since';

/**
 * Copies the Libro and its authors (in order) to the local Catálogo. Not synced: read-only data.
 * Saving a Libro and the download (src/data/sync/pull.ts) both write it this way.
 */
export async function copyCatalogBook(tx: WriteTransaction, book: CatalogBook, bookId: string): Promise<void> {
  // The photo kept on the device (read back as the cover of a Libro created by hand) stays in
  // `local_cover_uri`: `cover_url` keeps the server's.
  const keepCover = book.coverUrl?.startsWith('data:') ?? false;
  await tx.db.runAsync(
    `INSERT INTO books (id, isbn13, title, subtitle, publisher, published_year, page_count, cover_url, language,
       moderation_status, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       isbn13 = excluded.isbn13,
       title = excluded.title,
       subtitle = excluded.subtitle,
       publisher = excluded.publisher,
       published_year = excluded.published_year,
       page_count = excluded.page_count,
       cover_url = CASE WHEN ? = 1 THEN books.cover_url ELSE excluded.cover_url END,
       language = excluded.language,
       moderation_status = coalesce(excluded.moderation_status, books.moderation_status),
       created_by = CASE WHEN excluded.moderation_status IS NULL THEN books.created_by ELSE excluded.created_by END`,
    [
      bookId,
      book.isbn13,
      book.title,
      book.subtitle,
      book.publisher,
      book.publishedYear,
      book.pageCount,
      keepCover ? null : book.coverUrl,
      book.language,
      // Only when the source knows them (the download, book-submit): a catalog-lookup answer keeps
      // what the device had.
      book.moderationStatus ?? null,
      book.moderationStatus ? (book.createdBy ?? null) : null,
      keepCover ? 1 : 0,
    ],
  );
  await tx.db.runAsync('DELETE FROM book_authors WHERE book_id = ?', [bookId]);
  const seen = new Set<string>();
  for (const name of book.authors) {
    if (!name.trim()) continue;
    const authorId = authorIdFromName(name);
    if (seen.has(authorId)) continue;
    await tx.db.runAsync(
      'INSERT INTO authors (id, name) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name',
      [authorId, name.trim()],
    );
    await tx.db.runAsync('INSERT INTO book_authors (book_id, author_id, position) VALUES (?, ?, ?)', [
      bookId,
      authorId,
      seen.size,
    ]);
    seen.add(authorId);
  }
  tx.touch('books');
}

/** The Reader's row id for a Libro, or null when `bookId` cannot be an id (a bad link). */
export function userBookIdOrNull(userId: string, bookId: string): string | null {
  try {
    return userBookId(userId, bookId);
  } catch {
    return null;
  }
}

/** Ids as stored: trimmed and lowercase (UUIDs compare without case). */
function normalizeId(id: string): string {
  return id.trim().toLowerCase();
}

type CurrentRow = {
  status: string;
  deleted_at: string | null;
  loaned_to: string | null;
  loaned_since: string | null;
} | null;

function readRow(tx: WriteTransaction, id: string): Promise<CurrentRow> {
  return tx.db.getFirstAsync<NonNullable<CurrentRow>>(
    'SELECT status, deleted_at, loaned_to, loaned_since FROM user_books WHERE id = ?',
    [id],
  );
}

/** Already in the Biblioteca with this Estado: nothing to write. */
function isUnchanged(row: CurrentRow, status: ReadingStatus): boolean {
  return row !== null && row.deleted_at === null && row.status === status;
}

/** Both Prestado columns, set or null (they always travel together). */
export function loanColumns(loan: Loan | null): Record<'loaned_to' | 'loaned_since', SqlValue> {
  return { loaned_to: loan?.to ?? null, loaned_since: loan?.since ?? null };
}


/** What a change of Estado needs to know of the row it changes (`null` when it is new). */
export interface LoanRowState {
  /** The stored Estado. */
  status: string;
  /** Removed: the write is a restore. */
  deleted: boolean;
  /** The stored Prestado, when it is a valid pair. */
  loan: Loan | null;
  /** Any Prestado column set (also a half pair, which is cleared whole). */
  hasLoan: boolean;
}

/**
 * The Prestado columns a change of Estado writes along with `status` (Historia 3.1), the same on the
 * phone and online:
 * - `restore` (a «Deshacer») is written back when the new Estado allows it;
 * - a restore (the row was removed) always writes both columns null: never an old Prestado back;
 * - leaving Tengo, Leyendo and Leído with a Prestado clears it (`cleared`, said in the Toast);
 * - a Prestado kept while the stored Estado was Quiero or Abandonado (an app of protocol 1 left it,
 *   hidden) is cleared silently.
 * Empty when the Prestado stays as it is.
 */
export function loanChangeFor(
  row: LoanRowState,
  status: ReadingStatus,
  restore?: Loan,
): { columns: Record<string, SqlValue>; cleared: Loan | null } {
  const none = { columns: {}, cleared: null };
  if (restore && canBeLoaned(status)) {
    return !row.deleted && sameLoan(row.loan, restore) ? none : { columns: loanColumns(restore), cleared: null };
  }
  if (row.deleted) return { columns: loanColumns(null), cleared: row.loan };
  if (!row.hasLoan) return none;
  if (!canBeLoaned(status)) return { columns: loanColumns(null), cleared: row.loan };
  if (!canBeLoaned(row.status as ReadingStatus)) return { columns: loanColumns(null), cleared: null };
  return none;
}

function loanRowState(row: NonNullable<CurrentRow>): LoanRowState {
  return {
    status: row.status,
    deleted: row.deleted_at !== null,
    loan: loanFromColumns(row.loaned_to, row.loaned_since),
    hasLoan: row.loaned_to !== null || row.loaned_since !== null,
  };
}

/**
 * Writes the Estado of the Reader's row for `bookId` (normalized ids): new, another Estado, or
 * back from removed. `row` is the current row, read in the same transaction.
 */
async function writeStatus(
  tx: WriteTransaction,
  userId: string,
  bookId: string,
  id: string,
  row: CurrentRow,
  status: ReadingStatus,
  restoreLoan?: Loan,
): Promise<SaveOutcome> {
  if (!row) {
    await tx.writeRow({
      table: 'user_books',
      id,
      op: 'upsert',
      insert: { user_id: userId, book_id: bookId, created_at: tx.now },
      changes: { status },
    });
    return { userBookId: id, change: 'created' };
  }
  const loan = loanChangeFor(loanRowState(row), status, restoreLoan);
  const cleared = loan.cleared ? { clearedLoan: loan.cleared } : {};
  if (row.deleted_at !== null) {
    // Only a restore brings a removed row back (AD-3: the soft delete is sticky).
    await tx.writeRow({
      table: 'user_books',
      id,
      op: 'restore',
      changes: { status, deleted_at: null, ...loan.columns },
    });
    return { userBookId: id, change: 'restored', ...cleared };
  }
  if (row.status === status && Object.keys(loan.columns).length === 0) return { userBookId: id, change: 'unchanged' };
  // One write (one outbox entry) with the Estado and, when it changes, the Prestado.
  await tx.writeRow({ table: 'user_books', id, op: 'upsert', changes: { status, ...loan.columns } });
  return { userBookId: id, change: 'status', ...cleared };
}

/**
 * Writes the Prestado of the Reader's row `id` (`loan`, or null to clear it), inside the caller's
 * transaction. Null when the row is missing or removed; `loan_not_allowed` / `loan_invalid` as
 * codes.
 */
async function writeLoan(
  tx: WriteTransaction,
  id: string,
  wanted: Loan | null,
): Promise<LoanOutcome | null | 'loan_not_allowed' | 'loan_invalid'> {
  const row = await readRow(tx, id);
  if (!row || row.deleted_at !== null) return null;
  const previous = loanFromColumns(row.loaned_to, row.loaned_since);
  // Checked against the stored date: an unchanged one is fine even if it is «tomorrow» here.
  const loan = wanted ? checkedLoan(wanted, previous?.since) : null;
  if (wanted && !loan) return 'loan_invalid';
  if (loan === null) {
    // Nothing to clear (also a half pair: it is written whole, to null).
    if (row.loaned_to === null && row.loaned_since === null) return { userBookId: id, change: 'unchanged', previous };
    await tx.writeRow({ table: 'user_books', id, op: 'upsert', changes: loanColumns(null) });
    return { userBookId: id, change: 'returned', previous };
  }
  if (!canBeLoaned(row.status as ReadingStatus)) return 'loan_not_allowed';
  if (sameLoan(previous, loan)) return { userBookId: id, change: 'unchanged', previous };
  await tx.writeRow({ table: 'user_books', id, op: 'upsert', changes: loanColumns(loan) });
  return { userBookId: id, change: 'loaned', previous };
}

/**
 * A Prestado as the repositories accept it, checked again (the screens check it first): up to
 * today + 1 like the server (a phone east of UTC), or the stored date unchanged.
 */
export function checkedLoan(loan: Loan, stored?: string | null, now: Date = new Date()): Loan | null {
  const checked = validateLoan(loan, localDate(now), { stored, slackDays: 1 });
  return checked.ok ? checked.loan : null;
}

/**
 * Removes the row `id` of `user_books` and its children (`childTables`, by `user_book_id`) with op
 * `delete`, all with the same `deleted_at` (the write's clock), inside the caller's transaction.
 * The children go first, so the server never sees a live child of a removed row.
 */
export async function removeUserBook(
  tx: WriteTransaction,
  id: string,
  childTables: readonly SyncedTable[] = USER_BOOK_CHILD_TABLES,
): Promise<void> {
  const deletedAt = tx.now;
  for (const table of childTables) {
    const children = await tx.db.getAllAsync<{ id: string }>(
      `SELECT id FROM ${table} WHERE user_book_id = ? AND deleted_at IS NULL ORDER BY id`,
      [id],
    );
    for (const child of children) {
      await tx.writeRow({ table, id: child.id, op: 'delete', changes: { deleted_at: deletedAt } });
    }
  }
  // Its Prestado goes with it, in the same write (Historia 3.1).
  const loan = await tx.db.getFirstAsync<{ loaned_to: string | null; loaned_since: string | null }>(
    'SELECT loaned_to, loaned_since FROM user_books WHERE id = ?',
    [id],
  );
  const clear = loan && (loan.loaned_to !== null || loan.loaned_since !== null) ? loanColumns(null) : {};
  await tx.writeRow({ table: 'user_books', id, op: 'delete', changes: { deleted_at: deletedAt, ...clear } });
}

const CATALOG_BOOK_COLUMNS =
  'id, isbn13, title, subtitle, publisher, published_year, page_count, cover_url, language, moderation_status, created_by, local_cover_uri, submit_state';

/** A photo kept on the device (`data:` of a Libro created by hand), shown before the uploaded one. */
function localCover(value: unknown): string | null {
  return typeof value === 'string' && value.startsWith('data:image/') ? value : null;
}

/**
 * The Libro book-submit accepted (Historia 2.9), as the local Catálogo keeps it: the server's data
 * (the existing Libro when that ISBN was already there), its moderation and creator; it is no longer
 * in review nor rejected. When it is not the Reader's own pending Libro, their photo is not used:
 * it is forgotten on the device and its `covers` entries still waiting are returned (`seq`), for the
 * caller to settle (Storage only takes it from the creator of a pending Libro).
 */
export async function applySubmittedBook(tx: WriteTransaction, book: CatalogBook, userId: string): Promise<number[]> {
  const bookId = normalizeId(book.id);
  await copyCatalogBook(tx, book, bookId);
  await tx.db.runAsync('UPDATE books SET submit_state = NULL WHERE id = ?', [bookId]);
  const own = book.moderationStatus === 'pending' && book.createdBy === normalizeId(userId);
  if (own) return [];
  await tx.db.runAsync('UPDATE books SET local_cover_uri = NULL WHERE id = ?', [bookId]);
  const rows = await tx.db.getAllAsync<{ seq: number }>(
    `SELECT seq FROM outbox WHERE "table" = 'covers' AND row_id = ? ORDER BY seq`,
    [bookId],
  );
  return rows.map((row) => Number(row.seq));
}

/** The photo of a Libro kept on the device, if any. */
async function localPhoto(tx: WriteTransaction, bookId: string): Promise<string | null> {
  const row = await tx.db.getFirstAsync<{ local_cover_uri: string | null }>(
    'SELECT local_cover_uri FROM books WHERE id = ?',
    [bookId],
  );
  return localCover(row?.local_cover_uri);
}

/** Whether book-submit refused this Libro for good (its submit is in `outbox_dead`). */
async function submitRefused(tx: WriteTransaction, bookId: string): Promise<boolean> {
  const row = await tx.db.getFirstAsync<{ seq: number }>(
    `SELECT seq FROM outbox_dead WHERE "table" = 'books' AND row_id = ? LIMIT 1`,
    [bookId],
  );
  return row !== null;
}

/** The repository of `userId`'s Biblioteca over their SQLite database. */
export function createLocalUserBookRepository(
  db: Database,
  userId: string,
  enqueueWrite: EnqueueWrite = defaultEnqueueWrite,
  childTables: readonly SyncedTable[] = USER_BOOK_CHILD_TABLES,
): UserBookRepository {
  const user = normalizeId(userId);

  async function loanWrite(rawBookId: string, loan: Loan | null): Promise<Result<LoanOutcome>> {
    const target = userBookIdOrNull(user, normalizeId(rawBookId));
    if (!target) return err(appError('library_row_missing'));
    const written = await enqueueWrite(db, (tx) => writeLoan(tx, target, loan));
    if (!written.ok) return written;
    if (written.value === null) return err(appError('library_row_missing'));
    if (typeof written.value === 'string') return err(appError(written.value));
    return ok(written.value);
  }

  return {
    saveBook(book, status) {
      return enqueueWrite(db, async (tx) => {
        const bookId = normalizeId(book.id);
        const id = userBookId(user, bookId);
        const row = await readRow(tx, id);
        // Created by hand and refused, but the Catálogo knows it now (Historia 2.9): its rows go up.
        const refused = await submitRefused(tx, bookId);
        // Same Estado: no write at all, not even the Catálogo copy (nothing changes, no one is told).
        if (!refused && isUnchanged(row, status)) return { userBookId: id, change: 'unchanged' as const };
        await copyCatalogBook(tx, book, bookId);
        if (refused) {
          await tx.db.runAsync('UPDATE books SET submit_state = NULL WHERE id = ?', [bookId]);
          await reviveDeadChain(tx, bookId, { covers: false });
          if (isUnchanged(row, status)) return { userBookId: id, change: 'unchanged' as const };
        }
        return writeStatus(tx, user, bookId, id, row, status);
      });
    },
    createCommunityBook(input, status, cover) {
      return enqueueWrite(db, async (tx) => {
        const bookId = input.isbn13 ? bookIdFromIsbn13(input.isbn13) : normalizeId(input.id ?? newBookId());
        const id = userBookId(user, bookId);
        const known = await tx.db.getFirstAsync<{ id: string }>('SELECT id FROM books WHERE id = ?', [bookId]);
        const row = await readRow(tx, id);
        // Refused before: created again, it is sent again (with what the Reader wrote now).
        const again = known !== null && (await submitRefused(tx, bookId));
        if (known && !again) {
          // Already on this device (this ISBN was saved or created before): no second submit, and
          // the photo is not used.
          const coverFailed = cover !== null;
          if (isUnchanged(row, status)) return { userBookId: id, change: 'unchanged' as const, bookId, coverFailed };
          return { ...(await writeStatus(tx, user, bookId, id, row, status)), bookId, coverFailed };
        }
        const book: CatalogBook = {
          id: bookId,
          isbn13: input.isbn13,
          title: input.title,
          subtitle: null,
          authors: input.authors,
          publisher: input.publisher,
          publishedYear: null,
          pageCount: input.pageCount,
          coverUrl: null,
          language: null,
          moderationStatus: 'pending',
          createdBy: user,
        };
        await copyCatalogBook(tx, book, bookId);
        await tx.db.runAsync('UPDATE books SET submit_state = NULL WHERE id = ?', [bookId]);
        if (cover) await tx.db.runAsync('UPDATE books SET local_cover_uri = ? WHERE id = ?', [cover, bookId]);
        const photo = cover ?? (again ? await localPhoto(tx, bookId) : null);
        const request = {
          id: bookId,
          isbn: input.isbn13,
          title: input.title,
          authors: input.authors,
          publisher: input.publisher,
          pageCount: input.pageCount,
          hasCover: photo !== null,
        };
        // In this order (AD-6): the Libro goes to book-submit before the user_books entries that
        // reference it, and its photo after it.
        await tx.addCommand({ table: 'books', rowId: bookId, op: 'submit', columns: submitColumns(request) });
        // Sent again: the rows that died with the refused submit go up behind the new one.
        if (again) await reviveDeadChain(tx, bookId, { covers: false });
        const outcome = isUnchanged(row, status)
          ? { userBookId: id, change: 'unchanged' as const }
          : await writeStatus(tx, user, bookId, id, row, status);
        if (photo) {
          // The request travels with the photo: once uploaded, the Libro is sent again with it.
          await tx.addCommand({
            table: 'covers',
            rowId: bookId,
            op: 'upload',
            columns: { ...submitColumns(request), content_type: 'image/jpeg' },
          });
        }
        return { ...outcome, bookId, coverFailed: false };
      });
    },
    async setStatus(rawBookId, status, options = {}) {
      const restore = options.restoreLoan ? (checkedLoan(options.restoreLoan, options.restoreLoan.since) ?? undefined) : undefined;
      if (options.restoreLoan && !restore) return err(appError('loan_invalid'));
      const written = await enqueueWrite(db, async (tx) => {
        const bookId = normalizeId(rawBookId);
        const id = userBookId(user, bookId);
        const row = await readRow(tx, id);
        // Only an existing row changes: never brought back from removed, nor created, from here.
        if (!row || row.deleted_at !== null) return null;
        return writeStatus(tx, user, bookId, id, row, status, restore);
      });
      if (written.ok && written.value === null) return err(appError('library_row_missing'));
      return written as Result<SaveOutcome>;
    },
    setLoan(rawBookId, loan) {
      return loanWrite(rawBookId, loan);
    },
    clearLoan(rawBookId) {
      return loanWrite(rawBookId, null);
    },
    async removeFromLibrary(rawBookId) {
      const target = userBookIdOrNull(user, normalizeId(rawBookId));
      if (!target) return err(appError('library_row_missing'));
      const removed = await enqueueWrite(db, async (tx) => {
        const id = target;
        const row = await readRow(tx, id);
        if (!row || row.deleted_at !== null) return null;
        await removeUserBook(tx, id, childTables);
        return { userBookId: id, change: 'removed' as const };
      });
      if (removed.ok && removed.value === null) return err(appError('library_row_missing'));
      return removed as Result<RemoveOutcome>;
    },
    async getCatalogBook(rawBookId) {
      if (!normalizeId(rawBookId)) return ok(null);
      try {
        const row = await db.getFirstAsync<Record<string, unknown>>(
          `SELECT ${CATALOG_BOOK_COLUMNS},
             (SELECT json_group_array(name) FROM (
                SELECT a.name AS name FROM book_authors ba JOIN authors a ON a.id = ba.author_id
                WHERE ba.book_id = books.id ORDER BY ba.position
             )) AS authors
           FROM books WHERE id = ? AND deleted_at IS NULL`,
          [normalizeId(rawBookId)],
        );
        const found = row ? catalogBookFromRow(row, parseAuthors(row.authors)) : null;
        const cover = localCover(row?.local_cover_uri);
        const book = found && cover ? { ...found, coverUrl: cover } : found;
        return ok(book && isSubmitState(row?.submit_state) ? { ...book, submitState: row.submit_state } : book);
      } catch (cause) {
        return err(appError('db_unavailable', cause));
      }
    },
    async getByBookId(bookId) {
      const id = userBookIdOrNull(user, bookId);
      // Not an id (a bad link): no such Libro.
      if (!id) return ok(null);
      try {
        const row = await db.getFirstAsync<Record<string, unknown>>(
          `SELECT ${USER_BOOK_COLUMNS} FROM user_books WHERE id = ? AND deleted_at IS NULL`,
          [id],
        );
        return ok(userBookFromRow(row));
      } catch (cause) {
        return err(appError('db_unavailable', cause));
      }
    },
    async listLibrary() {
      try {
        const rows = await db.getAllAsync<Record<string, unknown>>(
          `SELECT ${USER_BOOK_COLUMNS
            .split(', ')
            .map((column) => `ub.${column}`)
            .join(', ')},
             b.title AS book_title, b.published_year AS book_published_year,
             coalesce(b.local_cover_uri, b.cover_url) AS book_cover_url, b.language AS book_language,
             (SELECT json_group_array(name) FROM (
                SELECT a.name AS name FROM book_authors ba JOIN authors a ON a.id = ba.author_id
                WHERE ba.book_id = ub.book_id ORDER BY ba.position
             )) AS book_authors
           FROM user_books ub JOIN books b ON b.id = ub.book_id
           WHERE ub.user_id = ? AND ub.deleted_at IS NULL
           ORDER BY ub.created_at DESC, ub.id`,
          [user],
        );
        return ok(rows.flatMap((row) => entryFromRow(row)));
      } catch (cause) {
        return err(appError('db_unavailable', cause));
      }
    },
  };
}

function parseAuthors(value: unknown): string[] {
  if (typeof value !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value : null);
const integer = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;

/**
 * A Libro of the Catálogo from a `snake_case` `books` row (SQLite or Supabase) and its authors in
 * order. Null without an id or a title. Only https covers are kept (else the text cover is drawn).
 */
export function catalogBookFromRow(row: Record<string, unknown>, authors: string[]): CatalogBook | null {
  const title = text(row.title);
  if (typeof row.id !== 'string' || !title) return null;
  const cover = text(row.cover_url);
  return {
    id: row.id.toLowerCase(),
    isbn13: text(row.isbn13),
    title,
    subtitle: text(row.subtitle),
    authors,
    publisher: text(row.publisher),
    publishedYear: integer(row.published_year),
    pageCount: integer(row.page_count),
    coverUrl: cover && cover.startsWith('https://') ? cover : null,
    language: text(row.language),
    moderationStatus: isModerationStatus(row.moderation_status) ? row.moderation_status : null,
    createdBy: typeof row.created_by === 'string' ? row.created_by.toLowerCase() : null,
  };
}

function entryFromRow(row: Record<string, unknown>): LibraryEntry[] {
  const userBook = userBookFromRow(row);
  if (!userBook || typeof row.book_title !== 'string') return [];
  const year = row.book_published_year;
  return [
    {
      userBook,
      title: row.book_title,
      authors: parseAuthors(row.book_authors),
      publishedYear: typeof year === 'number' && Number.isInteger(year) ? year : null,
      coverUrl: typeof row.book_cover_url === 'string' ? row.book_cover_url : null,
      language: typeof row.book_language === 'string' ? row.book_language : null,
    },
  ];
}
