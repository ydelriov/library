// Test adapter: the part of expo-sqlite's database that src/data uses (src/data/db/database.ts),
// on top of Node's built-in `node:sqlite`. Not a test file itself (no `.test.` in the name).
import type { DatabaseSync } from 'node:sqlite';

import type { Database, SqlValue } from '../database';

// eslint-disable-next-line @typescript-eslint/no-require-imports -- jest-expo's resolver does not handle the `node:sqlite` import form
const { DatabaseSync: NodeDatabase } = require('node:sqlite') as typeof import('node:sqlite');

export interface NodeTestDatabase extends Database {
  /** The underlying node:sqlite connection, for assertions. */
  raw: DatabaseSync;
  closed: boolean;
}

async function runInTransaction(db: Database, begin: string, task: () => Promise<void>): Promise<void> {
  await db.execAsync(begin);
  try {
    await task();
    await db.execAsync('COMMIT');
  } catch (cause) {
    try {
      await db.execAsync('ROLLBACK');
    } catch {
      // Already rolled back.
    }
    throw cause;
  }
}

type Statements = Pick<Database, 'execAsync' | 'runAsync' | 'getFirstAsync' | 'getAllAsync'>;

/** expo-sqlite's statement methods over the raw node:sqlite connection. */
function statements(raw: DatabaseSync, check: () => void = () => {}): Statements {
  return {
    async execAsync(source: string) {
      check();
      raw.exec(source);
    },
    async runAsync(source: string, params: SqlValue[]) {
      check();
      return raw.prepare(source).run(...params);
    },
    async getFirstAsync<T>(source: string, params: SqlValue[]) {
      check();
      return ((raw.prepare(source).get(...params) as T | undefined) ?? null) as T | null;
    },
    async getAllAsync<T>(source: string, params: SqlValue[]) {
      check();
      return raw.prepare(source).all(...params) as T[];
    },
  };
}

/** Opens an SQLite database (`:memory:` by default, or a file path) with expo-sqlite's async API. */
export function openNodeDatabase(path = ':memory:'): NodeTestDatabase {
  const raw = new NodeDatabase(path);
  // While an exclusive transaction is open, its own connection (`txn`) is the only one that may
  // run statements: like expo-sqlite, where any other write gets «database is locked». The tests
  // treat every statement on the main connection as a mistake, so misuse shows up.
  let exclusiveOpen = false;
  const notLocked = () => {
    if (exclusiveOpen) throw new Error('database is locked (an exclusive transaction is open)');
  };
  const db: NodeTestDatabase = {
    raw,
    closed: false,
    ...statements(raw, notLocked),
    async closeAsync() {
      notLocked();
      raw.close();
      db.closed = true;
    },
    // As expo-sqlite: BEGIN … COMMIT on this connection, ROLLBACK when the task throws.
    async withTransactionAsync(task: () => Promise<void>) {
      await runInTransaction(db, 'BEGIN', task);
    },
    // As expo-sqlite on the phone: `txn` is a distinct connection object (here over the same raw
    // connection); the main one refuses statements until the transaction ends.
    async withExclusiveTransactionAsync(task: (txn: Database) => Promise<void>) {
      notLocked();
      const txn: Database = {
        ...statements(raw),
        async closeAsync() {
          throw new Error('Close the main connection, not the transaction');
        },
        async withTransactionAsync() {
          throw new Error('No nested transactions');
        },
      };
      raw.exec('BEGIN EXCLUSIVE');
      exclusiveOpen = true;
      try {
        await task(txn);
        raw.exec('COMMIT');
      } catch (cause) {
        try {
          raw.exec('ROLLBACK');
        } catch {
          // Already rolled back.
        }
        throw cause;
      } finally {
        exclusiveOpen = false;
      }
    },
  };
  return db;
}
