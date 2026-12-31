import { AppState } from 'react-native';

import { ok } from '@/domain/result';

import { signOutFlow } from '../auth/sign-out-flow';
import { onTableChange } from '../db/change-bus';
import { getDatabaseState, getSyncTarget, subscribeDatabaseState } from '../db/session-database';
import { enqueueWrite } from '../db/write-queue';
import { isAppOutdated } from './app-config';
import { onConnectivityChange } from './connectivity';
import { createSyncEngine, type SyncEngine, type SyncRunEnd } from './engine';
import { pullLists, pullUserBooks } from './pull';
import { clearSignedCovers } from '../media/cover-source';
import { uploadCover } from '../media/covers';
import { pushBatch } from './push';
import { submitBook } from './submit';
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

/**
 * How a run went for the Reader's first download (the engine calls it only while they are still
 * the current Reader): `done` once a download ended; `failed` when a run ended without it (the
 * upload failed first, the session expired, the app is outdated), so the Biblioteca never waits
 * for ever.
 */
export function noteInitialPull(userId: string, end: SyncRunEnd): void {
  if (end.downloaded) {
    setInitialPull(userId, { status: 'done' });
    return;
  }
  if (end.outcome === 'failed' || end.outcome === 'session_expired' || end.outcome === 'app_outdated') {
    setInitialPull(userId, { status: 'failed', code: end.code ?? 'sync_unknown' });
  }
}

/**
 * Deletes the Reader's local data and signs out (the root layout then shows the entry), through the
 * sign-out flow's lock so it never runs alongside a «Cerrar sesión» (Historia 2.6).
 */
function forgetAccount(userId: string): Promise<void> {
  return signOutFlow.accountDeleted(userId);
}

function wire(): () => void {
  const current = createSyncEngine({
    getTarget: getSyncTarget,
    enqueueWrite,
    push: pushBatch,
    submit: submitBook,
    uploadCover,
    pull: async ({ db, userId }) => {
      const books = await pullUserBooks({
        db,
        userId,
        enqueueWrite,
        // Downloaded before on this device: its Biblioteca is there already.
        onCursorRead: (cursor) => {
          const target = getSyncTarget();
          if (cursor !== null && target?.db === db && target.userId === userId) {
            setInitialPull(userId, { status: 'done' });
          }
        },
      });
      if (!books.ok) return books;
      // Then the Listas (Historia 3.2), with their own cursor.
      const lists = await pullLists({ db, userId, enqueueWrite });
      if (!lists.ok) return lists;
      return ok({
        pulled: books.value.pulled + lists.value.pulled,
        skipped: books.value.skipped + lists.value.skipped,
      });
    },
    onRunEnd: noteInitialPull,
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
      // Signed cover URLs belong to the previous Reader's session.
      clearSignedCovers();
    }
    if (userId && (mode === 'local' || mode === 'online') && checkedFor !== userId) {
      checkedFor = userId;
      void isAppOutdated().then((outdated) => {
        if (outdated) markAppOutdated();
      });
    }
    // A Reader's database just opened (app start): upload what was left pending, Libros created
    // by hand that waited for a review included.
    if (getSyncTarget()) current.request({ reset: true, review: true });
  };
  const offDatabase = subscribeDatabaseState(onDatabase);
  // Every local write adds an outbox entry.
  const offOutbox = onTableChange('outbox', () => current.request());
  const appState = AppState.addEventListener('change', (next) => {
    if (next === 'active') current.request({ reset: true, review: true });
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
  if (engine?.request({ reset: true })) setInitialPull(userId, null);
}

/** Uploads now what is pending, if a Reader's database is open (e.g. before signing out, 2.6). */
export function flushSync(): Promise<void> {
  return engine ? engine.flush().then(() => undefined) : Promise.resolve();
}
