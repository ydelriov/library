import { createWriteQueue } from './write-queue-core';

export type { OutboxOp, RowWrite, SyncedTable, WriteMutation, WriteTransaction } from './write-queue-core';

/**
 * iPhone and Android: each queued write runs in `withExclusiveTransactionAsync`, on its own
 * connection, so no other statement of the app slips into it. See write-queue.web.ts for the
 * browser. Repositories write synced tables only through here.
 */
export const enqueueWrite = createWriteQueue((db, task) => db.withExclusiveTransactionAsync(task));
