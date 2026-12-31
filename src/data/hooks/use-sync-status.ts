import { useCallback, useSyncExternalStore } from 'react';

import type { AppErrorCode } from '@/domain/result';

import { signOutFlow, type SignOutFlow } from '../auth/sign-out-flow';
import {
  getDatabaseState,
  readDeadListNames,
  readOutboxCounts,
  subscribeDatabaseState,
} from '../db/session-database';
import { retrySync } from '../sync/runtime';
import { getSyncFlags, subscribeSyncFlags } from '../sync/status';
import { useLocalQuery } from './use-local-query';

export interface SyncStatus {
  /** Changes on this device not uploaded yet. */
  pending: number;
  /** Changes the server refused for good (`outbox_dead`): Perfil and Biblioteca tell the Reader. */
  dead: number;
  /**
   * Of those, Listas refused because another of the Reader's Listas has the name (Historia 3.2):
   * the Biblioteca leads to Mis Listas to rename them.
   */
  deadListNames: number;
  /** The server needs a newer app: the root layout shows the mandatory update screen. */
  appOutdated: boolean;
  /** The upload's session expired (`sync_session`): the Reader has to sign in again. */
  sessionExpired: boolean;
}

const TABLES = ['outbox'] as const;

/**
 * The state of the signed-in Reader's uploads: pending and refused changes (read again whenever
 * the outbox changes) and whether the app must be updated. Counts are 0 while loading, in online
 * mode (changes go up at once) and when they cannot be read.
 */
export function useSyncStatus(): SyncStatus {
  const counts = useLocalQuery(TABLES, 'outbox', readOutboxCounts);
  const listNames = useLocalQuery(TABLES, 'outbox-list-names', readDeadListNames);
  const flags = useSyncExternalStore(subscribeSyncFlags, getSyncFlags, getSyncFlags);
  const value = counts.status === 'ready' ? counts.value : { pending: 0, dead: 0 };
  return {
    pending: value.pending,
    dead: value.dead,
    deadListNames: listNames.status === 'ready' ? listNames.value : 0,
    appOutdated: flags.appOutdated,
    sessionExpired: flags.sessionExpired,
  };
}

/**
 * «Volver a entrar» after an expired session (`sync_session`, or the Catálogo's): the app's sign-out
 * flow (Historia 2.6) without the upload, which needs a session: with changes not uploaded, the Hoja
 * asks first; otherwise it signs out and the session guard shows the entry. A second press while one
 * runs does nothing.
 */
export function useSignInAgain(flow: SignOutFlow = signOutFlow): () => Promise<void> {
  return useCallback(async () => {
    // A failure shows its Toast from SignOutConfirmSheet (the flow's failure listeners).
    await flow.startSignOut({ skipUpload: true });
  }, [flow]);
}

/** Whether the server said this app is too old (`app_outdated`). */
export function useAppOutdated(): boolean {
  return useSyncExternalStore(subscribeSyncFlags, getSyncFlags, getSyncFlags).appOutdated;
}

/**
 * The Reader's first download on this device (Historia 2.5): `pending` while the Biblioteca may
 * still be on its way from the server (show loading, not a false empty state), `failed` (with the
 * code) when runs end without it (offer «Reintentar»), `done` otherwise. Always `done` without a
 * local database (online mode reads from the server; a locked tab has nothing to show).
 */
export type InitialPull = { state: 'pending' } | { state: 'done' } | { state: 'failed'; code: AppErrorCode };

export function useInitialPull(): InitialPull & { retry: () => void } {
  const database = useSyncExternalStore(subscribeDatabaseState, getDatabaseState, getDatabaseState);
  const flags = useSyncExternalStore(subscribeSyncFlags, getSyncFlags, getSyncFlags);
  const userId = database.userId;
  const retry = useCallback(() => {
    if (userId) retrySync(userId);
  }, [userId]);
  if (database.mode !== 'local' || !userId) return { state: 'done', retry };
  const value = flags.initialPull[userId];
  if (!value) return { state: 'pending', retry };
  return value.status === 'failed' ? { state: 'failed', code: value.code, retry } : { state: 'done', retry };
}
