import { appError, err, ok, type Result } from '@/domain/result';

import { track as defaultTrack } from '../analytics/events';
import type { OutboxCounts } from '../db/outbox';
import {
  deleteSessionDatabase,
  getDatabaseState,
  openSessionDatabase,
  readOutboxCounts,
  type DatabaseState,
} from '../db/session-database';
import { isOnline, onConnectivityChange } from '../sync/connectivity';
import { flushSync } from '../sync/runtime';
import { forgetInitialPull, getSyncFlags, setSessionExpired } from '../sync/status';
import { signOut as defaultSignOut } from './google';
import { readStoredUserId } from './session';

/**
 * Cerrar sesión sin perder cambios (Historia 2.6). One flow for every «Cerrar sesión» and «Volver a
 * entrar» of the app (and for `account_deleted`), one run at a time:
 *
 * 1. Count what this device has not uploaded (`prepareSignOut`), opening the Reader's database if
 *    it is not open yet (cold start).
 * 2. Something pending and a way to upload it (network, a valid session): upload it first, at most
 *    `SIGN_OUT_UPLOAD_TIMEOUT_MS` (`flushBeforeSignOut`, «Subiendo tus cambios…»).
 * 3. Still something pending, changes the server refused (`outbox_dead`), or another tab owns the
 *    database: ask (`confirm`, the Hoja, with the reason and the counts). «Cancelar» touches nothing.
 *    While the Hoja is open, the network coming back (or «Reintentar subir») uploads again.
 * 4. `completeSignOut`: Supabase's `signOut` (the stored session goes, also offline), then, only
 *    once the session is gone and no upload is still running, the Reader's local database, then the
 *    engine's state for that Reader.
 *
 * The local database is deleted only when it was counted here: a database another tab owns, or one
 * that could not be read, stays on the device with what it holds.
 */

/** Longest wait for the upload before asking. */
export const SIGN_OUT_UPLOAD_TIMEOUT_MS = 15_000;

/** Longest extra wait, before deleting, for an upload that outlived its timeout. */
export const SIGN_OUT_SETTLE_TIMEOUT_MS = 10_000;

/** What signing out would lose: pending changes and changes the server refused (`outbox_dead`). */
export type SignOutCounts = OutboxCounts;

/** What `prepareSignOut` found on this device for the signed-in Reader. */
export interface SignOutPlan {
  /** The Reader signing out, or null when no session is known on this device. */
  userId: string | null;
  /** Null when unknown: another tab owns the database. */
  counts: SignOutCounts | null;
  /** Whether the local database was counted here and may be deleted after signing out. */
  deletable: boolean;
  /** Another browser tab owns the Reader's database (it may hold changes not uploaded). */
  otherTab: boolean;
}

/**
 * Why the Hoja asks: `offline` (no network), `upload_failed` (the upload did not end or the server
 * refused changes), `session_expired` (nothing can go up without a session), `other_tab`.
 */
export type SignOutReason = 'offline' | 'upload_failed' | 'session_expired' | 'other_tab';

/**
 * `idle`. `preparing`: counting. `uploading`: «Subiendo tus cambios…». `confirm`: the Hoja asks;
 * `busy` while it uploads again (`retrying`) or signs out after «Cerrar sesión y perderlos»
 * (`signing-out`); `canRetry` when uploading again may help. `signing-out`: without the Hoja.
 */
export type SignOutState =
  | { phase: 'idle' }
  | { phase: 'preparing' }
  | { phase: 'uploading' }
  | {
      phase: 'confirm';
      counts: SignOutCounts | null;
      reason: SignOutReason;
      canRetry: boolean;
      busy: 'retrying' | 'signing-out' | null;
    }
  | { phase: 'signing-out' };

export interface StartSignOutOptions {
  /** «Volver a entrar» after an expired session: nothing can go up without a session. */
  skipUpload?: boolean;
}

/** How a call went. `busy`: another step was already running; nothing was done. */
export type SignOutOutcome = 'busy' | 'confirm' | 'signed-out' | 'failed';

