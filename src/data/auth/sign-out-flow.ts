import { appError, err, ok, type Result } from '@/domain/result';

import { track as defaultTrack } from '../analytics/events';
import {
  deleteSessionDatabase,
  getDatabaseState,
  readOutboxCounts,
  type DatabaseState,
} from '../db/session-database';
import type { OutboxCounts } from '../db/outbox';
import { isOnline } from '../sync/connectivity';
import { flushSync } from '../sync/runtime';
import { forgetInitialPull, getSyncFlags, setSessionExpired } from '../sync/status';
import { signOut as defaultSignOut } from './google';
import { readStoredUserId } from './session';

/**
 * Cerrar sesión sin perder cambios (Historia 2.6). One flow for every «Cerrar sesión» and «Volver a
 * entrar» of the app:
 *
 * 1. Count what this device has not uploaded (`prepareSignOut`).
 * 2. Something pending and a way to upload it (network, a valid session): upload it first, at most
 *    `SIGN_OUT_UPLOAD_TIMEOUT_MS` (`flushBeforeSignOut`, «Subiendo tus cambios…»).
 * 3. Still something pending (offline, the upload failed, the server refused part of it, the
 *    session expired): ask (`confirm`, the Hoja with how many changes would be lost). «Cancelar»
 *    touches nothing.
 * 4. `completeSignOut`: Supabase's `signOut` (the stored session goes, also offline), then, only
 *    once the session is gone, the Reader's local database (SQLite file / OPFS), then the engine's
 *    state for that Reader.
 *
 * The local database is deleted only when it could be counted (it was open here): a database this
 * tab does not own (another tab has it), or one that could not be read, stays on the device with
 * what it holds; nothing is ever deleted without being counted first.
 */

/** Longest wait for the upload before signing out; then the Reader is asked. */
export const SIGN_OUT_UPLOAD_TIMEOUT_MS = 15_000;

/** What signing out would lose: pending changes and changes the server refused (`outbox_dead`). */
export type SignOutCounts = OutboxCounts;

/** What `prepareSignOut` found on this device for the signed-in Reader. */
export interface SignOutPlan {
  /** The Reader signing out, or null when no session is known on this device. */
  userId: string | null;
  counts: SignOutCounts;
  /** Whether the local database was counted here and may be deleted after signing out. */
  deletable: boolean;
}

/**
 * `idle`: nothing running. `uploading`: «Subiendo tus cambios…». `confirm`: the Hoja asks (with
 * `counts`). `signing-out`: signing out and deleting the local database.
 */
export type SignOutState =
  | { phase: 'idle' }
  | { phase: 'uploading' }
  | { phase: 'confirm'; counts: SignOutCounts }
  | { phase: 'signing-out' };

export interface StartSignOutOptions {
  /** «Volver a entrar» after an expired session: nothing can go up without a session. */
  skipUpload?: boolean;
}

/** How a started sign-out went. `busy`: another one was already running; nothing was done. */
export type SignOutOutcome = 'busy' | 'confirm' | 'signed-out' | 'failed';

