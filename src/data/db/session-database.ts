import type { Profile } from '@/domain/profile';
import { appError, err, ok, type AppErrorCode, type Result } from '@/domain/result';

import {
  createLocalProfileRepository,
  createOnlineProfileRepository,
  fetchRemoteProfile,
  type ProfileRepository,
} from '../repositories/profile-repository';
import {
  createLocalUserBookRepository,
  type UserBookRepository,
} from '../repositories/user-book-repository';
import { createOnlineUserBookRepository } from '../repositories/user-book-repository.online';
import { createLocalListRepository, type ListRepository } from '../repositories/list-repository';
import { createOnlineListRepository } from '../repositories/list-repository.online';
import type { Database } from './database';
import { migrate } from './migrate';
import { countDeadListNames, countOutbox, type OutboxCounts } from './outbox';
import { deleteReaderDatabase, openReaderDatabase, releaseTabLock } from './open-database';
import { drainWrites } from './write-queue';

/**
 * `closed`: no Reader (signed out) or not opened yet. `local`: the Reader's SQLite database is open.
 * `online`: no local database; repositories read from Supabase. `locked`: web only, another tab
 * owns the database; this tab shows a notice and does not open it.
 */
export type DatabaseMode = 'closed' | 'local' | 'online' | 'locked';

/**
 * Why the app runs online: `unsupported_browser` (no `crossOriginIsolated`: Safari/WebKit, GitHub
 * Pages; Perfil shows a discreet notice) or `db_unavailable` (opening or migrating failed).
 */
export type OnlineReason = 'unsupported_browser' | 'db_unavailable';

export interface DatabaseState {
  userId: string | null;
  mode: DatabaseMode;
  onlineReason: OnlineReason | null;
}

const CLOSED: DatabaseState = { userId: null, mode: 'closed', onlineReason: null };

let state: DatabaseState = CLOSED;
let db: Database | null = null;
let profiles: ProfileRepository = createOnlineProfileRepository();
// The Biblioteca: local (SQLite) or online (Supabase + sync_push); none while closed or locked.
let library: UserBookRepository | null = null;
// The Listas (Historia 3.2): the same mode as the Biblioteca.
let lists: ListRepository | null = null;
const subscribers = new Set<() => void>();

// Opening and closing run one after the other, so Reader A's file is always closed before Reader
// B's is opened, whatever order the calls arrive in.
let queue: Promise<unknown> = Promise.resolve();
let opening: { userId: string; promise: Promise<DatabaseState> } | null = null;

// The signed-in Reader whose database may be open (set by openSessionDatabase, cleared by
// closeSessionDatabase). Late calls for anyone else (work still running after sign-out) do nothing.
let currentUserId: string | null = null;
// Bumped on every close and Reader change, so an open that started before never wins after it.
let generation = 0;

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

function publish(next: DatabaseState): void {
  state = next;
  for (const subscriber of [...subscribers]) subscriber();
}

/** Logs without PII: only codes and error names, never the uid or file name. */
function logUnavailable(stage: 'open' | 'migrate', cause: unknown): void {
  const name = (cause as { name?: unknown } | null)?.name;
  const code: AppErrorCode = 'db_unavailable';
  console.warn('[db] local database unavailable', { code, stage, name: typeof name === 'string' ? name : 'unknown' });
}

async function closeCurrent(): Promise<void> {
  const current = db;
  db = null;
  profiles = createOnlineProfileRepository();
  library = null;
  lists = null;
  if (state.mode !== 'closed') publish(CLOSED);
  if (!current) return;
  // Writes already queued finish (or fail) before the file closes: none is cut in the middle.
  await drainWrites();
  try {
    await current.closeAsync();
  } catch {
    // Already closed or broken: nothing else holds it.
  }
}

/** Outcomes worth keeping: a transient `db_unavailable` or a `locked` tab is tried again. */
function isSettled(value: DatabaseState): boolean {
  return value.mode === 'local' || (value.mode === 'online' && value.onlineReason === 'unsupported_browser');
}

function closedFor(userId: string): DatabaseState {
  return { userId, mode: 'closed', onlineReason: null };
}

