import { useCallback } from 'react';

import type { CatalogBook } from '@/domain/catalog';
import type { ReadingStatus } from '@/domain/reading-status';
import { appError, err, type Result } from '@/domain/result';
import type { UserBook } from '@/domain/user-book';

import { getDatabaseState, getLibraryRepository } from '../db/session-database';
import type { SaveOutcome } from '../repositories/user-book-repository';
import { useLocalQuery, type LocalQueryState } from './use-local-query';

export type { SaveChange, SaveOutcome } from '../repositories/user-book-repository';

export type UserBookState = LocalQueryState<UserBook | null>;

const TABLES = ['user_books'] as const;

/**
 * The Reader's row for one Libro (`ready` with null when it is not in the Biblioteca), read again
 * whenever `user_books` changes. From SQLite, or from Supabase in online mode. `unavailable` in a
 * locked tab.
 */
export function useUserBook(bookId: string): UserBookState & { reload: () => void } {
  return useLocalQuery(TABLES, bookId, async (userId) => {
    const repository = await getLibraryRepository(userId);
    return repository ? repository.getByBookId(bookId) : null;
  });
}

/**
 * Saves a Libro of the Catálogo in the signed-in Reader's Biblioteca with an Estado (new, another
 * Estado, or back after being removed). With a local database it works without connection
 * (`db_write_failed` when the write failed: nothing was written); in online mode it goes to the
 * server at once (`sync_network`, `sync_unknown`, `sync_rejected`, `app_outdated`,
 * `account_deleted`). `db_unavailable` when there is no Reader or the tab is locked.
 */
export function useSaveBook(): (book: CatalogBook, status: ReadingStatus) => Promise<Result<SaveOutcome>> {
  return useCallback(async (book, status) => {
    const { userId, mode } = getDatabaseState();
    const usable = userId && (mode === 'local' || mode === 'online');
    const repository = usable ? await getLibraryRepository(userId) : null;
    if (!repository) return err(appError('db_unavailable'));
    return repository.saveBook(book, status);
  }, []);
}

/**
 * Sets the Estado of a Libro already in the signed-in Reader's Biblioteca (its Catálogo copy is on
 * the device, or on the server in online mode), through the repository: the write queue and the
 * outbox with a local database (works without connection), or `sync_push` at once in online mode.
 * Same errors as `useSaveBook`. Undoing is just another call with the previous Estado.
 */
export function useSetStatus(): (bookId: string, status: ReadingStatus) => Promise<Result<SaveOutcome>> {
  return useCallback(async (bookId, status) => {
    const { userId, mode } = getDatabaseState();
    const usable = userId && (mode === 'local' || mode === 'online');
    const repository = usable ? await getLibraryRepository(userId) : null;
    if (!repository) return err(appError('db_unavailable'));
    return repository.setStatus(bookId, status);
  }, []);
}
