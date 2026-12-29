import { useSyncExternalStore } from 'react';

import {
  getDatabaseState,
  subscribeDatabaseState,
  type DatabaseState,
} from '../db/session-database';

export type { DatabaseMode, DatabaseState, OnlineReason } from '../db/session-database';

/**
 * How the signed-in Reader's data is kept: `local` (SQLite on the device), `online` (read from
 * Supabase; `onlineReason` says why), `locked` (web: another tab owns the database) or `closed`.
 */
export function useDatabaseState(): DatabaseState {
  return useSyncExternalStore(subscribeDatabaseState, getDatabaseState, getDatabaseState);
}
