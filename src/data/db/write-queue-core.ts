import { appError, err, ok, type Result } from '@/domain/result';

import { emitTableChange, type LocalTable } from './change-bus';
import type { Database, SqlValue } from './database';

/** Tables whose rows go up to the server through the outbox (Historia 2.4). */
export type SyncedTable = 'user_books';

const SYNCED_TABLES: readonly SyncedTable[] = ['user_books'];

/** What an outbox entry asks the server to do with the row (AD-2). */
export type OutboxOp = 'upsert' | 'delete' | 'restore';

/** One change to a synced row, as the repositories describe it. Column names are `snake_case`. */
export interface RowWrite {
  table: SyncedTable;
  id: string;
  op: OutboxOp;
  /** The columns this write changes and their new values. */
  changes: Record<string, SqlValue>;
  /**
   * Columns written only when the row does not exist yet (`user_id`, `created_at`…). A new row
   * sends them to the server too: for it every column is a change.
   */
  insert?: Record<string, SqlValue>;
}

/** What a mutation gets inside the transaction. */
export interface WriteTransaction {
  /** Run every statement of the mutation here (on the phone, the transaction's own connection). */
  db: Database;
  /** The phone's clock for this write (ISO 8601 UTC): `client_updated_at` and `field_clock`. */
  now: string;
  /** Writes the row, stamps its changed columns in `field_clock` and adds the outbox entry. */
  writeRow(write: RowWrite): Promise<void>;
  /** Marks a local-only table as changed (e.g. the Catálogo copy), to tell its listeners. */
  touch(table: LocalTable): void;
}

export type WriteMutation<T> = (tx: WriteTransaction) => Promise<T>;

/** How each platform runs one transaction (exclusive connection on the phone, BEGIN on the web). */
export type RunTransaction = (db: Database, task: (txn: Database) => Promise<void>) => Promise<void>;

const COLUMN = /^[a-z][a-z0-9_]*$/;

function parseClock(value: unknown): Record<string, string> {
  if (typeof value !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
    );
  } catch {
    return {};
  }
}

async function writeRow(db: Database, write: RowWrite, now: string): Promise<void> {
  if (!SYNCED_TABLES.includes(write.table)) throw new Error(`Not a synced table: ${write.table}`);
  const existing = await db.getFirstAsync<{ field_clock: unknown }>(
    `SELECT field_clock FROM ${write.table} WHERE id = ?`,
    [write.id],
  );
  // A new row: every column it gets is a change (and goes to the server).
  const written: Record<string, SqlValue> = existing ? { ...write.changes } : { ...write.insert, ...write.changes };
  const names = Object.keys(written);
  if (names.length === 0) throw new Error('A row write must change at least one column');
  for (const name of names) {
    if (!COLUMN.test(name) || ['id', 'client_updated_at', 'field_clock', 'server_seq'].includes(name)) {
      throw new Error(`Column not writable: ${name}`);
    }
  }
  const clock = { ...parseClock(existing?.field_clock), ...Object.fromEntries(names.map((name) => [name, now])) };
  const values = names.map((name) => written[name]);

  if (existing) {
    await db.runAsync(
      `UPDATE ${write.table} SET ${names.map((name) => `${name} = ?`).join(', ')},
         client_updated_at = ?, field_clock = ? WHERE id = ?`,
      [...values, now, JSON.stringify(clock), write.id],
    );
  } else {
    await db.runAsync(
      `INSERT INTO ${write.table} (id, ${names.join(', ')}, client_updated_at, field_clock)
       VALUES (?, ${names.map(() => '?').join(', ')}, ?, ?)`,
      [write.id, ...values, now, JSON.stringify(clock)],
    );
  }
  // Frozen: the values as they are now, as text. A later write never changes a pending entry.
  await db.runAsync(
    'INSERT INTO outbox ("table", row_id, op, columns, created_at) VALUES (?, ?, ?, ?, ?)',
    [write.table, write.id, write.op, JSON.stringify(written), now],
  );
}

/**
 * The single write queue (AD-2): writes run one after the other, each in one transaction that
 * holds the row, its `field_clock` and its outbox entry, so `outbox.seq` follows the order of the
 * writes. Listeners of the changed tables are told only after COMMIT. A failing write changes
 * nothing (`db_write_failed`) and does not stop the next ones.
 */
export function createWriteQueue(runTransaction: RunTransaction) {
  let tail: Promise<unknown> = Promise.resolve();

  return function enqueueWrite<T>(db: Database, mutation: WriteMutation<T>): Promise<Result<T>> {
    const run = async (): Promise<Result<T>> => {
      const touched = new Set<LocalTable>();
      let value: T;
      try {
        let result: { value: T } | null = null;
        await runTransaction(db, async (txn) => {
          const now = new Date().toISOString();
          const tx: WriteTransaction = {
            db: txn,
            now,
            writeRow: async (write) => {
              await writeRow(txn, write, now);
              touched.add(write.table);
            },
            touch: (table) => {
              touched.add(table);
            },
          };
          result = { value: await mutation(tx) };
        });
        if (!result) throw new Error('The transaction did not run');
        value = (result as { value: T }).value;
      } catch (cause) {
        return err(appError('db_write_failed', cause));
      }
      for (const table of touched) emitTableChange(table);
      return ok(value);
    };
    const next = tail.then(run, run);
    tail = next.catch(() => undefined);
    return next;
  };
}
