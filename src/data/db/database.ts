/**
 * The part of expo-sqlite's `SQLiteDatabase` that src/data uses. expo-sqlite's database satisfies
 * it as is; tests use an adapter over Node's `node:sqlite` (src/data/db/__tests__/node-database.ts).
 * Keep this small: every method added here must also exist in that adapter.
 */
export type SqlValue = string | number | null;

export interface Database {
  /** Runs one or more statements without parameters (DDL, PRAGMA, BEGIN/COMMIT). */
  execAsync(source: string): Promise<void>;
  /** Runs one statement with parameters (INSERT, UPDATE, DELETE). */
  runAsync(source: string, params: SqlValue[]): Promise<unknown>;
  /** First row of a query, or null. */
  getFirstAsync<T>(source: string, params: SqlValue[]): Promise<T | null>;
  /** All rows of a query. */
  getAllAsync<T>(source: string, params: SqlValue[]): Promise<T[]>;
  closeAsync(): Promise<void>;
  /**
   * Web (write-queue.web.ts): BEGIN, `task`, COMMIT (ROLLBACK if it throws) on this connection.
   * Other statements on the connection may interleave: the write queue keeps writes one at a time.
   */
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
  /**
   * iPhone and Android (write-queue.ts): an exclusive transaction on its own connection; `task`
   * must run every statement on `txn`. Not available on the web (expo-sqlite throws there), so
   * optional: only write-queue.ts calls it.
   */
  withExclusiveTransactionAsync?(task: (txn: Database) => Promise<void>): Promise<void>;
}

/**
 * What opening the Reader's database gave: the database, or why the app runs online only.
 * `unsupported`: a browser without `crossOriginIsolated` (Safari/WebKit, GitHub Pages), where
 * SQLite is never opened. `locked`: another tab of this site already uses the database.
 */
export type OpenedDatabase =
  | { kind: 'local'; db: Database }
  | { kind: 'unsupported' }
  | { kind: 'locked' };

/** File name of a Reader's database: one per `uid`, never shared. */
export function databaseFileName(userId: string): string {
  // Only characters that are safe in a file name on every platform (uids are UUIDs).
  return `library-${userId.replace(/[^A-Za-z0-9-]/g, '_')}.db`;
}