export interface SignOutDependencies {
  getDatabaseState: () => DatabaseState;
  openDatabase: (userId: string) => Promise<unknown>;
  readOutboxCounts: (userId: string) => Promise<Result<OutboxCounts> | null>;
  readStoredUserId: () => Promise<string | null>;
  flush: () => Promise<void>;
  isOnline: () => boolean;
  onConnectivityChange: (listener: (online: boolean) => void) => () => void;
  isSessionExpired: () => boolean;
  signOut: () => Promise<Result<void>>;
  deleteSessionDatabase: (userId: string) => Promise<void>;
  forgetInitialPull: (userId: string) => void;
  setSessionExpired: (expired: boolean) => void;
  track: typeof defaultTrack;
  uploadTimeoutMs: number;
  settleTimeoutMs: number;
  setTimer: (task: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer: (timer: ReturnType<typeof setTimeout>) => void;
}

const NOTHING: SignOutCounts = { pending: 0, dead: 0 };
const IDLE: SignOutState = { phase: 'idle' };

/** Side effects that must never stop the flow half-way. */
function quietly(task: () => void): void {
  try {
    task();
  } catch {
    // Ignored: the sign-out goes on.
  }
}

function needsAsking(plan: SignOutPlan): boolean {
  return plan.otherTab || (plan.counts !== null && (plan.counts.pending > 0 || plan.counts.dead > 0));
}

export function createSignOutFlow(overrides: Partial<SignOutDependencies> = {}) {
  const deps: SignOutDependencies = {
    getDatabaseState,
    openDatabase: openSessionDatabase,
    readOutboxCounts,
    readStoredUserId,
    // Lazy: src/data/sync/runtime.ts imports this module too.
    flush: () => flushSync(),
    isOnline,
    onConnectivityChange,
    isSessionExpired: () => getSyncFlags().sessionExpired,
    signOut: defaultSignOut,
    deleteSessionDatabase,
    forgetInitialPull,
    setSessionExpired,
    track: defaultTrack,
    uploadTimeoutMs: SIGN_OUT_UPLOAD_TIMEOUT_MS,
    settleTimeoutMs: SIGN_OUT_SETTLE_TIMEOUT_MS,
    setTimer: (task, ms) => setTimeout(task, ms),
    clearTimer: (timer) => clearTimeout(timer),
    ...overrides,
  };

  let state: SignOutState = IDLE;
  // The plan the Hoja is asking about (phase `confirm`).
  let asking: SignOutPlan | null = null;
  // The upload started for the sign-out, until it settles (also after a timeout).
  let inflight: Promise<void> | null = null;
  // `account_deleted` arrived while a sign-out was running: it ends signing out and deleting.
  let deletedAccount: string | null = null;
  let offConnectivity: (() => void) | null = null;
  const subscribers = new Set<() => void>();
  const failureListeners = new Set<() => void>();

  function publish(next: SignOutState): void {
    state = next;
    if (next.phase !== 'confirm' && offConnectivity) {
      offConnectivity();
      offConnectivity = null;
    }
    for (const subscriber of [...subscribers]) quietly(subscriber);
  }

  function reportFailure(): void {
    for (const listener of [...failureListeners]) quietly(listener);
  }

  /**
   * Counts what the signed-in Reader would lose, opening their database first when none is open
   * (cold start, from the stored session). Zero (and nothing to delete) in online mode and when the
   * database cannot be read; unknown (`otherTab`) when another tab owns it.
   */
  async function prepareSignOut(): Promise<SignOutPlan> {
    let userId = deps.getDatabaseState().userId;
    if (!userId) {
      try {
        userId = await deps.readStoredUserId();
      } catch {
        userId = null;
      }
      if (userId) {
        try {
          await deps.openDatabase(userId);
        } catch {
          // Counted below as unreadable.
        }
      }
    }
    if (!userId) return { userId: null, counts: NOTHING, deletable: false, otherTab: false };
    let read: Result<OutboxCounts> | null;
    try {
      read = await deps.readOutboxCounts(userId);
    } catch {
      read = null;
    }
    const now = deps.getDatabaseState();
    if (now.userId === userId && now.mode === 'locked') {
      return { userId, counts: null, deletable: false, otherTab: true };
    }
    if (!read || !read.ok || now.mode !== 'local' || now.userId !== userId) {
      return { userId, counts: NOTHING, deletable: false, otherTab: false };
    }
    return { userId, counts: read.value, deletable: true, otherTab: false };
  }

  /** Starts the upload (or joins the one running) and remembers it until it settles. */
  function startFlush(): Promise<void> {
    if (inflight) return inflight;
    const run: Promise<void> = deps
      .flush()
      .catch(() => undefined)
      .then(() => {
        if (inflight === run) inflight = null;
      });
    inflight = run;
    return run;
  }

  /**
   * Waits until no upload started by the sign-out is running, at most `settleTimeoutMs`. After that
   * the sign-out goes on: once the database is closed, a late answer can no longer write to it (the
   * engine checks that its database is still the current one, and closing only drains writes
   * already queued).
   */
  async function settleFlush(): Promise<void> {
    if (!inflight) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<void>((resolve) => {
      timer = deps.setTimer(resolve, deps.settleTimeoutMs);
    });
    try {
      await Promise.race([
        (async () => {
          while (inflight) await inflight;
        })(),
        timeout,
      ]);
    } finally {
      if (timer) deps.clearTimer(timer);
    }
  }

  /**
   * Uploads what is pending now, waiting at most `timeoutMs`, and counts again. A longer upload goes
   * on; nothing is deleted until it settles (`completeSignOut`).
   */
  async function flushBeforeSignOut(timeoutMs = deps.uploadTimeoutMs): Promise<SignOutPlan> {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<void>((resolve) => {
      timer = deps.setTimer(resolve, timeoutMs);
    });
    try {
      await Promise.race([startFlush(), timeout]);
    } finally {
      if (timer) deps.clearTimer(timer);
    }
    return prepareSignOut();
  }

  /**
   * Signs out and then, only once the stored session is gone (also when the server could not be
   * reached) and the upload settled, deletes the Reader's local database (when `plan.deletable`) and
   * forgets the engine's state for them. If the session is still stored, or that cannot be checked,
   * nothing is deleted and it fails.
   */
  async function completeSignOut(plan: SignOutPlan): Promise<Result<void>> {
    let result: Result<void>;
    try {
      result = await deps.signOut();
    } catch (cause) {
      result = err(appError('auth_unknown', cause));
    }
    const { userId } = plan;
    let stored: string | null;
    try {
      stored = await deps.readStoredUserId();
    } catch (cause) {
      return err(appError('auth_unknown', cause));
    }
    if (userId && stored === userId) return result.ok ? err(appError('auth_unknown')) : result;
    await settleFlush();
    if (userId) {
      if (plan.deletable) {
        try {
          await deps.deleteSessionDatabase(userId);
        } catch {
          // Left on the device; the session is gone either way.
        }
      }
      quietly(() => deps.forgetInitialPull(userId));
    }
    quietly(() => deps.setSessionExpired(false));
    // A network failure on the server side does not matter: the session on this device is gone.
    return ok(undefined);
  }

  async function finish(plan: SignOutPlan): Promise<SignOutOutcome> {
    let outcome: SignOutOutcome;
    try {
      const result = await completeSignOut(plan);
      outcome = result.ok ? 'signed-out' : 'failed';
    } catch {
      outcome = 'failed';
    }
    asking = null;
    deletedAccount = null;
    publish(IDLE);
    if (outcome === 'failed') reportFailure();
    return outcome;
  }

  function fail(): SignOutOutcome {
    asking = null;
    publish(IDLE);
    reportFailure();
    return 'failed';
  }

  function reasonFor(plan: SignOutPlan, expired: boolean): SignOutReason {
    if (plan.otherTab) return 'other_tab';
    if (expired) return 'session_expired';
    return deps.isOnline() ? 'upload_failed' : 'offline';
  }

  function ask(plan: SignOutPlan, reason: SignOutReason): void {
    asking = plan;
    const canRetry = reason === 'offline' || reason === 'upload_failed';
    publish({ phase: 'confirm', counts: plan.counts, reason, canRetry, busy: null });
    if (canRetry && !offConnectivity) {
      offConnectivity = deps.onConnectivityChange((online) => {
        if (online) void retryUpload();
      });
    }
  }

  /** `account_deleted` arrived during this sign-out: sign out and delete, without asking. */
  function takeDeletedAccount(plan: SignOutPlan): SignOutPlan | null {
    if (!deletedAccount || deletedAccount !== plan.userId) return null;
    return { ...plan, deletable: true };
  }

  /**
   * «Cerrar sesión» / «Volver a entrar». One at a time: a second call while one runs (or while the
   * Hoja asks) does nothing and answers `busy`.
   */
  async function startSignOut(options: StartSignOutOptions = {}): Promise<SignOutOutcome> {
    if (state.phase !== 'idle') return 'busy';
    // Taken synchronously: a second tap in the same moment finds it busy.
    publish({ phase: 'preparing' });
    try {
      let plan = await prepareSignOut();
      const expired = Boolean(options.skipUpload) || deps.isSessionExpired();
      if (!plan.otherTab && plan.counts && plan.counts.pending > 0 && !expired && deps.isOnline()) {
        publish({ phase: 'uploading' });
        plan = await flushBeforeSignOut();
      }
      const deleted = takeDeletedAccount(plan);
      if (deleted) {
        publish({ phase: 'signing-out' });
        return await finish(deleted);
      }
      if (needsAsking(plan)) {
        ask(plan, reasonFor(plan, expired));
        return 'confirm';
      }
      publish({ phase: 'signing-out' });
      return await finish(plan);
    } catch {
      return fail();
    }
  }

  /**
   * «Cerrar sesión y perderlos» in the Hoja: waits (bounded) for an upload still running, counts again
   * (nothing left: signs out without recording a loss; another Reader meanwhile: fails), records the
   * loss (counts only) and signs out.
   */
  async function confirmSignOut(): Promise<SignOutOutcome> {
    const before = asking;
    if (state.phase !== 'confirm' || state.busy || !before) return 'busy';
    publish({ ...state, busy: 'signing-out' });
    try {
      await settleFlush();
      const plan = before.otherTab ? before : await prepareSignOut();
      if (plan.userId !== before.userId) return fail();
      if (needsAsking(plan) && plan.counts) {
        const { pending, dead } = plan.counts;
        quietly(() => deps.track('sign_out_with_pending', { pending, dead }));
      }
      return await finish(plan);
    } catch {
      return fail();
    }
  }

  /**
   * «Reintentar subir» (and the network coming back) while the Hoja asks: uploads again and counts;
   * nothing left to lose signs out, otherwise the Hoja asks with what is left.
   */
  async function retryUpload(): Promise<SignOutOutcome> {
    const before = asking;
    if (state.phase !== 'confirm' || state.busy || !state.canRetry || !before) return 'busy';
    publish({ ...state, busy: 'retrying' });
    try {
      let plan = await flushBeforeSignOut();
      if (state.phase !== 'confirm') return 'busy';
      if (plan.userId !== before.userId) return fail();
      const deleted = takeDeletedAccount(plan);
      if (deleted) plan = deleted;
      if (deleted || !needsAsking(plan)) {
        publish({ ...state, busy: 'signing-out' });
        return await finish(plan);
      }
      ask(plan, reasonFor(plan, false));
      return 'confirm';
    } catch {
      return fail();
    }
  }

  /** «Cancelar», Esc, atrás or «Cerrar» in the Hoja: nothing is touched. */
  function cancelSignOut(): void {
    if (state.phase !== 'confirm' || state.busy) return;
    asking = null;
    publish(IDLE);
  }

  /**
   * The server said `account_deleted` (src/data/sync/runtime.ts): deletes the Reader's local data and
   * signs out, through the same lock. A Hoja that is only asking closes; a sign-out already running
   * finishes the job (signs out and deletes, without asking).
   */
  async function accountDeleted(userId: string): Promise<void> {
    if (state.phase === 'confirm' && !state.busy) {
      asking = null;
    } else if (state.phase !== 'idle') {
      deletedAccount = userId;
      return;
    }
    publish({ phase: 'signing-out' });
    try {
      quietly(() => deps.forgetInitialPull(userId));
      try {
        await deps.deleteSessionDatabase(userId);
      } catch {
        // Signing out matters more: the account is gone either way.
      }
    } finally {
      try {
        await deps.signOut();
      } catch {
        // The session goes with the account.
      }
      deletedAccount = null;
      publish(IDLE);
    }
  }

  return {
    prepareSignOut,
    flushBeforeSignOut,
    completeSignOut,
    startSignOut,
    confirmSignOut,
    retryUpload,
    cancelSignOut,
    accountDeleted,
    getState: (): SignOutState => state,
    subscribe(subscriber: () => void): () => void {
      subscribers.add(subscriber);
      return () => {
        subscribers.delete(subscriber);
      };
    },
    /** Called when a sign-out fails (the UI shows «No pudimos cerrar sesión…»). */
    onFailure(listener: () => void): () => void {
      failureListeners.add(listener);
      return () => {
        failureListeners.delete(listener);
      };
    },
  };
}

export type SignOutFlow = ReturnType<typeof createSignOutFlow>;

/** The app's single sign-out flow (every button uses this one, so only one runs at a time). */
export const signOutFlow: SignOutFlow = createSignOutFlow();
