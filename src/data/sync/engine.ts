import type { AppErrorCode, Result } from '@/domain/result';

import { track as defaultTrack } from '../analytics/events';
import type { Database } from '../db/database';
import { readOutboxBatch, settleOutbox, type OutboxSettlement } from '../db/outbox';
import type { createWriteQueue } from '../db/write-queue-core';
import { retryDelay } from './backoff';
import { pushEntry } from './entry';
import type { PushBatch } from './push';
import type { PullOutcome } from './pull';

/** The Reader whose outbox goes up, and their open local database. */
export interface SyncTarget {
  db: Database;
  userId: string;
}

type EnqueueWrite = ReturnType<typeof createWriteQueue>['enqueueWrite'];
type Timer = ReturnType<typeof setTimeout>;

export interface SyncEngineOptions {
  /** The signed-in Reader with a local database, or null (signed out, online mode, locked tab). */
  getTarget: () => SyncTarget | null;
  /** The write queue: the outbox is read and settled inside it, never in the middle of a write. */
  enqueueWrite: EnqueueWrite;
  push: PushBatch;
  /**
   * The download (Historia 2.5): brings what changed on the server since this device's cursor.
   * Runs after every upload that ends well, also when the outbox was empty. Without it the engine
   * only uploads.
   */
  pull?: (target: SyncTarget) => Promise<Result<PullOutcome>>;
  /** The server said `app_outdated`: the engine stops for good (until the app restarts). */
  onAppOutdated: () => void;
  /** The server said `account_deleted`: delete the Reader's local data and sign out. */
  onAccountDeleted: (userId: string) => Promise<void>;
  /**
   * The session expired (`sync_session`: true; the engine waits for a reset instead of retrying)
   * or works again (false, after an answer from the server).
   */
  onSessionExpired?: (expired: boolean) => void;
  /**
   * A run for `userId` ended while they are still the current Reader. `downloaded`: the download
   * ended well in this run; `code`: why the run failed (`app_outdated` too), else null.
   */
  onRunEnd?: (userId: string, end: SyncRunEnd) => void;
  track?: typeof defaultTrack;
  /** Entries per `sync_push` call. */
  batchSize?: number;
  /** Writes close together go up in one run. */
  debounceMs?: number;
  random?: () => number;
  setTimer?: (task: () => void, ms: number) => Timer;
  clearTimer?: (timer: Timer) => void;
}

/**
 * How a run ended: `idle` (nothing to upload or download, or no Reader), `done` (everything
 * pending went up, and what changed on the server came down),
 * `failed` (a transient failure; a retry is scheduled), `session_expired` (no retry until a reset:
 * the Reader has to sign in again), `app_outdated`, `account_deleted`.
 */
export type SyncRunOutcome = 'idle' | 'done' | 'failed' | 'session_expired' | 'app_outdated' | 'account_deleted';

export interface SyncRunEnd {
  outcome: SyncRunOutcome;
  downloaded: boolean;
  code: AppErrorCode | null;
}

export interface SyncEngine {
  /**
   * Asks for an upload soon (debounced). A write does not cut short the wait after a failure;
   * `reset` (the app comes back to the foreground, the network is back) does, and starts the
   * waits from the shortest again. Answers whether a run will start (false: stopped, outdated,
   * or waiting — after a failure or an expired session — for a reset).
   */
  request(options?: { reset?: boolean }): boolean;
  /** Uploads (then downloads) now and resolves when this run (or the one already running, and then this) ends. */
  flush(): Promise<SyncRunOutcome>;
  /** Stops: no more runs or retries. */
  stop(): void;
  /** Failures in a row since the last successful upload (for tests and diagnostics). */
  failures(): number;
}

export const SYNC_BATCH_SIZE = 50;
export const SYNC_DEBOUNCE_MS = 400;

