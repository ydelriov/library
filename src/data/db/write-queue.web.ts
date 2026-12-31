import { createWriteQueue } from './write-queue-core';

export type { OutboxOp, RowWrite, SyncedTable, WriteMutation, WriteTransaction } from './write-queue-core';

/**
 * Browser (SQLite in OPFS): expo-sqlite has no exclusive transactions on the web, so the queue in
 * memory keeps writes one at a time and each runs in `withTransactionAsync` on the only
 * connection. Same behavior as write-queue.ts.
 */
export const enqueueWrite = createWriteQueue((db, task) => db.withTransactionAsync(() => task(db)));
