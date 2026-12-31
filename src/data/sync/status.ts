/**
 * What the app learned from the server that the whole app must react to. `appOutdated`: this app is
 * older than `app_config.min_supported_version`; the root layout shows the mandatory update screen.
 * It lasts until the app restarts (a new version).
 */
export interface SyncFlags {
  appOutdated: boolean;
  /** The server refused the session (`sync_session`): Perfil and Biblioteca ask to sign in again. */
  sessionExpired: boolean;
}

let flags: SyncFlags = { appOutdated: false, sessionExpired: false };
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

/** Tests only: back to the initial state. */
export function resetSyncFlags(): void {
  publish({ appOutdated: false, sessionExpired: false });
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
