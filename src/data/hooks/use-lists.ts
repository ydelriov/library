import { useCallback } from 'react';

import type { ListItem, ReadingList } from '@/domain/list';
import { appError, err, ok, type Result } from '@/domain/result';

import { getDatabaseState, getListRepository } from '../db/session-database';
import type { ListOutcome } from '../repositories/list-repository';
import { useLocalQuery, type LocalQueryState } from './use-local-query';

export type { ListOutcome } from '../repositories/list-repository';

/**
 * The Listas and whether this device downloaded them at least once (`downloaded`: false on a new
 * device before its first download of Listas, when «no Listas» may not be true yet).
 */
export interface ListsSnapshot {
  items: ListItem[];
  downloaded: boolean;
}

export type ListsState = LocalQueryState<ListsSnapshot>;

// `outbox`: a Lista the server refused for its name (in `outbox_dead`) is marked.
const TABLES = ['lists', 'outbox'] as const;

/**
 * The signed-in Reader's live Listas (Historia 3.2), by name, read from SQLite (or, in online
 * mode, from Supabase) and read again whenever `lists` changes (the first download of Listas
 * too). `unavailable` in a locked tab.
 */
export function useLists(): ListsState & { reload: () => void } {
  return useLocalQuery(TABLES, 'lists', async (userId): Promise<Result<ListsSnapshot> | null> => {
    const repository = await getListRepository(userId);
    if (!repository) return null;
    const [items, downloaded] = await Promise.all([repository.listLists(), repository.listsDownloaded()]);
    if (!items.ok) return items;
    if (!downloaded.ok) return downloaded;
    return ok({ items: items.value, downloaded: downloaded.value });
  });
}

/** The Listas of the signed-in Reader, when there is a repository that can write. */
async function writableRepository() {
  const { userId, mode } = getDatabaseState();
  const usable = userId && (mode === 'local' || mode === 'online');
  return usable ? getListRepository(userId) : null;
}

/**
 * Creates a Lista with this name: through the write queue (works without connection) or
 * `sync_push` at once in online mode. Errors: `list_name_invalid`, `list_name_duplicate`,
 * `db_write_failed` (nothing was written), the online ones (`sync_network`, `sync_unknown`,
 * `sync_rejected`, `app_outdated`, `account_deleted`) and `db_unavailable` without a Reader.
 */
export function useCreateList(): (name: string) => Promise<Result<ReadingList>> {
  return useCallback(async (name) => {
    const repository = await writableRepository();
    if (!repository) return err(appError('db_unavailable'));
    return repository.createList(name);
  }, []);
}

/** Renames a Lista. Errors as `useCreateList`, plus `list_missing` when it is no longer there. */
export function useRenameList(): (listId: string, name: string) => Promise<Result<ListOutcome>> {
  return useCallback(async (listId, name) => {
    const repository = await writableRepository();
    if (!repository) return err(appError('db_unavailable'));
    return repository.renameList(listId, name);
  }, []);
}

/**
 * Deletes a Lista (op `delete` with `deleted_at`): its Libros stay in the Biblioteca with their
 * Estado. Errors as `useRenameList`.
 */
export function useDeleteList(): (listId: string) => Promise<Result<ListOutcome>> {
  return useCallback(async (listId) => {
    const repository = await writableRepository();
    if (!repository) return err(appError('db_unavailable'));
    return repository.deleteList(listId);
  }, []);
}
