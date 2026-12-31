// The upload engine over a real SQLite database (node:sqlite adapter), with both variants of the
// write queue (phone: exclusive transaction; web: in-memory queue). The server is a fake
// (repositories/__tests__/fake-remote.ts) that applies entries with LWW per column.
import type { Result } from '@/domain/result';

import { onTableChange } from '../../db/change-bus';
import { openNodeDatabase, type NodeTestDatabase } from '../../db/__tests__/node-database';
import { migrate } from '../../db/migrate';
import { enqueueWrite as nativeEnqueueWrite } from '../../db/write-queue';
import { enqueueWrite as webEnqueueWrite } from '../../db/write-queue.web';
import { createFakeRemote, type FakeRemote } from '../../repositories/__tests__/fake-remote';
import { createLocalListRepository } from '../../repositories/list-repository';
import { createLocalUserBookRepository } from '../../repositories/user-book-repository';
import { createSyncEngine, type SyncEngineOptions } from '../engine';
import { pullUserBooks } from '../pull';
import { pullAll } from '../pull-all';
import type { PushEntry } from '../entry';
import type { PushResponse } from '../push';

jest.mock('../../supabase/client', () => ({ getSupabase: () => null }));

const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

const VARIANTS = [
  ['native (withExclusiveTransactionAsync)', nativeEnqueueWrite],
  ['web (in-memory queue + withTransactionAsync)', webEnqueueWrite],
] as const;

function book(n: number) {
  const id = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  return {
    id,
    isbn13: null,
    title: `Libro ${n}`,
    subtitle: null,
    authors: ['Autora'],
    publisher: null,
    publishedYear: null,
    pageCount: null,
    coverUrl: null,
    language: 'es',
  };
}

async function database(): Promise<NodeTestDatabase> {
  const db = openNodeDatabase();
  await migrate(db);
  return db;
}

async function outboxSeqs(db: NodeTestDatabase): Promise<number[]> {
  const rows = await db.getAllAsync<{ seq: number }>('SELECT seq FROM outbox ORDER BY seq', []);
  return rows.map((row) => row.seq);
}

/** A scheduler the test drives: timers run only when the test says so. */
function manualTimers() {
  const pending = new Map<number, { task: () => void; ms: number }>();
  let next = 1;
  return {
    pending,
    setTimer: ((task: () => void, ms: number) => {
      const id = next++;
      pending.set(id, { task, ms });
      return id as unknown as ReturnType<typeof setTimeout>;
    }) as NonNullable<SyncEngineOptions['setTimer']>,
    clearTimer: ((timer: ReturnType<typeof setTimeout>) => {
      pending.delete(timer as unknown as number);
    }) as NonNullable<SyncEngineOptions['clearTimer']>,
    delays: () => [...pending.values()].map((timer) => timer.ms),
    /** Runs every pending timer once. */
    runAll() {
      const tasks = [...pending.values()];
      pending.clear();
      for (const timer of tasks) timer.task();
    },
  };
}

