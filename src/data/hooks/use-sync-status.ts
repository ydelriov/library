import { useSyncExternalStore } from 'react';

import { readOutboxCounts } from '../db/session-database';
import { getSyncFlags, subscribeSyncFlags } from '../sync/status';
import { useLocalQuery } from './use-local-query';

export interface SyncStatus {
  /** Changes on this device not uploaded yet. */
  pending: number;
  /** Changes the server refused for good (`outbox_dead`): Perfil and Biblioteca tell the Reader. */
  dead: number;
  /** The server needs a newer app: the root layout shows the mandatory update screen. */
  appOutdated: boolean;
}

const TABLES = ['outbox'] as const;

/**
 * The state of the signed-in Reader's uploads: pending and refused changes (read again whenever
 * the outbox changes) and whether the app must be updated. Counts are 0 while loading, in online
 * mode (changes go up at once) and when they cannot be read.
 */
export function useSyncStatus(): SyncStatus {
  const counts = useLocalQuery(TABLES, 'outbox', readOutboxCounts);
  const flags = useSyncExternalStore(subscribeSyncFlags, getSyncFlags, getSyncFlags);
  const value = counts.status === 'ready' ? counts.value : { pending: 0, dead: 0 };
  return { pending: value.pending, dead: value.dead, appOutdated: flags.appOutdated };
}

/** Whether the server said this app is too old (`app_outdated`). */
export function useAppOutdated(): boolean {
  return useSyncExternalStore(subscribeSyncFlags, getSyncFlags, getSyncFlags).appOutdated;
}
