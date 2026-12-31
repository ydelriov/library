import type { Database, SqlValue } from './database';
import type { OutboxOp, SyncedTable, WriteTransaction } from './write-queue-core';

/** A pending write, as the write queue froze it (Historia 2.3). */
export interface OutboxEntry {
  seq: number;
  table: SyncedTable;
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

/** An entry moved to `outbox_dead`: only its table and the server's code (no ids, no values). */
export interface DeadEntry {
  table: SyncedTable;
  code: string;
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
export async function readOutboxBatch(db: Database, limit: number): Promise<OutboxEntry[]> {
  const rows = await db.getAllAsync<{
    seq: number;
    table: string;
    row_id: string;
    op: string;
    columns: string;
    created_at: string;
  }>('SELECT seq, "table", row_id, op, columns, created_at FROM outbox ORDER BY seq LIMIT ?', [limit]);
  return rows.map((row) => ({
    seq: Number(row.seq),
    table: row.table as SyncedTable,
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
 */
export async function settleOutbox(tx: WriteTransaction, settlements: OutboxSettlement[]): Promise<DeadEntry[]> {
  const dead: DeadEntry[] = [];
  for (const settlement of settlements) {
    if (settlement.status === 'rejected') {
      const row = await tx.db.getFirstAsync<{ table: string }>('SELECT "table" FROM outbox WHERE seq = ?', [
        settlement.seq,
      ]);
      if (!row) continue;
      await tx.db.runAsync(
        `INSERT OR REPLACE INTO outbox_dead (seq, "table", row_id, op, columns, created_at, failed_at, error_code)
         SELECT seq, "table", row_id, op, columns, created_at, ?, ? FROM outbox WHERE seq = ?`,
        [tx.now, settlement.code, settlement.seq],
      );
      dead.push({ table: row.table as SyncedTable, code: settlement.code });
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