async function openFor(userId: string, startedAt: number): Promise<DatabaseState> {
  if (startedAt !== generation || currentUserId !== userId) return closedFor(userId);
  if (state.userId === userId && isSettled(state)) return state;
  // Retrying the same Reader (nothing open): keep the current mode visible meanwhile, no flicker.
  if (db || state.userId !== userId) await closeCurrent();

  let opened;
  try {
    opened = await openReaderDatabase(userId);
  } catch (cause) {
    logUnavailable('open', cause);
    library = createOnlineUserBookRepository(userId);
    lists = createOnlineListRepository(userId);
    publish({ userId, mode: 'online', onlineReason: 'db_unavailable' });
    return state;
  }

  if (opened.kind === 'unsupported') {
    library = createOnlineUserBookRepository(userId);
    lists = createOnlineListRepository(userId);
    publish({ userId, mode: 'online', onlineReason: 'unsupported_browser' });
    return state;
  }
  if (opened.kind === 'locked') {
    publish({ userId, mode: 'locked', onlineReason: null });
    return state;
  }

  if (startedAt !== generation) {
    // Signed out (or another Reader) while opening: never keep this file open.
    if (opened.kind === 'local') await opened.db.closeAsync().catch(() => undefined);
    return closedFor(userId);
  }

  const migrated = await migrate(opened.db);
  if (!migrated.ok) {
    logUnavailable('migrate', migrated.error.cause);
    try {
      await opened.db.closeAsync();
    } catch {
      // Nothing else to release.
    }
    library = createOnlineUserBookRepository(userId);
    lists = createOnlineListRepository(userId);
    publish({ userId, mode: 'online', onlineReason: 'db_unavailable' });
    return state;
  }

  if (startedAt !== generation) {
    await opened.db.closeAsync().catch(() => undefined);
    return closedFor(userId);
  }
  db = opened.db;
  profiles = createLocalProfileRepository(opened.db);
  library = createLocalUserBookRepository(opened.db, userId);
  lists = createLocalListRepository(opened.db, userId);
  publish({ userId, mode: 'local', onlineReason: null });
  return state;
}

/**
 * Opens the database of the current Reader `userId` unless it is already open. Not for a Reader
 * who is no longer current: that call does nothing and answers `closed`.
 */
function ensureOpen(userId: string): Promise<DatabaseState> {
  if (currentUserId !== userId) return Promise.resolve(closedFor(userId));
  if (opening?.userId === userId) return opening.promise;
  const startedAt = generation;
  const promise = enqueue(() => openFor(userId, startedAt));
  const entry = { userId, promise };
  opening = entry;
  void promise.then((value) => {
    // Retry next time (recheck, foreground, another read) instead of keeping a failure.
    if (opening === entry && !isSettled(value)) opening = null;
  });
  return promise;
}

/**
 * Makes `userId` the signed-in Reader and opens their database (closing another Reader's first),
 * creating and migrating it the first time. Never fails: without a usable local database the app
 * runs online (`online`, or `locked` in a second browser tab); those are tried again on the next
 * call. Calls for the Reader already open, or being opened, share the same answer.
 */
export function openSessionDatabase(userId: string): Promise<DatabaseState> {
  if (currentUserId !== userId) {
    currentUserId = userId;
    generation += 1;
    opening = null;
  }
  return ensureOpen(userId);
}

/**
 * Closes the open database (sign-out, or no Reader) and frees the web tab lock. The file stays on
 * the device; the sign-out flow (src/data/auth/sign-out-flow.ts, Historia 2.6) deletes it afterwards
 * with deleteSessionDatabase. Work still running for that Reader can no longer reopen it.
 */
export function closeSessionDatabase(): Promise<void> {
  currentUserId = null;
  generation += 1;
  opening = null;
  return enqueue(async () => {
    await closeCurrent();
    releaseTabLock();
  });
}

/**
 * The Reader's account no longer exists (`sync_push` answered `account_deleted`): closes their
 * database and deletes its file from the device, with everything pending in it. The app then signs
 * out (src/data/sync/runtime.ts). For a Reader who is not the open one, only their file is deleted.
 * Never fails: a file that cannot be deleted is left as it is.
 */
export function deleteSessionDatabase(userId: string): Promise<void> {
  if (currentUserId !== userId && state.userId !== userId) {
    // Not the Reader whose database is open (another one signed in meanwhile): only their file goes;
    // the current Reader's database stays as it is.
    return enqueue(async () => {
      try {
        await deleteReaderDatabase(userId);
      } catch {
        // Left as it is.
      }
    });
  }
  if (currentUserId === userId) currentUserId = null;
  generation += 1;
  opening = null;
  return enqueue(async () => {
    await closeCurrent();
    releaseTabLock();
    try {
      await deleteReaderDatabase(userId);
    } catch {
      // Nothing more to do: the next sign-in of that account starts from the server anyway.
    }
  });
}

/**
 * The open local database of the signed-in Reader, for the upload engine (src/data/sync). Null
 * when there is none (signed out, online mode, locked tab).
 */
export function getSyncTarget(): { db: Database; userId: string } | null {
  if (state.mode !== 'local' || !db || !state.userId || currentUserId !== state.userId) return null;
  return { db, userId: state.userId };
}

