import type { LibraryEntry } from '@/domain/user-book';

import { getLibraryRepository } from '../db/session-database';
import { useLocalQuery, type LocalQueryState } from './use-local-query';

export type LibraryState = LocalQueryState<LibraryEntry[]>;

const TABLES = ['user_books', 'books'] as const;

/**
 * The signed-in Reader's Biblioteca (most recently added first), read from SQLite and read again
 * whenever `user_books` or the local Catálogo changes. `unavailable` without a local database (web
 * online only, Historia 2.4 completes it).
 */
export function useLibrary(): LibraryState & { reload: () => void } {
  return useLocalQuery(TABLES, 'library', async (userId) => {
    const repository = await getLibraryRepository(userId);
    return repository ? repository.listLibrary() : null;
  });
}
