import type { LibraryEntry } from '@/domain/user-book';

import { getLibraryRepository } from '../db/session-database';
import { useLocalQuery, type LocalQueryState } from './use-local-query';

export type LibraryState = LocalQueryState<LibraryEntry[]>;

const TABLES = ['user_books', 'books'] as const;

/**
 * The signed-in Reader's Biblioteca (most recently added first), read from SQLite (or, in online
 * mode, from Supabase) and read again whenever `user_books` or the local Catálogo changes.
 * `unavailable` in a locked tab.
 */
export function useLibrary(): LibraryState & { reload: () => void } {
  return useLocalQuery(TABLES, 'library', async (userId) => {
    const repository = await getLibraryRepository(userId);
    return repository ? repository.listLibrary() : null;
  });
}
