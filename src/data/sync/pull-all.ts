import { ok, type Result } from '@/domain/result';

import type { Database } from '../db/database';
import type { createWriteQueue } from '../db/write-queue-core';
import {
  LISTS_CURSOR,
  pullLists,
  pullUserBooks,
  readCursor,
  type ListPullSource,
  type PullOutcome,
  type PullSource,
} from './pull';

type EnqueueWrite = ReturnType<typeof createWriteQueue>['enqueueWrite'];

export interface PullAllOptions {
  db: Database;
  userId: string;
  enqueueWrite: EnqueueWrite;
  /**
   * Told once both cursors are read: true when this device downloaded the Biblioteca and the
   * Listas before (its data is here already), false on a first download of either.
   */
  onCursorsRead?: (downloadedBefore: boolean) => void;
  /** Tests: where each download reads from (default: Supabase). */
  sources?: { books?: PullSource; lists?: ListPullSource };
}

/**
 * The whole download of a run: `user_books` (with the Libros they need), then `lists` (Historia
 * 3.2), each with its own cursor. The Listas are downloaded even when the Biblioteca failed (they
 * do not depend on it). The run fails with the first error (the Biblioteca's, else the Listas');
 * it ends well only when both did. Never throws.
 */
export async function pullAll(options: PullAllOptions): Promise<Result<PullOutcome>> {
  const { db, userId, enqueueWrite, onCursorsRead, sources = {} } = options;
  let listsCursor: number | null = null;
  try {
    listsCursor = await readCursor(db, LISTS_CURSOR);
  } catch {
    // Read again by pullLists, which reports the failure.
  }
  const books = await pullUserBooks({
    db,
    userId,
    enqueueWrite,
    source: sources.books,
    onCursorRead: (cursor) => onCursorsRead?.(cursor !== null && listsCursor !== null),
  });
  const lists = await pullLists({ db, userId, enqueueWrite, source: sources.lists });
  if (!books.ok) return books;
  if (!lists.ok) return lists;
  return ok({
    pulled: books.value.pulled + lists.value.pulled,
    skipped: books.value.skipped + lists.value.skipped,
  });
}
