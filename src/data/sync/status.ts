import type { AppErrorCode } from '@/domain/result';

/**
 * What the app learned from the server that the whole app must react to. `appOutdated`: this app is
 * older than `app_config.min_supported_version`; the root layout shows the mandatory update screen.
 * It lasts until the app restarts (a new version).
 */
export interface SyncFlags {
  appOutdated: boolean;
  /** The server refused the session (`sync_session`): Perfil and Biblioteca ask to sign in again. */
  sessionExpired: boolean;
  /**
   * The first download of each Reader on this device (Historia 2.5), by uid: `done` once it ended
   * (in this launch, or in an earlier one: the device has a cursor), `failed` (with the code) while
   * runs end without it. Missing: not known yet (the Biblioteca shows its loading state, not a false empty one).
   */
  initialPull: Readonly<Record<string, InitialPullState>>;
}

export type InitialPullState = { status: 'done' } | { status: 'failed'; code: AppErrorCode };

const INITIAL: SyncFlags = { appOutdated: false, sessionExpired: false, initialPull: {} };

let flags: SyncFlags = INITIAL;
const subscribers = new Set<() => void>();

function publish(next: SyncFlags): void {
  flags = next;
  for (const subscriber of [...subscribers]) subscriber();
}

export function getSyncFlags(): SyncFlags {
  return flags;
}

export function subscribeSyncFlags(subscriber: () => void): () => void {
  subscribers.add(subscriber);
  return () => {
    subscribers.delete(subscriber);
  };
}

/** The server said `app_outdated`: nothing else may be written until the app is updated. */
export function markAppOutdated(): void {
  if (!flags.appOutdated) publish({ ...flags, appOutdated: true });
}

/** The upload's session expired (true) or works again (false). */
export function setSessionExpired(expired: boolean): void {
  if (flags.sessionExpired !== expired) publish({ ...flags, sessionExpired: expired });
}

/**
 * How `userId`'s first download on this device went. `done` is final; `failed` becomes `done` when
 * a later one ends; null (forget a failure) when it is tried again.
 */
export function setInitialPull(userId: string, value: InitialPullState | null): void {
  const current = flags.initialPull[userId];
  if (current?.status === 'done' || (value === null && current === undefined)) return;
  if (current && value && JSON.stringify(current) === JSON.stringify(value)) return;
  const next = { ...flags.initialPull };
  if (value === null) delete next[userId];
  else next[userId] = value;
  publish({ ...flags, initialPull: next });
}

/** The Reader's local database was deleted: their next first download starts from unknown. */
export function forgetInitialPull(userId: string): void {
  if (!(userId in flags.initialPull)) return;
  const next = { ...flags.initialPull };
  delete next[userId];
  publish({ ...flags, initialPull: next });
}

/** Tests only: back to the initial state. */
export function resetSyncFlags(): void {
  publish(INITIAL);
}

type AccountDeletedListener = (userId: string) => void;
const accountDeletedListeners = new Set<AccountDeletedListener>();

/**
 * The server said `account_deleted` for `userId` (from the engine or an online write). The sync
 * runtime listens: it deletes the Reader's local database and signs out.
 */
export function reportAccountDeleted(userId: string): void {
  for (const listener of [...accountDeletedListeners]) {
    try {
      listener(userId);
    } catch {
      // One broken listener must not stop the others.
    }
  }
}

export function onAccountDeleted(listener: AccountDeletedListener): () => void {
  accountDeletedListeners.add(listener);
  return () => {
    accountDeletedListeners.delete(listener);
  };
}
