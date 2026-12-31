import type { Database, SqlValue } from './database';
import type { OutboxOp, OutboxTable, SyncedTable, WriteTransaction } from './write-queue-core';

/** A pending write, as the write queue froze it (Historia 2.3). */
export interface OutboxEntry {
  seq: number;
  table: OutboxTable;
  rowId: string;
  op: OutboxOp;
  /** The columns the write changed, with their values at that moment. */
  columns: Record<string, SqlValue>;
  /** The phone's clock of the write: the `field_clock` of every column it carries. */
  createdAt: string;
}

/** What the server said about one entry (see src/data/sync/entry.ts). */
export type OutboxSettlement =
  | { seq: number; status: 'applied' | 'stale' }
  | { seq: number; status: 'rejected'; code: string };

/**
 * An entry moved to `outbox_dead`: only its table and the server's code (no ids, no values).
 * `outbox_dead` itself keeps the entry's frozen columns — personal data such as a Prestado's name
 * (`loaned_to`, Historia 3.1) — on this device only: they must never be reported (analytics, logs,
 * error reports); report this shape instead.
 */
export interface DeadEntry {
  table: OutboxTable;
  code: string;
}

/** Refused `lists` entries whose name another of the Reader's Listas has (Historia 3.2). */
export async function countDeadListNames(db: Database): Promise<number> {
  const row = await db.getFirstAsync<{ count: number }>(
    `SELECT count(*) AS count FROM outbox_dead WHERE "table" = 'lists' AND error_code = 'duplicate_name'`,
    [],
  );
  return Number(row?.count ?? 0);
}

export interface OutboxCounts {
  /** Writes not uploaded yet. */
  pending: number;
  /** Writes the server refused for good (Perfil and Biblioteca tell the Reader). */
  dead: number;
}

function parseColumns(value: unknown): Record<string, SqlValue> | null {
  if (typeof value !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    return parsed as Record<string, SqlValue>;
  } catch {
    return null;
  }
}

/**
 * The oldest pending writes, in `seq` order, at most `limit`. An entry whose frozen columns cannot
 * be read is returned with empty columns: the server rejects it (`invalid_entry`) and it goes to
 * `outbox_dead` instead of blocking the ones after it.
 */
export async function readOutboxBatch(
  db: Database,
  limit: number,
  /**
   * Libros created by hand whose submit waits (another Reader's is in review, or too many today):
   * their `books`, `covers` and `user_books` entries are left out of this batch.
   */
  waitingBooks: readonly string[] = [],
): Promise<OutboxEntry[]> {
  const list = waitingBooks.map(() => '?').join(', ');
  const skip = waitingBooks.length
    ? `WHERE NOT (
         ("table" IN ('books', 'covers') AND row_id IN (${list}))
         OR ("table" = 'user_books' AND (
               coalesce(CASE WHEN json_valid(columns) THEN json_extract(columns, '$.book_id') END IN (${list}), 0)
               OR row_id IN (SELECT id FROM user_books WHERE book_id IN (${list})))))`
    : '';
  const rows = await db.getAllAsync<{
    seq: number;
    table: string;
    row_id: string;
    op: string;
    columns: string;
    created_at: string;
  }>(`SELECT seq, "table", row_id, op, columns, created_at FROM outbox ${skip} ORDER BY seq LIMIT ?`, [
    ...waitingBooks,
    ...waitingBooks,
    ...waitingBooks,
    limit,
  ]);
  return rows.map((row) => ({
    seq: Number(row.seq),
    table: row.table as OutboxTable,
    rowId: row.row_id,
    op: row.op as OutboxOp,
    columns: parseColumns(row.columns) ?? {},
    createdAt: row.created_at,
  }));
}

/**
 * Settles uploaded entries in one transaction (the write queue's): `applied` and `stale` leave the
 * outbox (the server has them, or something newer); `rejected` moves to `outbox_dead` with its
 * code. Entries already gone (settled before) are skipped. Returns the ones moved to `outbox_dead`.
 *
 * Listas (Historia 3.2): an applied `lists` entry with a name means the server took that name, so
 * an earlier `duplicate_name` refusal of the same Lista is forgotten; a refusal of a Lista already
 * deleted here is dropped (nothing left to fix).
 */
