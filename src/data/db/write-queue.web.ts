import { createWriteQueue } from './write-queue-core';

export type {
  CommandEntry,
  OutboxOp,
  OutboxTable,
  RowOp,
  RowWrite,
  SyncedTable,
  WriteMutation,
  WriteTransaction,
} from './write-queue-core';

/**
 * Browser (SQLite in OPFS): expo-sqlite has no exclusive transactions on the web, so the queue in
 * memory keeps writes one at a time and each runs in `withTransactionAsync` on the only
 * connection. Same behavior as write-queue.ts.
 */
const queue = createWriteQueue((db, task) => db.withTransactionAsync(() => task(db)));

/** Queues a write (see write-queue-core.ts). Every local write goes through here. */
export const enqueueWrite = queue.enqueueWrite;

/** Waits for the queued writes to finish (sign-out closes the database after this). */
export const drainWrites = queue.drainWrites;
