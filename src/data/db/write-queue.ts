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
 * iPhone and Android: each queued write runs in `withExclusiveTransactionAsync`, on its own
 * connection, so no other statement of the app slips into it. See write-queue.web.ts for the
 * browser. Repositories write synced tables only through here.
 */
const queue = createWriteQueue((db, task) => {
  if (!db.withExclusiveTransactionAsync) throw new Error('Exclusive transactions are not available');
  return db.withExclusiveTransactionAsync(task);
});

/** Queues a write (see write-queue-core.ts). Every local write goes through here. */
export const enqueueWrite = queue.enqueueWrite;

/** Waits for the queued writes to finish (sign-out closes the database after this). */
export const drainWrites = queue.drainWrites;
