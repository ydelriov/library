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
  };
  return db;
}
