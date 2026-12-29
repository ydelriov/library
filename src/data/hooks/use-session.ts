import { useEffect, useState } from 'react';

import { readStoredUserId } from '../auth/session';
import { getSupabase } from '../supabase/client';

export type SessionState =
  | { status: 'loading' }
  | { status: 'signedIn'; userId: string }
  | { status: 'signedOut' };

/** Current Reader session, kept up to date with Supabase's auth events. */
export function useSession(): SessionState {
  // Without configuration there is no session to wait for.
  const [state, setState] = useState<SessionState>(() =>
    getSupabase() ? { status: 'loading' } : { status: 'signedOut' },
  );

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) return;

    let active = true;
    // Each event bumps this, so a slow storage read never overwrites a newer event.
    let latest = 0;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const current = ++latest;
      if (session) {
        setState({ status: 'signedIn', userId: session.user.id });
        return;
      }
      if (event !== 'INITIAL_SESSION') {
        setState({ status: 'signedOut' });
        return;
      }
      // No usable session at startup. If the refresh only failed for lack of network,
      // Supabase keeps the session stored: let the Reader in and refresh later.
      void readStoredUserId().then((userId) => {
        if (!active || current !== latest) return;
        setState(userId ? { status: 'signedIn', userId } : { status: 'signedOut' });
      });
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  return state;
}