/** Current state, for the hooks in src/data/hooks. */
export function getDatabaseState(): DatabaseState {
  return state;
}

/** Subscribes to changes of the database state (opened, closed, mode). */
export function subscribeDatabaseState(subscriber: () => void): () => void {
  subscribers.add(subscriber);
  return () => {
    subscribers.delete(subscriber);
  };
}

/**
 * The profile repository for the current Reader `userId`: local when their database is open,
 * online otherwise. Null when `userId` is no longer the signed-in Reader.
 */
async function getProfileRepository(userId: string): Promise<ProfileRepository | null> {
  const opened = await ensureOpen(userId);
  if (opened.mode === 'closed' || state.userId !== userId || currentUserId !== userId) return null;
  return profiles;
}

/**
 * The Reader's profile kept on this device, without the network. Null when there is none, when
 * the app runs online, or when the local database fails.
 */
export async function readLocalProfile(userId: string): Promise<Profile | null> {
  const opened = await ensureOpen(userId);
  if (opened.mode !== 'local' || opened.userId !== userId || currentUserId !== userId) return null;
  const result = await profiles.get(userId);
  return result.ok ? result.value : null;
}

/**
 * Keeps a profile brought from Supabase in the open local database. Nothing to do online, nor for
 * a Reader who signed out meanwhile.
 */
export async function storeProfile(profile: Profile): Promise<void> {
  const repository = await getProfileRepository(profile.id);
  await repository?.save(profile);
}

/**
 * The Reader's profile for the UI: from SQLite when the database is open, bringing it from
 * Supabase and keeping it when there is no local row yet; from Supabase in online mode. Opens the
 * database again if an earlier open failed.
 */
export async function loadProfile(userId: string): Promise<Result<Profile | null>> {
  const repository = await getProfileRepository(userId);
  // Signed out meanwhile: nothing to show, and nothing is reopened.
  if (!repository) return ok(null);
  const local = await repository.get(userId);
  if (!local.ok || local.value || state.mode !== 'local') return local;
  const remote = await fetchRemoteProfile(userId);
  if (!remote.ok || !remote.value) return remote;
  // Saving emits a `profiles` change: the hooks read again and find the row.
  await repository.save(remote.value);
  return ok(remote.value);
}

/**
 * The Biblioteca of the current Reader `userId`: over SQLite when their local database is open,
 * over Supabase (`user_books` with RLS, writes through `sync_push`) in online mode. Null in a
 * locked tab, or when `userId` is no longer the signed-in Reader.
 */
export async function getLibraryRepository(userId: string): Promise<UserBookRepository | null> {
  const opened = await ensureOpen(userId);
  if (opened.mode === 'closed' || opened.mode === 'locked') return null;
  if (state.userId !== userId || currentUserId !== userId) return null;
  return library;
}

/**
 * The Listas of the current Reader `userId` (Historia 3.2): over SQLite when their local database is
 * open, over Supabase (`lists` with RLS, writes through `sync_push`) in online mode. Null in a
 * locked tab, or when `userId` is no longer the signed-in Reader.
 */
export async function getListRepository(userId: string): Promise<ListRepository | null> {
  const opened = await ensureOpen(userId);
  if (opened.mode === 'closed' || opened.mode === 'locked') return null;
  if (state.userId !== userId || currentUserId !== userId) return null;
  return lists;
}

/**
 * How many of the Reader's changes wait to go up and how many the server refused, from their local
 * database. Zero and zero in online mode (each change goes up at once). Null in a locked tab or
 * when `userId` is no longer the signed-in Reader.
 */
export async function readOutboxCounts(userId: string): Promise<Result<OutboxCounts> | null> {
  const opened = await ensureOpen(userId);
  if (opened.mode === 'closed' || opened.mode === 'locked') return null;
  if (state.userId !== userId || currentUserId !== userId) return null;
  if (opened.mode === 'online' || !db) return ok({ pending: 0, dead: 0 });
  try {
    return ok(await countOutbox(db));
  } catch (cause) {
    return err(appError('db_unavailable', cause));
  }
}

/**
 * How many of the Reader's Listas the server refused because another of their Listas has the name
 * (Historia 3.2). Zero in online mode. Null in a locked tab or for a Reader no longer signed in.
 */
export async function readDeadListNames(userId: string): Promise<Result<number> | null> {
  const opened = await ensureOpen(userId);
  if (opened.mode === 'closed' || opened.mode === 'locked') return null;
  if (state.userId !== userId || currentUserId !== userId) return null;
  if (opened.mode === 'online' || !db) return ok(0);
  try {
    return ok(await countDeadListNames(db));
  } catch (cause) {
    return err(appError('db_unavailable', cause));
  }
}