export interface SignOutDependencies {
  getDatabaseState: () => DatabaseState;
  readOutboxCounts: (userId: string) => Promise<Result<OutboxCounts> | null>;
  readStoredUserId: () => Promise<string | null>;
  flush: () => Promise<void>;
  isOnline: () => boolean;
  isSessionExpired: () => boolean;
  signOut: () => Promise<Result<void>>;
  deleteSessionDatabase: (userId: string) => Promise<void>;
  forgetInitialPull: (userId: string) => void;
  setSessionExpired: (expired: boolean) => void;
  track: typeof defaultTrack;
  uploadTimeoutMs: number;
  setTimer: (task: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer: (timer: ReturnType<typeof setTimeout>) => void;
}

const NOTHING: SignOutCounts = { pending: 0, dead: 0 };
const IDLE: SignOutState = { phase: 'idle' };

export function createSignOutFlow(overrides: Partial<SignOutDependencies> = {}) {
  const deps: SignOutDependencies = {
    getDatabaseState,
    readOutboxCounts,
    readStoredUserId,
    flush: flushSync,
    isOnline,
    isSessionExpired: () => getSyncFlags().sessionExpired,
    signOut: defaultSignOut,
    deleteSessionDatabase,
    forgetInitialPull,
    setSessionExpired,
    track: defaultTrack,
    uploadTimeoutMs: SIGN_OUT_UPLOAD_TIMEOUT_MS,
    setTimer: (task, ms) => setTimeout(task, ms),
    clearTimer: (timer) => clearTimeout(timer),
    ...overrides,
  };

  let state: SignOutState = IDLE;
  // The plan the Hoja is asking about (phase `confirm`).
  let asking: SignOutPlan | null = null;
  const subscribers = new Set<() => void>();

  function publish(next: SignOutState): void {
    state = next;
    for (const subscriber of [...subscribers]) subscriber();
  }

  /**
   * Counts what the signed-in Reader would lose. Opens their database if it is not open yet. Zero
   * (and nothing to delete) in online mode (each change goes up at once), in a tab that does not own
   * the database, and when it cannot be read.
   */
  async function prepareSignOut(): Promise<SignOutPlan> {
    const userId = deps.getDatabaseState().userId ?? (await deps.readStoredUserId());
    if (!userId) return { userId: null, counts: NOTHING, deletable: false };
    let read: Result<OutboxCounts> | null;
    try {
      read = await deps.readOutboxCounts(userId);
    } catch {
      read = null;
    }
    const now = deps.getDatabaseState();
    if (!read || !read.ok || now.mode !== 'local' || now.userId !== userId) {
      return { userId, counts: NOTHING, deletable: false };
    }
    return { userId, counts: read.value, deletable: true };
  }

  /**
   * Uploads what is pending now, waiting at most `timeoutMs`, and counts again. The upload goes on
   * by itself if it takes longer (what reaches the server is not lost).
   */
  async function flushBeforeSignOut(timeoutMs = deps.uploadTimeoutMs): Promise<SignOutPlan> {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<void>((resolve) => {
      timer = deps.setTimer(resolve, timeoutMs);
    });
    try {
      await Promise.race([deps.flush().catch(() => undefined), timeout]);
    } finally {
      if (timer) deps.clearTimer(timer);
    }
    return prepareSignOut();
  }

  /**
   * Signs out and then, only once the stored session is gone (also when the server could not be
   * reached), deletes the Reader's local database (when `plan.deletable`) and forgets the engine's
   * state for them. If the session is still stored, nothing is deleted.
   */
  async function completeSignOut(plan: SignOutPlan): Promise<Result<void>> {
    let result: Result<void>;
    try {
      result = await deps.signOut();
    } catch (cause) {
      result = err(appError('auth_unknown', cause));
    }
    const { userId } = plan;
    let stored: string | null = null;
    try {
      stored = await deps.readStoredUserId();
    } catch {
      stored = null;
    }
    // The session is still there: signing out did not happen, so the database stays too.
    if (userId && stored === userId) return result.ok ? err(appError('auth_unknown')) : result;
    if (userId) {
      if (plan.deletable) {
        try {
          await deps.deleteSessionDatabase(userId);
        } catch {
          // Left on the device; the session is gone either way.
        }
      }
      deps.forgetInitialPull(userId);
    }
    deps.setSessionExpired(false);
    // A network failure on the server side does not matter: the session on this device is gone.
    return ok(undefined);
  }

  async function finish(plan: SignOutPlan): Promise<SignOutOutcome> {
    publish({ phase: 'signing-out' });
    try {
      const result = await completeSignOut(plan);
      return result.ok ? 'signed-out' : 'failed';
    } finally {
      asking = null;
      publish(IDLE);
    }
  }

  /**
   * «Cerrar sesión» / «Volver a entrar». One at a time: a second call while one runs (or while the
   * Hoja asks) does nothing and answers `busy`.
   */
  async function startSignOut(options: StartSignOutOptions = {}): Promise<SignOutOutcome> {
    if (state.phase !== 'idle') return 'busy';
    // Taken synchronously: a second tap in the same moment finds it busy.
    publish({ phase: 'signing-out' });
    try {
      let plan = await prepareSignOut();
      const canUpload = !options.skipUpload && !deps.isSessionExpired() && deps.isOnline();
      if (plan.counts.pending > 0 && canUpload) {
        publish({ phase: 'uploading' });
        plan = await flushBeforeSignOut();
      }
      if (plan.counts.pending > 0) {
        asking = plan;
        publish({ phase: 'confirm', counts: plan.counts });
        return 'confirm';
      }
      return await finish(plan);
    } catch {
      asking = null;
      publish(IDLE);
      return 'failed';
    }
  }

  /** «Cerrar sesión y perderlos» in the Hoja: records it (counts only) and signs out. */
  async function confirmSignOut(): Promise<SignOutOutcome> {
    const plan = asking;
    if (state.phase !== 'confirm' || !plan) return 'busy';
    deps.track('sign_out_with_pending', { pending: plan.counts.pending, dead: plan.counts.dead });
    return finish(plan);
  }

  /** «Cancelar», Esc, atrás or «Cerrar» in the Hoja: nothing is touched. */
  function cancelSignOut(): void {
    if (state.phase !== 'confirm') return;
    asking = null;
    publish(IDLE);
  }

  return {
    prepareSignOut,
    flushBeforeSignOut,
    completeSignOut,
    startSignOut,
    confirmSignOut,
    cancelSignOut,
    getState: (): SignOutState => state,
    subscribe(subscriber: () => void): () => void {
      subscribers.add(subscriber);
      return () => {
        subscribers.delete(subscriber);
      };
    },
  };
}

export type SignOutFlow = ReturnType<typeof createSignOutFlow>;

/** The app's single sign-out flow (every button uses this one, so only one runs at a time). */
export const signOutFlow: SignOutFlow = createSignOutFlow();