describe.each(VARIANTS)('sync engine, %s', (_name, enqueueWrite) => {
  let db: NodeTestDatabase;
  let remote: FakeRemote;
  let tracked: [string, Record<string, unknown>][];
  let timers: ReturnType<typeof manualTimers>;

  beforeEach(async () => {
    db = await database();
    remote = createFakeRemote(USER);
    tracked = [];
    timers = manualTimers();
  });

  function engine(options: Partial<SyncEngineOptions> = {}) {
    return createSyncEngine({
      getTarget: () => ({ db, userId: USER }),
      enqueueWrite,
      push: remote.push,
      onAppOutdated: () => {},
      onAccountDeleted: async () => {},
      track: ((event: string, properties: Record<string, unknown>) => tracked.push([event, properties])) as never,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
      random: () => 1,
      ...options,
    });
  }

  async function saveBooks(count: number) {
    const repo = createLocalUserBookRepository(db, USER, enqueueWrite);
    for (let n = 1; n <= count; n += 1) await repo.saveBook(book(n), 'want');
  }

  it('uploads the outbox in seq order, in batches, and empties it', async () => {
    await saveBooks(5);
    const repo = createLocalUserBookRepository(db, USER, enqueueWrite);
    await repo.setStatus(book(1).id, 'read');
    expect(await outboxSeqs(db)).toEqual([1, 2, 3, 4, 5, 6]);

    expect(await engine({ batchSize: 2 }).flush()).toBe('done');
    expect(remote.pushes.map((batch) => batch.map((entry) => entry.seq))).toEqual([[1, 2], [3, 4], [5, 6]]);
    expect(remote.pushes[0][0]).toMatchObject({
      table: 'user_books',
      op: 'upsert',
      columns: { user_id: USER, book_id: book(1).id, status: 'want' },
    });
    expect(Object.keys(remote.pushes[0][0].field_clock).sort()).toEqual(['book_id', 'created_at', 'status', 'user_id']);
    expect(await outboxSeqs(db)).toEqual([]);
    expect(remote.rows.size).toBe(5);
    expect([...remote.rows.values()].find((row) => row.book_id === book(1).id)?.status).toBe('read');
    expect(tracked).toEqual([]);
  });

  it('uploads the Listas (table lists) with the Libros; a name another phone took goes to outbox_dead', async () => {
    await saveBooks(1);
    const lists = createLocalListRepository(db, USER, enqueueWrite);
    const kept = await lists.createList('Para regalar');
    // Created on another phone meanwhile, with the same name.
    remote.lists.set('01900000-0000-7000-8000-000000000009', {
      id: '01900000-0000-7000-8000-000000000009',
      user_id: USER,
      name: 'Club de lectura',
      field_clock: {},
      server_seq: ++remote.seq,
      deleted_at: null,
    });
    const clash = await lists.createList('club de lectura');
    if (!kept.ok || !clash.ok) throw new Error('not created');
    expect(await engine().flush()).toBe('done');
    expect(remote.pushes.flat().map((entry) => entry.table)).toEqual(['user_books', 'lists', 'lists']);
    expect(remote.lists.get(kept.value.id)).toMatchObject({ name: 'Para regalar' });
    expect(await outboxSeqs(db)).toEqual([]);
    expect(tracked).toEqual([['outbox_dead_added', { table: 'lists', error_code: 'duplicate_name' }]]);
    // The Lista stays here, marked; renaming it sends it again and the server takes it.
    expect(await lists.listLists()).toMatchObject({
      ok: true,
      value: [
        { list: { name: 'club de lectura' }, nameConflict: true },
        { list: { name: 'Para regalar' }, nameConflict: false },
      ],
    });
    await lists.renameList(clash.value.id, 'Club de los martes');
    expect(await engine().flush()).toBe('done');
    expect(remote.lists.get(clash.value.id)).toMatchObject({ name: 'Club de los martes', deleted_at: null });
    expect(await db.getAllAsync('SELECT seq FROM outbox_dead', [])).toEqual([]);
  });

  it('ends done when the download brought only Listas (Historia 3.2)', async () => {
    remote.lists.set('01900000-0000-7000-8000-000000000001', {
      id: '01900000-0000-7000-8000-000000000001',
      user_id: USER,
      name: 'Para regalar',
      created_at: '2026-12-30T10:00:00.000Z',
      client_updated_at: '2026-12-30T10:00:00.000Z',
      field_clock: { name: '2026-12-30T10:00:00.000Z' },
      server_seq: ++remote.seq,
      deleted_at: null,
    });
    const pull = (target: { db: NodeTestDatabase; userId: string }) =>
      pullAll({ ...target, enqueueWrite, sources: { books: remote.source, lists: remote.listSource } });
    expect(await engine({ pull: pull as SyncEngineOptions['pull'] }).flush()).toBe('done');
    expect(await engine({ pull: pull as SyncEngineOptions['pull'] }).flush()).toBe('idle');
  });

  it('is idle with an empty outbox (no call to the server)', async () => {
    expect(await engine().flush()).toBe('idle');
    expect(remote.pushes).toEqual([]);
  });

  it('moves a refused entry to outbox_dead with its code, records outbox_dead_added, and goes on', async () => {
    await saveBooks(3);
    const push = remote.push;
    const refuseSecond = async (entries: PushEntry[]): Promise<Result<PushResponse>> => {
      const answer = await push(entries);
      if (!answer.ok || answer.value.kind !== 'results') return answer;
      return {
        ok: true,
        value: {
          kind: 'results',
          results: answer.value.results.map((result) =>
            result.seq === 2 ? { seq: 2, status: 'rejected' as const, code: 'book_not_found' } : result,
          ),
        },
      };
    };
    const heard: string[] = [];
    const off = onTableChange('outbox', () => heard.push('outbox'));
    try {
      expect(await engine({ push: refuseSecond }).flush()).toBe('done');
    } finally {
      off();
    }
    expect(await outboxSeqs(db)).toEqual([]);
    const dead = await db.getAllAsync<Record<string, unknown>>('SELECT seq, "table", op, error_code FROM outbox_dead', []);
    expect(dead).toEqual([{ seq: 2, table: 'user_books', op: 'upsert', error_code: 'book_not_found' }]);
    expect(tracked).toEqual([['outbox_dead_added', { table: 'user_books', error_code: 'book_not_found' }]]);
    expect(heard.length).toBeGreaterThan(0);
  });

  it('keeps the outbox on a transient failure, records sync_failed and retries with growing waits', async () => {
    await saveBooks(2);
    remote.offline = true;
    const sync = engine();
    expect(await sync.flush()).toBe('failed');
    expect(await outboxSeqs(db)).toEqual([1, 2]);
    expect(tracked).toEqual([['sync_failed', { error_code: 'sync_network' }]]);
    expect(timers.delays()).toEqual([2000]);

    // The retry fires and fails again: the next wait is longer.
    timers.runAll();
    await sync.flush();
    expect(sync.failures()).toBe(3);
    expect(timers.delays()[0]).toBeGreaterThan(2000);

    // A new write does not cut the wait short…
    sync.request();
    expect(timers.delays()).toHaveLength(1);
    // …the network coming back does, and the outbox goes up.
    remote.offline = false;
    sync.request({ reset: true });
    expect(timers.delays()).toEqual([400]);
    timers.runAll();
    await sync.flush();
    expect(await outboxSeqs(db)).toEqual([]);
    expect(sync.failures()).toBe(0);
  });

  it('records sync_failed once per streak of failures', async () => {
    await saveBooks(1);
    remote.offline = true;
    const sync = engine();
    for (let i = 0; i < 4; i += 1) await sync.flush();
    expect(tracked).toEqual([['sync_failed', { error_code: 'sync_network' }]]);
    remote.offline = false;
    await sync.flush();
    await saveBooks(2);
    remote.offline = true;
    await sync.flush();
    expect(tracked.filter(([event]) => event === 'sync_failed')).toHaveLength(2);
  });

  it('keeps one retry timer and its backoff when a write arrives during a failing upload', async () => {
    await saveBooks(1);
    let release: () => void = () => {};
    const failing = async () => {
      await new Promise<void>((resolve) => (release = resolve));
      return { ok: false as const, error: { code: 'sync_network' as const } };
    };
    const sync = engine({ push: failing });
    const first = sync.flush();
    await new Promise((resolve) => setTimeout(resolve, 5));
    // A write while the push is on its way.
    sync.request();
    release();
    expect(await first).toBe('failed');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(timers.delays()).toEqual([2000]);
    expect(sync.failures()).toBe(1);
  });

  it('ends failed on a partial answer, keeps the unanswered entries and waits once', async () => {
    await saveBooks(3);
    const partial = async (entries: PushEntry[]): Promise<Result<PushResponse>> => {
      const answer = await remote.push(entries.slice(0, 1));
      return answer;
    };
    const sync = engine({ push: partial });
    expect(await sync.flush()).toBe('failed');
    expect(await outboxSeqs(db)).toEqual([2, 3]);
    expect(timers.delays()).toEqual([2000]);
    expect(tracked).toEqual([['sync_failed', { error_code: 'sync_unknown' }]]);
  });

  it('schedules a retry when the outbox cannot be read while the database is open', async () => {
    await saveBooks(1);
    const broken = (async () => ({ ok: false, error: { code: 'db_write_failed' } })) as unknown as typeof enqueueWrite;
    const sync = engine({ enqueueWrite: broken });
    expect(await sync.flush()).toBe('failed');
    expect(timers.delays()).toEqual([2000]);
    expect(tracked).toEqual([['sync_failed', { error_code: 'db_unavailable' }]]);
  });

  it('stops retrying on sync_session until a reset, and says so', async () => {
    await saveBooks(1);
    const expired: boolean[] = [];
    const session = async () => ({ ok: false as const, error: { code: 'sync_session' as const } });
    let push: SyncEngineOptions['push'] = session;
    const sync = engine({ push: (entries) => push(entries), onSessionExpired: (value) => expired.push(value) });
    expect(await sync.flush()).toBe('session_expired');
    expect(timers.delays()).toEqual([]);
    expect(expired).toEqual([true]);
    sync.request();
    expect(timers.delays()).toEqual([]);
    push = remote.push;
    sync.request({ reset: true });
    timers.runAll();
    await sync.flush();
    expect(await outboxSeqs(db)).toEqual([]);
    expect(expired.at(-1)).toBe(false);
  });

  it('caps the wait between retries', async () => {
    await saveBooks(1);
    remote.offline = true;
    const sync = engine();
    for (let i = 0; i < 12; i += 1) await sync.flush();
    expect(timers.delays()).toEqual([60_000]);
  });

  it('runs one upload at a time, even when asked several times at once', async () => {
    await saveBooks(3);
    let inFlight = 0;
    let maxInFlight = 0;
    const slowPush = async (entries: PushEntry[]) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      const answer = await remote.push(entries);
      inFlight -= 1;
      return answer;
    };
    const sync = engine({ push: slowPush, batchSize: 1 });
    await Promise.all([sync.flush(), sync.flush(), sync.flush()]);
    expect(maxInFlight).toBe(1);
    expect(remote.pushes.flat().map((entry) => entry.seq)).toEqual([1, 2, 3]);
    expect(await outboxSeqs(db)).toEqual([]);
  });

  it('debounces requests into one run', async () => {
    await saveBooks(2);
    const sync = engine();
    sync.request();
    sync.request();
    sync.request();
    expect(timers.delays()).toEqual([400]);
    timers.runAll();
    await sync.flush();
    expect(remote.pushes).toHaveLength(1);
  });

  it('stops for good on app_outdated, keeping the outbox', async () => {
    await saveBooks(1);
    remote.code = 'app_outdated';
    const onAppOutdated = jest.fn();
    const sync = engine({ onAppOutdated });
    expect(await sync.flush()).toBe('app_outdated');
    expect(onAppOutdated).toHaveBeenCalledTimes(1);
    expect(await outboxSeqs(db)).toEqual([1]);
    sync.request({ reset: true });
    expect(timers.delays()).toEqual([]);
    expect(await sync.flush()).toBe('idle');
    expect(remote.pushes).toHaveLength(1);
  });

  it('hands account_deleted over with the Reader’s id', async () => {
    await saveBooks(1);
    remote.code = 'account_deleted';
    const onAccountDeleted = jest.fn(async () => {});
    expect(await engine({ onAccountDeleted }).flush()).toBe('account_deleted');
    expect(onAccountDeleted).toHaveBeenCalledWith(USER);
  });

  it('ignores account_deleted when another Reader signed in during the upload', async () => {
    await saveBooks(1);
    remote.code = 'account_deleted';
    let target: { db: NodeTestDatabase; userId: string } = { db, userId: USER };
    const push = async (entries: PushEntry[]) => {
      const answer = await remote.push(entries);
      target = { db: openNodeDatabase(), userId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' };
      return answer;
    };
    const onAccountDeleted = jest.fn(async () => {});
    expect(await engine({ getTarget: () => target, push, onAccountDeleted }).flush()).toBe('idle');
    expect(onAccountDeleted).not.toHaveBeenCalled();
  });

  it('does nothing without a Reader, and drops an answer that arrives after sign-out', async () => {
    await saveBooks(1);
    expect(await engine({ getTarget: () => null }).flush()).toBe('idle');
    expect(remote.pushes).toEqual([]);

    let target: { db: NodeTestDatabase; userId: string } | null = { db, userId: USER };
    const signOutDuringPush = async (entries: PushEntry[]) => {
      const answer = await remote.push(entries);
      target = null;
      return answer;
    };
    expect(await engine({ getTarget: () => target, push: signOutDuringPush }).flush()).toBe('idle');
    expect(await outboxSeqs(db)).toEqual([1]);
  });

  it('merges different columns changed on two phones of the same Reader (LWW per column)', async () => {
    const phoneA = db;
    const phoneB = await database();
    // Both phones have the Libro (phone B as the download of 2.5 will leave it: same row, no outbox).
    await createLocalUserBookRepository(phoneA, USER, enqueueWrite).saveBook(book(1), 'want');
    const a = createSyncEngine({
      getTarget: () => ({ db: phoneA, userId: USER }),
      enqueueWrite,
      push: remote.push,
      onAppOutdated: () => {},
      onAccountDeleted: async () => {},
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    await a.flush();
    const [rowId] = [...remote.rows.keys()];
    const row = await phoneA.getFirstAsync<Record<string, unknown>>('SELECT * FROM user_books', []);
    await phoneB.runAsync(
      `INSERT INTO user_books (id, user_id, book_id, status, created_at, client_updated_at, field_clock)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [rowId, USER, book(1).id, 'want', row!.created_at as string, row!.client_updated_at as string, row!.field_clock as string],
    );

    // Phone A changes the Estado; phone B, offline, removes the Libro (another column).
    await createLocalUserBookRepository(phoneA, USER, enqueueWrite).setStatus(book(1).id, 'read');
    await enqueueWrite(phoneB, (tx) =>
      tx.writeRow({ table: 'user_books', id: rowId, op: 'delete', changes: { deleted_at: tx.now } }),
    );
    const b = createSyncEngine({
      getTarget: () => ({ db: phoneB, userId: USER }),
      enqueueWrite,
      push: remote.push,
      onAppOutdated: () => {},
      onAccountDeleted: async () => {},
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    // B uploads first, then A: each column keeps its own newest value.
    await b.flush();
    await a.flush();
    const merged = remote.rows.get(rowId)!;
    expect(merged.status).toBe('read');
    expect(typeof merged.deleted_at).toBe('string');
    expect(Object.keys(merged.field_clock)).toEqual(expect.arrayContaining(['status', 'deleted_at']));
    expect(await outboxSeqs(phoneA)).toEqual([]);
    expect(await outboxSeqs(phoneB)).toEqual([]);
  });
});

describe.each(VARIANTS)('sync engine with the download (Historia 2.5), %s', (_name, enqueueWrite) => {
  let remote: FakeRemote;
  let timers: ReturnType<typeof manualTimers>;

  beforeEach(() => {
    remote = createFakeRemote(USER);
    timers = manualTimers();
  });

  /** A phone of the Reader: its own database and engine, against the same server. */
  async function phone(options: Partial<SyncEngineOptions> = {}) {
    const db = await database();
    const order: string[] = [];
    const tracked: [string, Record<string, unknown>][] = [];
    const sync = createSyncEngine({
      getTarget: () => ({ db, userId: USER }),
      enqueueWrite,
      push: async (entries) => {
        order.push('push');
        return remote.push(entries);
      },
      pull: (target) => {
        order.push('pull');
        return pullUserBooks({ db: target.db, userId: target.userId, enqueueWrite, source: remote.source });
      },
      onAppOutdated: () => {},
      onAccountDeleted: async () => {},
      track: ((event: string, properties: Record<string, unknown>) => tracked.push([event, properties])) as never,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
      random: () => 1,
      ...options,
    });
    return { db, sync, order, tracked, repo: createLocalUserBookRepository(db, USER, enqueueWrite) };
  }

  async function row(db: NodeTestDatabase) {
    return db.getFirstAsync<{ status: string; deleted_at: string | null }>('SELECT status, deleted_at FROM user_books', []);
  }

  it('uploads first and then downloads, also with an empty outbox', async () => {
    const a = await phone();
    expect(await a.sync.flush()).toBe('idle');
    expect(a.order).toEqual(['pull']);
    await a.repo.saveBook(book(1), 'want');
    expect(await a.sync.flush()).toBe('done');
    expect(a.order).toEqual(['pull', 'push', 'pull']);
  });

  it('brings what another phone uploaded', async () => {
    const a = await phone();
    const b = await phone();
    await a.repo.saveBook(book(1), 'own');
    remote.books.set(book(1).id, {
      id: book(1).id,
      title: 'Libro 1',
      published_year: null,
      cover_url: null,
      language: 'es',
      authors: ['Autora'],
    });
    await a.sync.flush();
    expect(await b.sync.flush()).toBe('done');
    const library = await b.repo.listLibrary();
    expect(library.ok && library.value.map((entry) => [entry.title, entry.userBook.status, entry.authors])).toEqual([
      ['Libro 1', 'own', ['Autora']],
    ]);
    expect(await outboxSeqs(b.db)).toEqual([]);
  });

  it('treats a failed download like a failed upload: sync_failed once, retry with a wait', async () => {
    const a = await phone();
    remote.offline = true;
    expect(await a.sync.flush()).toBe('failed');
    expect(a.tracked).toEqual([['sync_failed', { error_code: 'sync_network' }]]);
    expect(timers.delays()).toEqual([2000]);
    remote.offline = false;
    timers.runAll();
    await a.sync.flush();
    expect(a.sync.failures()).toBe(0);
  });

  it('stops on sync_session from the download until a reset', async () => {
    const expired: boolean[] = [];
    const a = await phone({
      pull: async () => ({ ok: false, error: { code: 'sync_session' } }),
      onSessionExpired: (value) => expired.push(value),
    });
    expect(await a.sync.flush()).toBe('session_expired');
    expect(expired).toEqual([true]);
    expect(timers.delays()).toEqual([]);
  });

  it('tells how each run ended for the first download, only for the current Reader', async () => {
    const ends: [string, unknown][] = [];
    const a = await phone({ onRunEnd: (userId, end) => ends.push([userId, end]) });
    await a.sync.flush();
    expect(ends).toEqual([[USER, { outcome: 'idle', downloaded: true, code: null }]]);

    // The upload fails first: no download in that run.
    await a.repo.saveBook(book(1), 'want');
    remote.offline = true;
    await a.sync.flush();
    expect(ends.at(-1)).toEqual([USER, { outcome: 'failed', downloaded: false, code: 'sync_network' }]);

    remote.offline = false;
    remote.code = 'app_outdated';
    await a.sync.flush();
    expect(ends.at(-1)).toEqual([USER, { outcome: 'app_outdated', downloaded: false, code: 'app_outdated' }]);

    // Signed out during the run: nothing is said.
    const quiet: unknown[] = [];
    const db = await database();
    let target: { db: NodeTestDatabase; userId: string } | null = { db, userId: USER };
    const b = createSyncEngine({
      getTarget: () => target,
      enqueueWrite,
      push: remote.push,
      pull: async () => {
        target = null;
        return { ok: true, value: { pulled: 0, skipped: 0 } };
      },
      onAppOutdated: () => {},
      onAccountDeleted: async () => {},
      onRunEnd: (...args) => quiet.push(args),
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    await b.flush();
    expect(quiet).toEqual([]);
  });

  it('says whether a request will start a run', async () => {
    const a = await phone({ pull: async () => ({ ok: false, error: { code: 'sync_session' } }) });
    expect(a.sync.request()).toBe(true);
    timers.runAll();
    await a.sync.flush();
    // Waiting for a reset after an expired session.
    expect(a.sync.request()).toBe(false);
    expect(a.sync.request({ reset: true })).toBe(true);
    a.sync.stop();
    expect(a.sync.request({ reset: true })).toBe(false);
  });

  it('two phones changing different columns offline both end with both changes', async () => {
    const a = await phone();
    const b = await phone();
    remote.books.set(book(1).id, {
      id: book(1).id,
      title: 'Libro 1',
      published_year: null,
      cover_url: null,
      language: 'es',
      authors: ['Autora'],
    });
    await a.repo.saveBook(book(1), 'want');
    await a.sync.flush();
    await b.sync.flush();
    expect(await row(b.db)).toEqual({ status: 'want', deleted_at: null });

    // Offline: phone A changes the Estado, phone B removes the Libro.
    await a.repo.setStatus(book(1).id, 'read');
    const rowId = [...remote.rows.keys()][0];
    await enqueueWrite(b.db, (tx) =>
      tx.writeRow({ table: 'user_books', id: rowId, op: 'delete', changes: { deleted_at: tx.now } }),
    );

    // Back online, in any order; each syncs once more to bring the other's change.
    await b.sync.flush();
    await a.sync.flush();
    await b.sync.flush();
    for (const db of [a.db, b.db]) {
      const merged = await row(db);
      expect(merged?.status).toBe('read');
      expect(typeof merged?.deleted_at).toBe('string');
      expect(await outboxSeqs(db)).toEqual([]);
    }
    const server = remote.rows.get(rowId)!;
    expect(server.status).toBe('read');
    expect(typeof server.deleted_at).toBe('string');
  });
});
