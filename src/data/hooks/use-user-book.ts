import { useCallback } from 'react';

import type { CatalogBook } from '@/domain/catalog';
import type { CommunityBookInput } from '@/domain/community-book';
import type { Loan } from '@/domain/loan';
import type { ReadingStatus } from '@/domain/reading-status';
import { appError, err, type Result } from '@/domain/result';
import type { UserBook } from '@/domain/user-book';

import { getDatabaseState, getLibraryRepository } from '../db/session-database';
import type {
  CreateOutcome,
  LoanOutcome,
  RemoveOutcome,
  SaveOutcome,
  SetStatusOptions,
} from '../repositories/user-book-repository';
import { useLocalQuery, type LocalQueryState } from './use-local-query';

export type {
  CreateOutcome,
  LoanOutcome,
  RemoveOutcome,
  SaveChange,
  SaveOutcome,
  SetStatusOptions,
} from '../repositories/user-book-repository';

export type UserBookState = LocalQueryState<UserBook | null>;
export type CatalogBookState = LocalQueryState<CatalogBook | null>;

const TABLES = ['user_books'] as const;
const CATALOG_TABLES = ['books'] as const;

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
 * A Libro as the Catálogo knows it, in the Biblioteca or not (`ready` with null when unknown): the
 * local copy (read again when it changes), or the server's in online mode. `unavailable` in a
 * locked tab.
 */
export function useCatalogBook(bookId: string): CatalogBookState & { reload: () => void } {
  return useLocalQuery(CATALOG_TABLES, `catalog:${bookId}`, async (userId) => {
    const repository = await getLibraryRepository(userId);
    return repository ? repository.getCatalogBook(bookId) : null;
  });
}

/** The repository of the signed-in Reader, when there is one that can write. */
async function writableRepository() {
  const { userId, mode } = getDatabaseState();
  const usable = userId && (mode === 'local' || mode === 'online');
  return usable ? getLibraryRepository(userId) : null;
}

/**
 * Reads the signed-in Reader's row for a Libro once, now (e.g. before «Deshacer» when the screen
 * that showed it is gone). `db_unavailable` without a Reader or in a locked tab.
 */
export function useReadUserBook(): (bookId: string) => Promise<Result<UserBook | null>> {
  return useCallback(async (bookId) => {
    const repository = await writableRepository();
    if (!repository) return err(appError('db_unavailable'));
    return repository.getByBookId(bookId);
  }, []);
}

/**
 * Removes a Libro from the signed-in Reader's Biblioteca (Historia 2.8): op `delete` with
 * `deleted_at` on its row and its children, through the write queue (works without connection) or
 * `sync_push` at once in online mode. Saving it again from Agregar restores the same row. Same
 * errors as `useSaveBook`, plus `library_row_missing` when it is no longer there.
 */
export function useRemoveFromLibrary(): (bookId: string) => Promise<Result<RemoveOutcome>> {
  return useCallback(async (bookId) => {
    const repository = await writableRepository();
    if (!repository) return err(appError('db_unavailable'));
    return repository.removeFromLibrary(bookId);
  }, []);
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
    const repository = await writableRepository();
    if (!repository) return err(appError('db_unavailable'));
    return repository.saveBook(book, status);
  }, []);
}

/**
 * Sets the Estado of a Libro already in the signed-in Reader's Biblioteca (its Catálogo copy is on
 * the device, or on the server in online mode), through the repository: the write queue and the
 * outbox with a local database (works without connection), or `sync_push` at once in online mode.
 * Same errors as `useSaveBook`. Undoing is just another call with the previous Estado. Leaving
 * Tengo, Leyendo and Leído removes the Prestado in the same write (`clearedLoan`, Historia 3.1);
 * `options.restoreLoan` writes it back with the Estado (the «Deshacer» of that).
 */
export function useSetStatus(): (
  bookId: string,
  status: ReadingStatus,
  options?: SetStatusOptions,
) => Promise<Result<SaveOutcome>> {
  return useCallback(async (bookId, status, options) => {
    const repository = await writableRepository();
    if (!repository) return err(appError('db_unavailable'));
    return options ? repository.setStatus(bookId, status, options) : repository.setStatus(bookId, status);
  }, []);
}

/**
 * Creates a Libro by hand (Historia 2.9) in the signed-in Reader's Biblioteca with an Estado:
 * pending, visible only to them until it is reviewed. `cover`: its compressed photo (`data:` URI)
 * or null. With a local database it works without connection (the Libro, `book-submit` and the
 * photo wait in the outbox, in order); online only it calls `book-submit` and `sync_push` at once
 * (errors as `useSaveBook`, plus `book_rejected` when the Catálogo refused it). `db_unavailable`
 * when there is no Reader or the tab is locked.
 */
export function useCreateBook(): (
  input: CommunityBookInput,
  status: ReadingStatus,
  cover: string | null,
) => Promise<Result<CreateOutcome>> {
  return useCallback(async (input, status, cover) => {
    const repository = await writableRepository();
    if (!repository) return err(appError('db_unavailable'));
    return repository.createCommunityBook(input, status, cover);
  }, []);
}

/**
 * Marks a Libro as Prestado, or changes who has it or since when (Historia 3.1): one write with
 * both columns, through the write queue (works without connection) or `sync_push` at once in online
 * mode. Also the «Deshacer» of «Ya me lo devolvieron» (`previous` back). Errors as `useSaveBook`,
 * plus `loan_invalid`, `loan_not_allowed` (Quiero or Abandonado) and `library_row_missing`.
 */
export function useSetLoan(): (bookId: string, loan: Loan) => Promise<Result<LoanOutcome>> {
  return useCallback(async (bookId, loan) => {
    const repository = await writableRepository();
    if (!repository) return err(appError('db_unavailable'));
    return repository.setLoan(bookId, loan);
  }, []);
}

/** «Ya me lo devolvieron»: both Prestado columns to null in one write; `previous` for «Deshacer». */
export function useClearLoan(): (bookId: string) => Promise<Result<LoanOutcome>> {
  return useCallback(async (bookId) => {
    const repository = await writableRepository();
    if (!repository) return err(appError('db_unavailable'));
    return repository.clearLoan(bookId);
  }, []);
}
