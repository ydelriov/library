import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { fetchOnboardingStatus, onOnboarded, type OnboardingStatus } from '../auth/consent';
import { closeSessionDatabase, openSessionDatabase } from '../db/session-database';

/**
 * `loading`: first check for this Reader in progress. `required`: no registered consent.
 * `unverified`: the check failed (offline, server error) and the Reader's local database has no
 * profile; the onboarding shows it and offers to retry. `done`: consent registered.
 */
export type OnboardingState = { status: 'loading' | 'unverified' | OnboardingStatus };

interface Snapshot {
  userId: string | null;
  status: OnboardingState['status'];
}

// One shared state for the whole app: the root layout drives it, the onboarding screen reads it.
let snapshot: Snapshot = { userId: null, status: 'loading' };
const subscribers = new Set<() => void>();
// Each check bumps this, so a slow answer never overwrites a newer one.
let latestCheck = 0;

function publish(next: Snapshot): void {
  snapshot = next;
  for (const subscriber of [...subscribers]) subscriber();
}

function subscribe(subscriber: () => void): () => void {
  subscribers.add(subscriber);
  return () => {
    subscribers.delete(subscriber);
  };
}

function getSnapshot(): Snapshot {
  return snapshot;
}

onOnboarded((userId) => {
  if (snapshot.userId !== userId) return;
  publish({ userId, status: 'done' });
  // Usually already open by the check; the profile itself is brought in by acceptConsent.
  void openSessionDatabase(userId);
});

async function check(userId: string): Promise<void> {
  const current = ++latestCheck;
  const result = await fetchOnboardingStatus(userId);
  if (current !== latestCheck || snapshot.userId !== userId || snapshot.status === 'done') return;
  publish({ userId, status: result.ok ? result.value : 'unverified' });
}

/**
 * Checks again whether the current Reader already accepted ("Reintentar" in the onboarding, and
 * when the app returns to the foreground). The state keeps its value until the answer arrives.
 */
export function recheckOnboarding(): Promise<void> {
  const { userId, status } = snapshot;
  if (!userId || status === 'done' || status === 'loading') return Promise.resolve();
  return check(userId);
}

/**
 * Whether the signed-in Reader `userId` still has to complete the onboarding. Call it with the
 * session's user id (null when signed out) from the root layout; other screens read the same state
 * with `useOnboardingState`.
 */
export function useOnboarding(userId: string | null): OnboardingState {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    // Signed out, or another Reader: start from `loading`, never from the previous state.
    publish({ userId, status: 'loading' });
    if (!userId) {
      // Signed out (or the session was lost): nothing of the previous Reader stays open.
      void closeSessionDatabase();
      return;
    }
    // This Reader's database (opened before the check, which reads the local profile).
    void openSessionDatabase(userId);
    void check(userId);
    const listener = AppState.addEventListener('change', (appState) => {
      if (appState === 'active') void recheckOnboarding();
    });
    return () => listener.remove();
  }, [userId]);

  // Before the effect runs for a new Reader, never report the previous Reader's state.
  if (!userId || state.userId !== userId) return { status: 'loading' };
  return { status: state.status };
}

/** The current Reader's onboarding state, as driven by `useOnboarding` in the root layout. */
export function useOnboardingState(): OnboardingState {
  return { status: useSyncExternalStore(subscribe, getSnapshot, getSnapshot).status };
}
