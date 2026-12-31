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

/** Opens an SQLite database (`:memory:` by default, or a file path) with expo-sqlite's async API. */
export function openNodeDatabase(path = ':memory:'): NodeTestDatabase {
  const raw = new NodeDatabase(path);
  const db: NodeTestDatabase = {
    raw,
    closed: false,
    async execAsync(source: string) {
      raw.exec(source);
    },
    async runAsync(source: string, params: SqlValue[]) {
      return raw.prepare(source).run(...params);
    },
    async getFirstAsync<T>(source: string, params: SqlValue[]) {
      return ((raw.prepare(source).get(...params) as T | undefined) ?? null) as T | null;
    },
    async getAllAsync<T>(source: string, params: SqlValue[]) {
      return raw.prepare(source).all(...params) as T[];
    },
    async closeAsync() {
      raw.close();
      db.closed = true;
    },
    // As expo-sqlite: BEGIN … COMMIT on this connection, ROLLBACK when the task throws.
    async withTransactionAsync(task: () => Promise<void>) {
      await runInTransaction(db, 'BEGIN', task);
    },
    // node:sqlite has a single connection: the exclusive transaction runs on it and `txn` is it.
    async withExclusiveTransactionAsync(task: (txn: Database) => Promise<void>) {
      await runInTransaction(db, 'BEGIN EXCLUSIVE', () => task(db));
    },
  };
  return db;
}
