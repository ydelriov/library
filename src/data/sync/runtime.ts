import { AppState } from 'react-native';

import { signOut } from '../auth/google';
import { onTableChange } from '../db/change-bus';
import { deleteSessionDatabase, getDatabaseState, getSyncTarget, subscribeDatabaseState } from '../db/session-database';
import { enqueueWrite } from '../db/write-queue';
import { isAppOutdated } from './app-config';
import { onConnectivityChange } from './connectivity';
import { createSyncEngine, type SyncEngine } from './engine';
import { pullUserBooks } from './pull';
import { pushBatch } from './push';
import {
  markAppOutdated,
  onAccountDeleted,
  reportAccountDeleted,
  setInitialPull,
  setSessionExpired,
} from './status';

let engine: SyncEngine | null = null;
let starts = 0;
let teardown: (() => void) | null = null;

/** Deletes the Reader's local data and signs out (the root layout then shows the entry). */
async function forgetAccount(userId: string): Promise<void> {
  try {
    await deleteSessionDatabase(userId);
  } catch {
    // Signing out matters more: the account is gone either way.
  } finally {
    await signOut();
  }
}

function wire(): () => void {
  const current = createSyncEngine({
    getTarget: getSyncTarget,
    enqueueWrite,
    push: pushBatch,
    pull: async ({ db, userId }) => {
      const pulled = await pullUserBooks({
        db,
        userId,
        enqueueWrite,
        // Downloaded before on this device: its Biblioteca is there already.
        onCursorRead: (cursor) => {
          if (cursor !== null) setInitialPull(userId, 'done');
        },
      });
      setInitialPull(userId, pulled.ok ? 'done' : 'failed');
      return pulled;
    },
    onAppOutdated: markAppOutdated,
    onAccountDeleted: async (userId) => reportAccountDeleted(userId),
    onSessionExpired: setSessionExpired,
  });
  engine = current;

  let forgetting: string | null = null;
  const offAccount = onAccountDeleted((userId) => {
    if (forgetting === userId) return;
    forgetting = userId;
    void forgetAccount(userId)
      .catch(() => undefined)
      .finally(() => {
        forgetting = null;
      });
  });

  // Once per Reader and launch: is this app still supported? (sync_push says so too.)
  let checkedFor: string | null = null;
  let lastUser: string | null = null;
  const onDatabase = () => {
    const { userId, mode } = getDatabaseState();
    // Another Reader (or none): an expired session belonged to the previous one.
    if (userId !== lastUser) {
      lastUser = userId;
      setSessionExpired(false);
    }
    if (userId && (mode === 'local' || mode === 'online') && checkedFor !== userId) {
      checkedFor = userId;
      void isAppOutdated().then((outdated) => {
        if (outdated) markAppOutdated();
      });
    }
    // A Reader's database just opened: upload what was left pending.
    if (getSyncTarget()) current.request({ reset: true });
  };
  const offDatabase = subscribeDatabaseState(onDatabase);
  // Every local write adds an outbox entry.
  const offOutbox = onTableChange('outbox', () => current.request());
  const appState = AppState.addEventListener('change', (next) => {
    if (next === 'active') current.request({ reset: true });
  });
  const offConnectivity = onConnectivityChange((online) => {
    if (online) current.request({ reset: true });
  });
  onDatabase();

  return () => {
    current.stop();
    offAccount();
    offDatabase();
    offOutbox();
    appState.remove();
    offConnectivity();
    if (engine === current) engine = null;
  };
}

/**
 * Starts the sync engine for the whole app (the root layout calls it once): it uploads the
 * signed-in Reader's outbox and then downloads what changed on the server (Historia 2.5) when they
 * write, when their database opens, when the app comes back to the foreground and when the browser
 * is back online; and handles `account_deleted` by deleting
 * the local database and signing out. Returns the function that stops it.
 */
export function startSync(): () => void {
  starts += 1;
  if (!teardown) teardown = wire();
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    starts -= 1;
    if (starts === 0 && teardown) {
      teardown();
      teardown = null;
    }
  };
}

/**
 * Syncs again soon, from the shortest wait («Reintentar» after a failed first download). A failed
 * first download goes back to loading meanwhile.
 */
export function retrySync(userId: string): void {
  setInitialPull(userId, null);
  engine?.request({ reset: true });
}

/** Uploads now what is pending, if a Reader's database is open (e.g. before signing out, 2.6). */
export function flushSync(): Promise<void> {
  return engine ? engine.flush().then(() => undefined) : Promise.resolve();
}
