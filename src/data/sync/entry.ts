import type { SqlValue } from '../db/database';
import type { OutboxOp, SyncedTable } from '../db/write-queue-core';

/**
 * One entry of a `sync_push` batch (Design Notes of Historia 2.4): an outbox entry with the clock of
 * each column it carries. The server applies each column only if its clock is newer than the one
 * it keeps (LWW per column, AD-3). Keys are `snake_case`: they are the server's.
 */
export interface PushEntry {
  seq: number;
  table: SyncedTable;
  row_id: string;
  op: OutboxOp;
  columns: Record<string, SqlValue>;
  field_clock: Record<string, string>;
}

/** What the server did with one entry. `rejected` is permanent: the entry goes to `outbox_dead`. */
export type EntryResult =
  | { seq: number; status: 'applied' | 'stale' }
  | { seq: number; status: 'rejected'; code: string };

/**
 * A pending write as it goes up: every column of an outbox entry was written at the same moment
 * (its `created_at`, the phone's clock of that write), so that is the clock of each one.
 */
export function pushEntry(entry: {
  seq: number;
  table: SyncedTable;
  rowId: string;
  op: OutboxOp;
  columns: Record<string, SqlValue>;
  createdAt: string;
}): PushEntry {
  return {
    seq: entry.seq,
    table: entry.table,
    row_id: entry.rowId,
    op: entry.op,
    columns: entry.columns,
    field_clock: Object.fromEntries(Object.keys(entry.columns).map((name) => [name, entry.createdAt])),
  };
}
