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
 * whenever `user_books` changes. `unavailable` without a local database.
 */
export function useUserBook(bookId: string): UserBookState & { reload: () => void } {
  return useLocalQuery(TABLES, bookId, async (userId) => {
    const repository = await getLibraryRepository(userId);
    return repository ? repository.getByBookId(bookId) : null;
  });
}

/**
 * Saves a Libro of the Catálogo in the signed-in Reader's Biblioteca with an Estado (new, another
 * Estado, or back after being removed). Works without connection. `db_unavailable` when there is no
 * local database (web online only) or no Reader; `db_write_failed` when the write failed (nothing
 * was written).
 */
export function useSaveBook(): (book: CatalogBook, status: ReadingStatus) => Promise<Result<SaveOutcome>> {
  return useCallback(async (book, status) => {
    const { userId, mode } = getDatabaseState();
    const repository = userId && mode === 'local' ? await getLibraryRepository(userId) : null;
    if (!repository) return err(appError('db_unavailable'));
    return repository.saveBook(book, status);
  }, []);
}
