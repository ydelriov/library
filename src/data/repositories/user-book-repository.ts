import type { CatalogBook } from '@/domain/catalog';
import { authorIdFromName, userBookId } from '@/domain/ids';
import type { ReadingStatus } from '@/domain/reading-status';
import { appError, err, ok, type Result } from '@/domain/result';
import type { LibraryEntry, UserBook } from '@/domain/user-book';

import { userBookFromRow } from '../db/case';
import type { Database } from '../db/database';
import { enqueueWrite as defaultEnqueueWrite, type WriteTransaction } from '../db/write-queue';

/**
 * What saving did: `created` (new in the Biblioteca), `status` (another Estado), `restored` (it had
 * been removed and comes back) or `unchanged` (already there with that Estado: nothing written).
 */
export type SaveChange = 'created' | 'status' | 'restored' | 'unchanged';

export interface SaveOutcome {
  userBookId: string;
  change: SaveChange;
}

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
   * Sets the Estado of a Libro already in the Biblioteca (its row exists and is not removed). Never
   * creates nor restores a row: a missing or removed one fails with `library_row_missing`.
   */
  setStatus(bookId: string, status: ReadingStatus): Promise<Result<SaveOutcome>>;
  /** The Reader's row for this Libro, or null when it is not in the Biblioteca (or was removed). */
  getByBookId(bookId: string): Promise<Result<UserBook | null>>;
  /** The Biblioteca, most recently added first. */
  listLibrary(): Promise<Result<LibraryEntry[]>>;
}

type EnqueueWrite = typeof defaultEnqueueWrite;

const USER_BOOK_COLUMNS =
  'id, user_id, book_id, status, created_at, client_updated_at, field_clock, server_seq, deleted_at';

/**
 * Copies the Libro and its authors (in order) to the local Catálogo. Not synced: read-only data.
 * Saving a Libro and the download (src/data/sync/pull.ts) both write it this way.
 */
export async function copyCatalogBook(tx: WriteTransaction, book: CatalogBook, bookId: string): Promise<void> {
  await tx.db.runAsync(
    `INSERT INTO books (id, isbn13, title, subtitle, publisher, published_year, page_count, cover_url, language)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       isbn13 = excluded.isbn13,
       title = excluded.title,
       subtitle = excluded.subtitle,
       publisher = excluded.publisher,
       published_year = excluded.published_year,
       page_count = excluded.page_count,
       cover_url = excluded.cover_url,
       language = excluded.language`,
    [
      bookId,
      book.isbn13,
      book.title,
      book.subtitle,
      book.publisher,
      book.publishedYear,
      book.pageCount,
      book.coverUrl,
      book.language,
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

/** Ids as stored: trimmed and lowercase (UUIDs compare without case). */
function normalizeId(id: string): string {
  return id.trim().toLowerCase();
}

type CurrentRow = { status: string; deleted_at: string | null } | null;

function readRow(tx: WriteTransaction, id: string): Promise<CurrentRow> {
  return tx.db.getFirstAsync<{ status: string; deleted_at: string | null }>(
    'SELECT status, deleted_at FROM user_books WHERE id = ?',
    [id],
  );
}

/** Already in the Biblioteca with this Estado: nothing to write. */
function isUnchanged(row: CurrentRow, status: ReadingStatus): boolean {
  return row !== null && row.deleted_at === null && row.status === status;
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
  if (row.deleted_at !== null) {
    // Only a restore brings a removed row back (AD-3: the soft delete is sticky).
    await tx.writeRow({ table: 'user_books', id, op: 'restore', changes: { status, deleted_at: null } });
    return { userBookId: id, change: 'restored' };
  }
  if (row.status === status) return { userBookId: id, change: 'unchanged' };
  await tx.writeRow({ table: 'user_books', id, op: 'upsert', changes: { status } });
  return { userBookId: id, change: 'status' };
}

/** The repository of `userId`'s Biblioteca over their SQLite database. */
export function createLocalUserBookRepository(
  db: Database,
  userId: string,
  enqueueWrite: EnqueueWrite = defaultEnqueueWrite,
): UserBookRepository {
  const user = normalizeId(userId);
  return {
    saveBook(book, status) {
      return enqueueWrite(db, async (tx) => {
        const bookId = normalizeId(book.id);
        const id = userBookId(user, bookId);
        const row = await readRow(tx, id);
        // Same Estado: no write at all, not even the Catálogo copy (nothing changes, no one is told).
        if (isUnchanged(row, status)) return { userBookId: id, change: 'unchanged' as const };
        await copyCatalogBook(tx, book, bookId);
        return writeStatus(tx, user, bookId, id, row, status);
      });
    },
    async setStatus(rawBookId, status) {
      const written = await enqueueWrite(db, async (tx) => {
        const bookId = normalizeId(rawBookId);
        const id = userBookId(user, bookId);
        const row = await readRow(tx, id);
        // Only an existing row changes: never brought back from removed, nor created, from here.
        if (!row || row.deleted_at !== null) return null;
        return writeStatus(tx, user, bookId, id, row, status);
      });
      if (written.ok && written.value === null) return err(appError('library_row_missing'));
      return written as Result<SaveOutcome>;
    },
    async getByBookId(bookId) {
      try {
        const row = await db.getFirstAsync<Record<string, unknown>>(
          `SELECT ${USER_BOOK_COLUMNS} FROM user_books WHERE id = ? AND deleted_at IS NULL`,
          [userBookId(user, bookId)],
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
             b.cover_url AS book_cover_url, b.language AS book_language,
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