export async function settleOutbox(tx: WriteTransaction, settlements: OutboxSettlement[]): Promise<DeadEntry[]> {
  const dead: DeadEntry[] = [];
  for (const settlement of settlements) {
    if (settlement.status === 'applied') {
      const entry = await tx.db.getFirstAsync<{ table: string; row_id: string; columns: string }>(
        'SELECT "table", row_id, columns FROM outbox WHERE seq = ?',
        [settlement.seq],
      );
      if (entry?.table === 'lists' && 'name' in (parseColumns(entry.columns) ?? {})) {
        await tx.db.runAsync(
          `DELETE FROM outbox_dead WHERE "table" = 'lists' AND row_id = ? AND error_code = 'duplicate_name'`,
          [entry.row_id],
        );
      }
    }
    if (settlement.status === 'rejected') {
      const row = await tx.db.getFirstAsync<{ table: string; row_id: string }>(
        'SELECT "table", row_id FROM outbox WHERE seq = ?',
        [settlement.seq],
      );
      if (!row) continue;
      const gone =
        row.table === 'lists' &&
        (await tx.db.getFirstAsync<{ id: string }>('SELECT id FROM lists WHERE id = ? AND deleted_at IS NOT NULL', [
          row.row_id,
        ])) !== null;
      if (gone) {
        await tx.db.runAsync('DELETE FROM outbox WHERE seq = ?', [settlement.seq]);
        continue;
      }
      await tx.db.runAsync(
        `INSERT OR REPLACE INTO outbox_dead (seq, "table", row_id, op, columns, created_at, failed_at, error_code)
         SELECT seq, "table", row_id, op, columns, created_at, ?, ? FROM outbox WHERE seq = ?`,
        [tx.now, settlement.code, settlement.seq],
      );
      dead.push({ table: row.table as OutboxTable, code: settlement.code });
    }
    await tx.db.runAsync('DELETE FROM outbox WHERE seq = ?', [settlement.seq]);
  }
  tx.touch('outbox');
  return dead;
}

/** How many writes are pending and how many the server refused. */
export async function countOutbox(db: Database): Promise<OutboxCounts> {
  const row = await db.getFirstAsync<{ pending: number; dead: number }>(
    'SELECT (SELECT count(*) FROM outbox) AS pending, (SELECT count(*) FROM outbox_dead) AS dead',
    [],
  );
  return { pending: Number(row?.pending ?? 0), dead: Number(row?.dead ?? 0) };
}

/**
 * The columns of a row that still wait in the outbox (any pending entry for it). The download
 * never overwrites them (AD-3): the upload settles them on the server by LWW.
 */
export async function pendingColumns(db: Database, table: SyncedTable, rowId: string): Promise<Set<string>> {
  const rows = await db.getAllAsync<{ columns: string }>(
    'SELECT columns FROM outbox WHERE "table" = ? AND row_id = ?',
    [table, rowId],
  );
  const names = new Set<string>();
  for (const row of rows) for (const name of Object.keys(parseColumns(row.columns) ?? {})) names.add(name);
  return names;
}

/** The code of the entries that waited for a Libro whose `book-submit` was refused for good. */
export const BOOK_SUBMIT_FAILED = 'book_submit_failed';

/**
 * The Libro an entry depends on, when it may be one created by hand (Historia 2.9): a `covers`
 * entry's own row id; a `user_books` entry's frozen `book_id`, or else its local row's. Null for
 * the rest.
 */
async function entryBookId(db: Database, entry: OutboxEntry): Promise<string | null> {
  if (entry.table === 'covers') return entry.rowId;
  if (entry.table !== 'user_books') return null;
  if (typeof entry.columns.book_id === 'string') return entry.columns.book_id;
  const row = await db.getFirstAsync<{ book_id: string }>('SELECT book_id FROM user_books WHERE id = ?', [entry.rowId]);
  return row?.book_id ?? null;
}

/**
 * Which entries cannot go up because of the Libro created by hand they depend on: `dead` when its
 * `books`/`submit` entry was refused for good (it is in `outbox_dead`), `waiting` when that entry is
 * still pending before them (a smaller `seq`). Entries that depend on nothing are not in the map.
 */