/**
 * The sync engine (AD-2, AD-3): the only code that sends the outbox to the server, and then brings
 * down what changed there (`pull`, Historia 2.5). One run at a time:
 * it reads the oldest pending writes in `seq` order (at most `batchSize`), sends them to
 * `sync_push`, and in one transaction of the write queue removes the ones the server has
 * (`applied`, `stale`) and moves the refused ones to `outbox_dead` (`outbox_dead_added`), then goes
 * on with the next batch. A transient failure (no network, 5xx) leaves the outbox as it is, records
 * `sync_failed` and retries after a growing wait (with a ceiling and jitter). Once the outbox is
 * empty the download runs; its failures go the same way (`sync_failed` once per streak, retries,
 * `sync_session`).
 */
export function createSyncEngine(options: SyncEngineOptions): SyncEngine {
  const {
    getTarget,
    enqueueWrite,
    push,
    pull,
    onAppOutdated,
    onAccountDeleted,
    onSessionExpired = () => {},
    onRunEnd = () => {},
    track = defaultTrack,
    batchSize = SYNC_BATCH_SIZE,
    debounceMs = SYNC_DEBOUNCE_MS,
    random = Math.random,
    setTimer = (task, ms) => setTimeout(task, ms),
    clearTimer = (timer) => clearTimeout(timer),
  } = options;

  let stopped = false;
  let outdated = false;
  let failures = 0;
  // `sync_session`: nothing goes up until a reset (foreground, database opened, network back).
  let expired = false;
  let running: Promise<SyncRunOutcome> | null = null;
  // A request arrived while running: run again right after (`againReset`: one of them was a reset).
  let again = false;
  let againReset = false;
  let debounceTimer: Timer | null = null;
  let retryTimer: Timer | null = null;
  // What the current run did, for onRunEnd.
  let runInfo: { target: SyncTarget | null; downloaded: boolean; code: AppErrorCode | null } = {
    target: null,
    downloaded: false,
    code: null,
  };

  const fail = (code: AppErrorCode): SyncRunOutcome => {
    runInfo.code = code;
    failures += 1;
    // Once per streak of failures, not on every retry.
    if (failures === 1) track('sync_failed', { error_code: code });
    if (retryTimer) clearTimer(retryTimer);
    retryTimer = null;
    if (code === 'sync_session') {
      expired = true;
      onSessionExpired(true);
      return 'session_expired';
    }
    if (!stopped) {
      retryTimer = setTimer(() => {
        retryTimer = null;
        void run();
      }, retryDelay(failures, random));
    }
    return 'failed';
  };

  function isCurrent(target: SyncTarget): boolean {
    const current = getTarget();
    return current !== null && current.db === target.db && current.userId === target.userId;
  }

  async function upload(): Promise<SyncRunOutcome> {
    let uploaded = false;
    for (;;) {
      if (stopped || outdated) return 'idle';
      const target = getTarget();
      if (!target) return 'idle';
      runInfo.target = target;
      const read = await enqueueWrite(target.db, (tx) => readOutboxBatch(tx.db, batchSize));
      // The database closed meanwhile (sign-out): nothing to do; the next Reader starts afresh.
      // Still open: a local failure, tried again later.
      if (!read.ok) return isCurrent(target) ? fail('db_unavailable') : 'idle';
      const batch = read.value;
      if (batch.length === 0) return download(target, uploaded);

      const response = await push(batch.map(pushEntry));
      if (stopped) return 'idle';
      if (!response.ok) return fail(response.error.code);
      expired = false;
      onSessionExpired(false);
      if (response.value.kind === 'app_outdated') {
        outdated = true;
        runInfo.code = 'app_outdated';
        onAppOutdated();
        return 'app_outdated';
      }
      if (response.value.kind === 'account_deleted') {
        // Only for the Reader whose outbox this was (not one who signed in meanwhile).
        if (!isCurrent(target)) return 'idle';
        await onAccountDeleted(target.userId);
        return 'account_deleted';
      }

      const results = new Map(response.value.results.map((result) => [result.seq, result]));
      const settlements: OutboxSettlement[] = batch.flatMap((entry) => {
        const result = results.get(entry.seq);
        return result ? [result] : [];
      });
      // Still the same Reader and database (no sign-out while uploading)?
      if (!isCurrent(target)) return 'idle';
      const settled = await enqueueWrite(target.db, (tx) => settleOutbox(tx, settlements));
      if (!settled.ok) return isCurrent(target) ? fail('db_unavailable') : 'idle';
      for (const dead of settled.value) {
        track('outbox_dead_added', { table: dead.table, error_code: dead.code });
      }
      uploaded = true;
      // An answer without a result for some entry: they stay in the outbox; try again later.
      if (settlements.length < batch.length) return fail('sync_unknown');
      failures = 0;
    }
  }

  /** After the upload (`uploaded`: something went up): the download, then the run ends. */
  async function download(target: SyncTarget, uploaded: boolean): Promise<SyncRunOutcome> {
    if (!pull) {
      failures = 0;
      return uploaded ? 'done' : 'idle';
    }
    const pulled = await pull(target);
    if (stopped) return 'idle';
    // Signed out (or another Reader) meanwhile: what failed belonged to a closed database.
    if (!isCurrent(target)) return 'idle';
    if (!pulled.ok) return fail(pulled.error.code);
    runInfo.downloaded = true;
    expired = false;
    onSessionExpired(false);
    failures = 0;
    return uploaded || pulled.value.pulled > 0 ? 'done' : 'idle';
  }

  function run(): Promise<SyncRunOutcome> {
    if (running) {
      again = true;
      return running;
    }
    const info: typeof runInfo = { target: null, downloaded: false, code: null };
    runInfo = info;
    const current = upload()
      .catch((): SyncRunOutcome => 'idle')
      .then((outcome) => {
        const { target } = info;
        if (target && isCurrent(target)) {
          try {
            onRunEnd(target.userId, { outcome, downloaded: info.downloaded, code: info.code });
          } catch {
            // A broken listener must not stop the engine.
          }
        }
        return outcome;
      })
      .finally(() => {
        running = null;
        if (again && !stopped) {
          const reset = againReset;
          again = false;
          againReset = false;
          if (reset) {
            if (retryTimer) clearTimer(retryTimer);
            retryTimer = null;
            failures = 0;
            expired = false;
          }
          // Waiting after a failure: the retry runs them; no second timer.
          if (!retryTimer && !(expired && !reset)) schedule();
        }
      });
    running = current;
    return current;
  }

  function schedule(): void {
    if (stopped || outdated) return;
    if (debounceTimer) clearTimer(debounceTimer);
    debounceTimer = setTimer(() => {
      debounceTimer = null;
      void run();
    }, debounceMs);
  }

  return {
    request(requestOptions) {
      if (stopped || outdated) return false;
      if (running) {
        // Decided when this run ends (it may fail and start a wait).
        again = true;
        if (requestOptions?.reset) againReset = true;
        return true;
      }
      if (expired && !requestOptions?.reset) return false;
      if (retryTimer) {
        // Waiting after a failure: only a reset (foreground, network back) tries before the wait.
        if (!requestOptions?.reset) return false;
        clearTimer(retryTimer);
        retryTimer = null;
      }
      if (requestOptions?.reset) {
        failures = 0;
        expired = false;
      }
      schedule();
      return true;
    },
    async flush() {
      if (stopped || outdated) return 'idle';
      if (debounceTimer) {
        clearTimer(debounceTimer);
        debounceTimer = null;
      }
      if (retryTimer) {
        clearTimer(retryTimer);
        retryTimer = null;
      }
      if (running) {
        await running;
        for (const timer of [retryTimer, debounceTimer]) if (timer) clearTimer(timer);
        retryTimer = null;
        debounceTimer = null;
      }
      return run();
    },
    stop() {
      stopped = true;
      if (debounceTimer) clearTimer(debounceTimer);
      if (retryTimer) clearTimer(retryTimer);
      debounceTimer = null;
      retryTimer = null;
    },
    failures: () => failures,
  };
}
