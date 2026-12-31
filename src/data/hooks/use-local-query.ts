import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import type { AppErrorCode, Result } from '@/domain/result';

import { onTableChange, type LocalTable } from '../db/change-bus';
import { getDatabaseState, subscribeDatabaseState } from '../db/session-database';
import { onConnectivityChange } from '../sync/connectivity';

/**
 * `loading`: no Reader open yet (or the first read is on its way). `unavailable`: there is no
 * repository to read from (a locked web tab, or the database closed meanwhile).
 */
export type LocalQueryState<T> =
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'error'; code: AppErrorCode }
  | { status: 'unavailable' };

/** `readable`: local or online (a locked tab has nothing to read). */
type Access = { userId: string; mode: 'local' | 'online' | 'locked' } | null;

let lastAccess: Access = null;

/** A stable snapshot of who is signed in and how their data is kept. */
function getAccess(): Access {
  const { userId, mode } = getDatabaseState();
  if (mode === 'closed' || !userId) return (lastAccess = null);
  if (lastAccess?.userId === userId && lastAccess.mode === mode) return lastAccess;
  return (lastAccess = { userId, mode });
}

/**
 * Reads the signed-in Reader's data (from SQLite, or from Supabase in online mode) and reads again
 * whenever one of `tables` changes (the change bus; online writes emit it too). `read` answers
 * null when there is no repository for the Reader (then `unavailable`). `key` identifies what is
 * read: a new key reads again at once.
 */
export function useLocalQuery<T>(
  tables: readonly LocalTable[],
  key: string,
  read: (userId: string) => Promise<Result<T> | null>,
): LocalQueryState<T> & { reload: () => void } {
  const access = useSyncExternalStore(subscribeDatabaseState, getAccess, getAccess);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ owner: string | null; value: LocalQueryState<T> }>({
    owner: null,
    value: { status: 'loading' },
  });
  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  const owner = access ? `${access.userId}\u0000${access.mode}\u0000${key}` : null;
  const tableList = tables.join(',');

  useEffect(() => {
    if (!access || access.mode === 'locked') return;
    let active = true;
    // Each read bumps this, so a slow answer never overwrites a newer one.
    let latest = 0;
    const run = () => {
      const current = ++latest;
      void read(access.userId)
        .catch(() => null)
        .then((result) => {
          if (!active || current !== latest) return;
          // No repository (the database closed or went online meanwhile): say so, never stay empty.
          if (!result) {
            setState({ owner, value: { status: 'unavailable' } });
            return;
          }
          setState({
            owner,
            value: result.ok ? { status: 'ready', value: result.value } : { status: 'error', code: result.error.code },
          });
        });
    };
    run();
    const offs = tableList.split(',').map((table) => onTableChange(table as LocalTable, run));
    // Online mode reads from the network: read again when the browser is back online.
    if (access.mode === 'online') {
      offs.push(
        onConnectivityChange((online) => {
          if (online) run();
        }),
      );
    }
    return () => {
      active = false;
      for (const off of offs) off();
    };
    // `read` is a closure over `key`; re-subscribing on every render would read in a loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [access, owner, tableList, attempt]);

  if (!access) return { status: 'loading', reload };
  if (access.mode === 'locked') return { status: 'unavailable', reload };
  // Never show another Reader's (or another key's) data while the new one loads.
  if (state.owner !== owner) return { status: 'loading', reload };
  return { ...state.value, reload };
}