export async function submitDependencies(
  db: Database,
  entries: OutboxEntry[],
): Promise<Map<number, 'dead' | 'waiting'>> {
  const blocked = new Map<number, 'dead' | 'waiting'>();
  for (const entry of entries) {
    const bookId = await entryBookId(db, entry);
    if (!bookId) continue;
    const pending = await db.getFirstAsync<{ seq: number }>(
      `SELECT seq FROM outbox WHERE "table" = 'books' AND row_id = ? AND seq < ? ORDER BY seq LIMIT 1`,
      [bookId, entry.seq],
    );
    if (pending) {
      blocked.set(entry.seq, 'waiting');
      continue;
    }
    // Refused for good, unless the Catálogo knows the Libro now (approved, saved from it).
    const failed = await db.getFirstAsync<{ seq: number }>(
      `SELECT seq FROM outbox_dead WHERE "table" = 'books' AND row_id = ?
         AND NOT EXISTS (SELECT 1 FROM books WHERE id = ? AND moderation_status = 'approved')
       LIMIT 1`,
      [bookId, bookId],
    );
    if (failed) blocked.set(entry.seq, 'dead');
  }
  return blocked;
}

/**
 * The pending entries that depend on the Libro `bookId` created by hand: its photo (`covers`) and
 * every `user_books` entry that references it, in `seq` order.
 */
export async function submitDependents(db: Database, bookId: string): Promise<number[]> {
  const rows = await db.getAllAsync<{ seq: number }>(
    `SELECT seq FROM outbox
     WHERE ("table" = 'covers' AND row_id = ?)
        OR ("table" = 'user_books' AND (
              coalesce(CASE WHEN json_valid(columns) THEN json_extract(columns, '$.book_id') END = ?, 0)
              OR row_id IN (SELECT id FROM user_books WHERE book_id = ?)))
     ORDER BY seq`,
    [bookId, bookId, bookId],
  );
  return rows.map((row) => Number(row.seq));
}

/** The pending `covers` entries of a Libro (its photo waiting to go up). */
export async function pendingCoverEntries(db: Database, bookId: string): Promise<number[]> {
  const rows = await db.getAllAsync<{ seq: number }>(
    `SELECT seq FROM outbox WHERE "table" = 'covers' AND row_id = ? ORDER BY seq`,
    [bookId],
  );
  return rows.map((row) => Number(row.seq));
}

/** Which of these entries are still in the outbox (an earlier step of the run may have settled them). */
export async function stillPending(db: Database, seqs: number[]): Promise<Set<number>> {
  if (seqs.length === 0) return new Set();
  const rows = await db.getAllAsync<{ seq: number }>(
    `SELECT seq FROM outbox WHERE seq IN (${seqs.map(() => '?').join(', ')})`,
    seqs,
  );
  return new Set(rows.map((row) => Number(row.seq)));
}

/**
 * Brings back to the outbox, after everything pending, the entries of a Libro created by hand that
 * died with its refused submit (its `user_books` entries and, with `covers`, its photo), in their
 * order, and forgets the dead submit itself: the Libro is being sent again (a new submit was just
 * queued) or the Catálogo knows it now (saved from catalog-lookup). Inside the caller's
 * transaction.
 */
export async function reviveDeadChain(tx: WriteTransaction, bookId: string, options: { covers: boolean }): Promise<void> {
  const tables = options.covers ? `('user_books', 'covers')` : `('user_books')`;
  const chain = `(("table" = 'covers' AND row_id = ?)
      OR ("table" = 'user_books' AND (
            coalesce(CASE WHEN json_valid(columns) THEN json_extract(columns, '$.book_id') END = ?, 0)
            OR row_id IN (SELECT id FROM user_books WHERE book_id = ?))))`;
  await tx.db.runAsync(
    `INSERT INTO outbox ("table", row_id, op, columns, created_at)
     SELECT "table", row_id, op, columns, created_at FROM outbox_dead
     WHERE "table" IN ${tables} AND ${chain} ORDER BY seq`,
    [bookId, bookId, bookId],
  );
  await tx.db.runAsync(`DELETE FROM outbox_dead WHERE ("table" = 'books' AND row_id = ?) OR ${chain}`, [
    bookId,
    bookId,
    bookId,
    bookId,
  ]);
  tx.touch('outbox');
}
