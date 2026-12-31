import { databaseFileName, type OpenedDatabase } from './database';

/** Web Lock held by the tab that owns the local database (only one tab may open it). */
export const TAB_LOCK_NAME = 'library-db';

let tabLock: Promise<boolean> | null = null;
// Frees the held lock (resolves the promise the lock callback returned).
let releaseHeldLock: (() => void) | null = null;

/**
 * Whether this browser can keep the database on the device: SQLite on the web needs
 * `crossOriginIsolated` (SharedArrayBuffer) and OPFS. Safari/WebKit and GitHub Pages (which cannot
 * send COOP/COEP) are not isolated: there the app works online only (AD-11).
 */
export function supportsLocalDatabase(): boolean {
  if (globalThis.crossOriginIsolated !== true) return false;
  const storage = (globalThis.navigator as Navigator | undefined)?.storage;
  return typeof storage?.getDirectory === 'function';
}

/**
 * How long a tab waits for the lock when it is taken. Long enough for a reloading tab to get its
 * own lock back from the document it replaces, short enough to show the notice quickly.
 */
const LOCK_WAIT_MS = 1500;

type LockRequest = (
  name: string,
  options: LockOptions,
  callback: (lock: Lock | null) => Promise<void> | undefined,
) => Promise<unknown>;

/** Asks for the lock; on success it is held until the tab goes away. */
function requestLock(request: LockRequest, options: LockOptions): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    request(TAB_LOCK_NAME, options, (lock) => {
      if (!lock) {
        resolve(false);
        return undefined;
      }
      resolve(true);
      // Held until releaseTabLock() (sign-out) or until the tab closes or reloads.
      return new Promise<void>((release) => {
        releaseHeldLock = release;
      });
    }).catch(() => resolve(false));
  });
}

/**
 * Takes the tab lock and keeps it until releaseTabLock() or the tab goes away. False when another
 * tab holds it: expo-sqlite's OPFS storage allows a single connection, so this tab must not open
 * the database.
 * `ifAvailable` first; if taken, a short wait, since a reload briefly overlaps the old document.
 */
function acquireTabLock(): Promise<boolean> {
  if (tabLock) return tabLock;
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  // Without Web Locks there is no way to know about other tabs; the open itself fails if another
  // tab has the files, and the app then stays online.
  if (!locks?.request) return (tabLock = Promise.resolve(true));
  const request = locks.request.bind(locks) as LockRequest;
  tabLock = requestLock(request, { ifAvailable: true }).then((held) => {
    if (held) return true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LOCK_WAIT_MS);
    return requestLock(request, { signal: controller.signal }).finally(() => clearTimeout(timer));
  });
  // A tab that did not get the lock asks again next time (after the other tab closed).
  void tabLock.then((held) => {
    if (!held) tabLock = null;
  });
  return tabLock;
}

/**
 * Lets another tab take the database once this one closed it (sign-out). Call after closing the
 * database; the next open asks for the lock again.
 */
export function releaseTabLock(): void {
  const release = releaseHeldLock;
  releaseHeldLock = null;
  tabLock = null;
  release?.();
}

/**
 * Browser: opens `library-<uid>.db` in OPFS only when the page is `crossOriginIsolated` and this
 * tab holds the tab lock. expo-sqlite (and its .wasm) is loaded only then, so browsers without
 * isolation never download it. Throws when SQLite fails to open; session-database.ts turns that
 * into `db_unavailable`.
 */
export async function openReaderDatabase(userId: string): Promise<OpenedDatabase> {
  if (!supportsLocalDatabase()) return { kind: 'unsupported' };
  if (!(await acquireTabLock())) return { kind: 'locked' };
  const { openDatabaseAsync } = await import('expo-sqlite');
  const db = await openDatabaseAsync(databaseFileName(userId));
  return { kind: 'local', db };
}

/**
 * Deletes the Reader's database from OPFS (account deleted). Call with the database closed. Nothing
 * to delete in a browser that never kept one.
 */
export async function deleteReaderDatabase(userId: string): Promise<void> {
  if (!supportsLocalDatabase()) return;
  const { deleteDatabaseAsync } = await import('expo-sqlite');
  await deleteDatabaseAsync(databaseFileName(userId));
}
