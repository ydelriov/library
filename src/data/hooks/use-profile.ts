import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import type { Profile } from '@/domain/profile';
import type { AppErrorCode } from '@/domain/result';

import { onTableChange } from '../db/change-bus';
import { getDatabaseState, loadProfile, subscribeDatabaseState } from '../db/session-database';

export type ProfileState =
  | { status: 'loading' }
  | { status: 'ready'; profile: Profile | null }
  | { status: 'error'; code: AppErrorCode };

function getUserId(): string | null {
  const { userId, mode } = getDatabaseState();
  return mode === 'closed' ? null : userId;
}

/**
 * The signed-in Reader's profile, read from the local database and read again whenever the
 * `profiles` table changes. In online mode the same hook reads from Supabase; the screen does not
 * see the difference. `loading` while no Reader's database is open (signed out, or still opening).
 * `reload` reads again (for example "Reintentar" after an error).
 */
export function useProfile(): ProfileState & { reload: () => void } {
  const userId = useSyncExternalStore(subscribeDatabaseState, getUserId, getUserId);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ userId: string | null; value: ProfileState }>({
    userId: null,
    value: { status: 'loading' },
  });
  const reload = useCallback(() => {
    setState((previous) => ({ ...previous, value: { status: 'loading' } }));
    setAttempt((value) => value + 1);
  }, []);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    // Each read bumps this, so a slow answer never overwrites a newer one.
    let latest = 0;
    const read = () => {
      const current = ++latest;
      void loadProfile(userId).then((result) => {
        if (!active || current !== latest) return;
        setState({
          userId,
          value: result.ok
            ? { status: 'ready', profile: result.value }
            : { status: 'error', code: result.error.code },
        });
      });
    };
    read();
    const offTable = onTableChange('profiles', read);
    return () => {
      active = false;
      offTable();
    };
  }, [userId, attempt]);

  // Never show another Reader's profile while the new one loads.
  if (!userId || state.userId !== userId) return { status: 'loading', reload };
  return { ...state.value, reload };
}
