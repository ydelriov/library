import type { CatalogBook } from '@/domain/catalog';
import type { AppErrorCode, Result } from '@/domain/result';

import { track as defaultTrack } from '../analytics/events';
import type { Database } from '../db/database';
import {
  BOOK_SUBMIT_FAILED,
  readOutboxBatch,
  settleOutbox,
  stillPending,
  submitDependencies,
  submitDependents,
  type OutboxEntry,
  type OutboxSettlement,
} from '../db/outbox';
import type { createWriteQueue, RowOp, SyncedTable } from '../db/write-queue-core';
import type { UploadCover } from '../media/covers';
import { applySubmittedBook } from '../repositories/user-book-repository';
import { retryDelay } from './backoff';
import { pushEntry } from './entry';
import type { PushBatch } from './push';
import type { PullOutcome } from './pull';
import { submitRequestFromColumns, type SubmitBook } from './submit';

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
   * book-submit (Historia 2.9): a `books`/`submit` entry goes there, before the `user_books`
   * entries that reference its Libro. Without it such an entry fails the run (`sync_unknown`).
   */
  submit?: SubmitBook;
  /** Storage: a `covers`/`upload` entry sends the photo kept on the device (Historia 2.9). */
  uploadCover?: UploadCover;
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
   * or waiting — after a failure or an expired session — for a reset). `review` (app start,
   * foreground): Libros created by hand whose submit waited (in review, rate limited) are tried
   * again in this run.
   */
  request(options?: { reset?: boolean; review?: boolean }): boolean;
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
    submit,
    uploadCover,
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
  // Libros created by hand whose submit waits (in review, rate limited) until the next launch or
  // foreground (`request({ review: true })`): their entries are left out of the batches.
  const waitingBooks = new Set<string>();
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

  /**
   * `stop`: the run stops (transient failure, sign-out meanwhile, app outdated, account deleted).
   * `reread`: a Libro's submit now waits; the batch is read again without its entries.
   */
  type Stop = { stop: SyncRunOutcome } | { reread: true };

  /** Settles entries in one transaction of the write queue and records the ones that died. */
  async function settle(target: SyncTarget, settlements: OutboxSettlement[]): Promise<Stop | null> {
    if (settlements.length === 0) return null;
    if (!isCurrent(target)) return { stop: 'idle' };
    const settled = await enqueueWrite(target.db, (tx) => settleOutbox(tx, settlements));
    if (!settled.ok) return { stop: isCurrent(target) ? fail('db_unavailable') : 'idle' };
    for (const dead of settled.value) {
      // Only the table and the code: the dead entry's columns (a Prestado's name…) stay on the device.
      track('outbox_dead_added', { table: dead.table, error_code: dead.code });
    }
    return null;
  }

  /** The server answered: the session works again. */
  function answered(): void {
    expired = false;
    onSessionExpired(false);
  }

  /**
   * A Libro created by hand (`books`/`submit`) to book-submit. Accepted: the local Catálogo takes the
   * server's Libro and the entry leaves the outbox. Refused for good: the entry and every pending
   * entry that depends on its Libro (its `user_books` entries, its photo) go to `outbox_dead`.
   */
  async function sendSubmit(target: SyncTarget, entry: OutboxEntry): Promise<Stop | null> {
    const request = submitRequestFromColumns(entry.rowId, entry.columns);
    let refused: string | null = request ? null : 'invalid_entry';
    if (request) {
      if (!submit) return { stop: fail('sync_unknown') };
      const response = await submit(request);
      if (stopped) return { stop: 'idle' };
      if (!response.ok) return { stop: fail(response.error.code) };
      answered();
      if (!isCurrent(target)) return { stop: 'idle' };
      if (response.value.kind === 'waiting') {
        // Not now, not for good: its chain is left out until the next launch or foreground, and
        // the other entries go on.
        waitingBooks.add(entry.rowId);
        if (response.value.code === 'book_in_review') {
          const marked = await enqueueWrite(target.db, async (tx) => {
            await tx.db.runAsync(`UPDATE books SET submit_state = 'in_review' WHERE id = ?`, [entry.rowId]);
            tx.touch('books');
          });
          if (!marked.ok) return { stop: isCurrent(target) ? fail('db_unavailable') : 'idle' };
        }
        return { reread: true };
      }
      if (response.value.kind === 'accepted') {
        const book = response.value.book;
        const applied = await enqueueWrite(target.db, async (tx) => {
          const dropped = await applySubmittedBook(tx, book, target.userId);
          return settleOutbox(tx, [
            { seq: entry.seq, status: 'applied' },
            ...dropped.map((seq) => ({ seq, status: 'applied' as const })),
          ]);
        });
        if (!applied.ok) return { stop: isCurrent(target) ? fail('db_unavailable') : 'idle' };
        return null;
      }
      refused = response.value.code;
    }
    if (!isCurrent(target)) return { stop: 'idle' };
    const settled = await enqueueWrite(target.db, async (tx) => {
      // It stays only on this device; the Ficha says so.
      await tx.db.runAsync(`UPDATE books SET submit_state = 'rejected' WHERE id = ?`, [entry.rowId]);
      tx.touch('books');
      const dependents = await submitDependents(tx.db, entry.rowId);
      return settleOutbox(tx, [
        { seq: entry.seq, status: 'rejected', code: refused ?? 'invalid_entry' },
        ...dependents.map((seq) => ({ seq, status: 'rejected' as const, code: BOOK_SUBMIT_FAILED })),
      ]);
    });
    if (!settled.ok) return { stop: isCurrent(target) ? fail('db_unavailable') : 'idle' };
    for (const dead of settled.value) track('outbox_dead_added', { table: dead.table, error_code: dead.code });
    return null;
  }

  /**
   * The photo of a Libro created by hand (`covers`/`upload`), after its submit was accepted: uploaded
   * to Storage, then the Libro is sent again (`coverUploaded`) so its `cover_url` points to it. The
   * photo kept on the device is then forgotten (the signed URL shows it).
   */
  async function sendCover(target: SyncTarget, entry: OutboxEntry): Promise<Stop | null> {
    const read = await enqueueWrite(target.db, async (tx) => {
      // Dropped meanwhile (its Libro turned out not to be the Reader's pending one).
      if (!(await stillPending(tx.db, [entry.seq])).has(entry.seq)) return null;
      const blocked = (await submitDependencies(tx.db, [entry])).get(entry.seq);
      const row = await tx.db.getFirstAsync<{ local_cover_uri: string | null }>(
        'SELECT local_cover_uri FROM books WHERE id = ?',
        [entry.rowId],
      );
      return { blocked, photo: row?.local_cover_uri ?? null };
    });
    if (!read.ok) return { stop: isCurrent(target) ? fail('db_unavailable') : 'idle' };
    if (!read.value) return null;
    const { blocked, photo } = read.value;
    if (blocked === 'waiting') return { stop: fail('sync_unknown') };
    if (blocked === 'dead') return settle(target, [{ seq: entry.seq, status: 'rejected', code: BOOK_SUBMIT_FAILED }]);
    // The photo is gone from the device: nothing left to upload.
    if (!photo) return settle(target, [{ seq: entry.seq, status: 'applied' }]);
    if (!uploadCover) return { stop: fail('sync_unknown') };
    const uploaded = await uploadCover(entry.rowId, photo);
    if (stopped) return { stop: 'idle' };
    if (!uploaded.ok) return { stop: fail(uploaded.error.code) };
    answered();
    if (uploaded.value !== 'uploaded') {
      return settle(target, [{ seq: entry.seq, status: 'rejected', code: 'cover_rejected' }]);
    }
    const request = submitRequestFromColumns(entry.rowId, entry.columns);
    let linked: CatalogBook | null = null;
    if (request && submit) {
      const response = await submit({ ...request, hasCover: true, coverUploaded: true });
      if (stopped) return { stop: 'idle' };
      if (!response.ok) return { stop: fail(response.error.code) };
      if (response.value.kind !== 'accepted') {
        return settle(target, [{ seq: entry.seq, status: 'rejected', code: 'cover_rejected' }]);
      }
      linked = response.value.book;
    }
    if (!isCurrent(target)) return { stop: 'idle' };
    const book = linked;
    const applied = await enqueueWrite(target.db, async (tx) => {
      if (book) await applySubmittedBook(tx, book, target.userId);
      await tx.db.runAsync('UPDATE books SET local_cover_uri = NULL WHERE id = ?', [entry.rowId]);
      return settleOutbox(tx, [{ seq: entry.seq, status: 'applied' }]);
    });
    if (!applied.ok) return { stop: isCurrent(target) ? fail('db_unavailable') : 'idle' };
    return null;
  }

  /**
   * Row changes (`user_books`…) to `sync_push`, in one call. An entry whose Libro created by hand was
   * refused for good goes to `outbox_dead` without being sent; one whose submit is still pending
   * (never expected: entries go in `seq` order) is not sent, nor anything after it.
   */
  async function sendRows(target: SyncTarget, batch: OutboxEntry[]): Promise<Stop | null> {
    const checked = await enqueueWrite(target.db, async (tx) => {
      // Entries an earlier step of this run settled (a refused submit's dependents) are done.
      const pending = await stillPending(tx.db, batch.map((entry) => entry.seq));
      const rows = batch.filter((entry) => pending.has(entry.seq));
      return { rows, blocked: await submitDependencies(tx.db, rows) };
    });
    if (!checked.ok) return { stop: isCurrent(target) ? fail('db_unavailable') : 'idle' };
    const { rows, blocked } = checked.value;
    const waiting = rows.findIndex((entry) => blocked.get(entry.seq) === 'waiting');
    const considered = waiting < 0 ? rows : rows.slice(0, waiting);
    const local: OutboxSettlement[] = considered
      .filter((entry) => blocked.get(entry.seq) === 'dead')
      .map((entry) => ({ seq: entry.seq, status: 'rejected', code: BOOK_SUBMIT_FAILED }));
    const sendable = considered.filter((entry) => !blocked.has(entry.seq));

    let settlements: OutboxSettlement[] = local;
    if (sendable.length > 0) {
      const response = await push(
        sendable.map((entry) => pushEntry({ ...entry, table: entry.table as SyncedTable, op: entry.op as RowOp })),
      );
      if (stopped) return { stop: 'idle' };
      if (!response.ok) return { stop: fail(response.error.code) };
      answered();
      if (response.value.kind === 'app_outdated') {
        outdated = true;
        runInfo.code = 'app_outdated';
        onAppOutdated();
        return { stop: 'app_outdated' };
      }
      if (response.value.kind === 'account_deleted') {
        // Only for the Reader whose outbox this was (not one who signed in meanwhile).
        if (!isCurrent(target)) return { stop: 'idle' };
        await onAccountDeleted(target.userId);
        return { stop: 'account_deleted' };
      }
      const results = new Map(response.value.results.map((result) => [result.seq, result]));
      const answers: OutboxSettlement[] = sendable.flatMap((entry) => {
        const result = results.get(entry.seq);
        return result ? [result] : [];
      });
      settlements = [...local, ...answers];
      const stop = await settle(target, settlements);
      if (stop) return stop;
      // An answer without a result for some entry: they stay in the outbox; try again later.
      if (answers.length < sendable.length) return { stop: fail('sync_unknown') };
    } else {
      const stop = await settle(target, settlements);
      if (stop) return stop;
    }
    if (waiting >= 0) return { stop: fail('sync_unknown') };
    return null;
  }

  async function upload(): Promise<SyncRunOutcome> {
    let uploaded = false;
    for (;;) {
      if (stopped || outdated) return 'idle';
      const target = getTarget();
      if (!target) return 'idle';
      runInfo.target = target;
      const read = await enqueueWrite(target.db, (tx) => readOutboxBatch(tx.db, batchSize, [...waitingBooks]));
      // The database closed meanwhile (sign-out): nothing to do; the next Reader starts afresh.
      // Still open: a local failure, tried again later.
      if (!read.ok) return isCurrent(target) ? fail('db_unavailable') : 'idle';
      const batch = read.value;
      if (batch.length === 0) return download(target, uploaded);

      // In `seq` order: a Libro created by hand (book-submit) before the rows that reference it,
      // its photo after; consecutive row changes in one sync_push call.
      let index = 0;
      while (index < batch.length) {
        const entry = batch[index];
        let stop: Stop | null;
        if (entry.table === 'books') {
          stop = await sendSubmit(target, entry);
          index += 1;
        } else if (entry.table === 'covers') {
          stop = await sendCover(target, entry);
          index += 1;
        } else {
          let end = index;
          while (end < batch.length && batch[end].table !== 'books' && batch[end].table !== 'covers') end += 1;
          stop = await sendRows(target, batch.slice(index, end));
          index = end;
        }
        if (stop) {
          if ('reread' in stop) break;
          return stop.stop;
        }
      }
      uploaded = true;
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
      if (requestOptions?.review) waitingBooks.clear();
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
