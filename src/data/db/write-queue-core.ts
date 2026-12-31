import { appError, err, ok, type Result } from '@/domain/result';

import { emitTableChange, type LocalTable } from './change-bus';
import type { Database, SqlValue } from './database';

/** Tables whose rows go up to the server through the outbox (Historia 2.4; Listas, Historia 3.2). */
export type SyncedTable = 'user_books' | 'lists';

const SYNCED_TABLES: readonly SyncedTable[] = ['user_books', 'lists'];

/** What an outbox entry of a synced row asks the server to do with it (AD-2). */
export type RowOp = 'upsert' | 'delete' | 'restore';

/**
 * Entries of the outbox that are not a row change (Historia 2.9): `books`/`submit` sends a Libro
 * created by hand to `book-submit` (before the `user_books` entries that reference it) and
 * `covers`/`upload` its photo to Storage (after the submit).
 */
export type CommandTable = 'books' | 'covers';

/** Every table an outbox entry may name. */
export type OutboxTable = SyncedTable | CommandTable;

/** Every operation of an outbox entry. */
export type OutboxOp = RowOp | 'submit' | 'upload';

/** One outbox entry that is not a row change. Its columns are frozen as they are now. */
export type CommandEntry =
  | { table: 'books'; rowId: string; op: 'submit'; columns: Record<string, SqlValue> }
  | { table: 'covers'; rowId: string; op: 'upload'; columns: Record<string, SqlValue> };

/** One change to a synced row, as the repositories describe it. Column names are `snake_case`. */
export interface RowWrite {
  table: SyncedTable;
  id: string;
  op: RowOp;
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
  /** Adds an outbox entry that is not a row change (`books`/`submit`, `covers`/`upload`). */
  addCommand(entry: CommandEntry): Promise<void>;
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

/**
 * The columns a write may set, per synced table (the same lists as `writable` in the server's
 * `sync_apply_user_book` and `sync_apply_list`): any other is refused before it reaches the outbox.
 * Prestado (Historia 3.1) is `loaned_to` and `loaned_since`, always written together.
 */
export const WRITABLE_COLUMNS: Partial<Record<string, readonly string[]>> = {
  user_books: ['user_id', 'book_id', 'status', 'created_at', 'deleted_at', 'loaned_to', 'loaned_since'],
  lists: ['user_id', 'name', 'created_at', 'deleted_at'],
};

/** Columns written only together (one entry, one clock), so the server never keeps one without the other. */
const COLUMN_PAIRS: readonly (readonly [string, string])[] = [['loaned_to', 'loaned_since']];

/** Columns set once, when the row is created: a later write may never change them. */
const IMMUTABLE_COLUMNS = ['user_id', 'book_id', 'created_at'];

/** Checks that the operation and the columns agree (AD-3: only `restore` undoes a delete). */
function checkOperation(write: RowWrite, exists: boolean): void {
  const touchesDeleted = 'deleted_at' in write.changes || (write.insert !== undefined && 'deleted_at' in write.insert);
  if (write.op === 'upsert' && touchesDeleted) throw new Error('An upsert may not set deleted_at');
  if (write.op === 'delete' && typeof write.changes.deleted_at !== 'string') {
    throw new Error('A delete must set deleted_at');
  }
  if (write.op === 'restore' && !('deleted_at' in write.changes && write.changes.deleted_at === null)) {
    throw new Error('A restore must clear deleted_at');
  }
  if (write.op !== 'upsert' && !exists) throw new Error(`A ${write.op} needs an existing row`);
  if (exists) {
    const fixed = Object.keys(write.changes).find((name) => IMMUTABLE_COLUMNS.includes(name));
    if (fixed) throw new Error(`Column cannot change on an existing row: ${fixed}`);
  }
}

async function writeRow(
  db: Database,
  write: RowWrite,
  now: string,
  syncedTables: readonly string[],
): Promise<void> {
  if (!syncedTables.includes(write.table)) throw new Error(`Not a synced table: ${write.table}`);
  const existing = await db.getFirstAsync<{ field_clock: unknown }>(
    `SELECT field_clock FROM ${write.table} WHERE id = ?`,
    [write.id],
  );
  checkOperation(write, existing !== null);
  // A new row: every column it gets is a change (and goes to the server).
  const written: Record<string, SqlValue> = existing ? { ...write.changes } : { ...write.insert, ...write.changes };
  const names = Object.keys(written);
  if (names.length === 0) throw new Error('A row write must change at least one column');
  const allowed = WRITABLE_COLUMNS[write.table];
  for (const name of names) {
    if (
      !COLUMN.test(name) ||
      ['id', 'client_updated_at', 'field_clock', 'server_seq'].includes(name) ||
      (allowed !== undefined && !allowed.includes(name))
    ) {
      throw new Error(`Column not writable: ${name}`);
    }
  }
  for (const [first, second] of COLUMN_PAIRS) {
    if (names.includes(first) !== names.includes(second)) throw new Error(`Columns written together: ${first}, ${second}`);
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

const COMMANDS: Record<CommandTable, OutboxOp> = { books: 'submit', covers: 'upload' };

async function addCommand(db: Database, entry: CommandEntry, now: string): Promise<void> {
  if (COMMANDS[entry.table] !== entry.op) throw new Error(`Not an outbox command: ${entry.table}/${entry.op}`);
  if (!entry.rowId) throw new Error('An outbox command needs a row id');
  await db.runAsync(
    'INSERT INTO outbox ("table", row_id, op, columns, created_at) VALUES (?, ?, ?, ?, ?)',
    [entry.table, entry.rowId, entry.op, JSON.stringify(entry.columns), now],
  );
}

export interface WriteQueue {
  /** Queues a write: it runs after every write queued before, in one transaction. */
  enqueueWrite<T>(db: Database, mutation: WriteMutation<T>): Promise<Result<T>>;
  /** Waits until every write queued so far has finished (before closing the database). */
  drainWrites(): Promise<void>;
}

/**
 * The single write queue (AD-2): writes run one after the other, each in one transaction that
 * holds the row, its `field_clock` and its outbox entry, so `outbox.seq` follows the order of the
 * writes. Listeners of the changed tables are told only after COMMIT. A failing write changes
 * nothing (`db_write_failed`) and does not stop the next ones.
 */
export function createWriteQueue(
  runTransaction: RunTransaction,
  /** The tables it may write: SYNCED_TABLES (tests add a child table of `user_books`). */
  syncedTables: readonly string[] = SYNCED_TABLES,
): WriteQueue {
  let tail: Promise<unknown> = Promise.resolve();
  // Last time issued, in ms: every write gets a strictly later one, even within the same ms or if
  // the phone's clock goes back, so `field_clock` always orders the writes of this phone.
  let lastNow = 0;
  const nextNow = (): string => {
    const time = Math.max(Date.now(), lastNow + 1);
    lastNow = time;
    return new Date(time).toISOString();
  };

  function enqueueWrite<T>(db: Database, mutation: WriteMutation<T>): Promise<Result<T>> {
    const run = async (): Promise<Result<T>> => {
      const touched = new Set<LocalTable>();
      let value: T;
      try {
        let result: { value: T } | null = null;
        await runTransaction(db, async (txn) => {
          const now = nextNow();
          const tx: WriteTransaction = {
            db: txn,
            now,
            writeRow: async (write) => {
              await writeRow(txn, write, now, syncedTables);
              touched.add(write.table);
              touched.add('outbox');
            },
            addCommand: async (entry) => {
              await addCommand(txn, entry, now);
              touched.add('outbox');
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
  }

  return {
    enqueueWrite,
    drainWrites: () => tail.then(() => undefined),
  };
}
