// Historia 3.1, privacy: the name of whom a Libro was lent to (Prestado) is personal data. It may
// travel only to the Reader's own row (SQLite, the outbox, sync_push): never in analytics events,
// logs or error reports. This runs every Prestado path that can fail or be recorded and looks for
// the name everywhere they could leak it.
import { appError, type Result } from '@/domain/result';

import { setAnalyticsTransport } from '../../analytics/events';

import { openNodeDatabase, type NodeTestDatabase } from '../../db/__tests__/node-database';
import { migrate } from '../../db/migrate';
import { enqueueWrite } from '../../db/write-queue';
import { createFakeRemote, type FakeRemote } from '../../repositories/__tests__/fake-remote';
import { createLocalUserBookRepository } from '../../repositories/user-book-repository';
import { createOnlineUserBookRepository } from '../../repositories/user-book-repository.online';
import { createSyncEngine } from '../engine';
import type { PushEntry } from '../entry';
import type { PushResponse } from '../push';

const mockSupabase: { remote: FakeRemote | null } = { remote: null };
jest.mock('../../supabase/client', () => ({ getSupabase: () => mockSupabase.remote?.client ?? null }));

const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const NAME = 'Ana Secreta Privada';
const BOOK = {
  id: '00000000-0000-4000-8000-000000000001',
  isbn13: null,
  title: 'Libro 1',
  subtitle: null,
  authors: ['Autora'],
  publisher: null,
  publishedYear: null,
  pageCount: null,
  coverUrl: null,
  language: 'es',
};

/** Everything a value could show of itself, errors included (message, stack and cause). */
function dump(value: unknown): string {
  const seen = new Set<unknown>();
  return JSON.stringify(value, (_key, item: unknown) => {
    if (typeof item === 'object' && item !== null) {
      if (seen.has(item)) return '[seen]';
      seen.add(item);
    }
    if (item instanceof Error) return { message: item.message, stack: item.stack, cause: item.cause };
    return item;
  });
}

let logged: unknown[][];
let spies: jest.SpyInstance[];

beforeEach(() => {
  logged = [];
  spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
    jest.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      logged.push(args);
    }),
  );
});

afterEach(() => {
  for (const spy of spies) spy.mockRestore();
  mockSupabase.remote = null;
});

it('never puts the Prestado name in analytics, logs or errors (phone: write queue and sync engine)', async () => {
  const db: NodeTestDatabase = openNodeDatabase();
  await migrate(db);
  const remote = createFakeRemote(USER);
  const tracked: unknown[] = [];
  const errors: unknown[] = [];
  const repository = createLocalUserBookRepository(db, USER, enqueueWrite);
  await repository.saveBook(BOOK, 'read');
  const marked = await repository.setLoan(BOOK.id, { to: NAME, since: '2026-12-30' });
  expect(marked.ok).toBe(true);
  // Invalid and refused Prestados: their errors carry codes only.
  for (const result of [
    await repository.setLoan(BOOK.id, { to: `${NAME}${'x'.repeat(200)}`, since: '2026-12-30' }),
    await repository.setLoan(BOOK.id, { to: NAME, since: '2999-01-01' }),
  ] as Result<unknown>[]) {
    expect(result.ok).toBe(false);
    errors.push(result);
  }
  await repository.setStatus(BOOK.id, 'want');
  errors.push(await repository.setLoan(BOOK.id, { to: NAME, since: '2026-12-30' }));

  // The server refuses one entry for good (outbox_dead_added) and the network fails once
  // (sync_failed): both are recorded, with codes only.
  let calls = 0;
  const push = async (entries: PushEntry[]): Promise<Result<PushResponse>> => {
    calls += 1;
    if (calls === 1) return { ok: false, error: appError('sync_network', new Error('Failed to fetch')) };
    const answer = await remote.push(entries);
    if (!answer.ok || answer.value.kind !== 'results') return answer;
    return {
      ok: true,
      value: {
        ...answer.value,
        results: answer.value.results.map((result) =>
          result.seq === entries.find((entry) => 'loaned_to' in entry.columns)?.seq
            ? { seq: result.seq, status: 'rejected' as const, code: 'invalid_value' }
            : result,
        ),
      },
    };
  };
  const engine = createSyncEngine({
    getTarget: () => ({ db, userId: USER }),
    enqueueWrite,
    push,
    onAppOutdated: () => {},
    onAccountDeleted: async () => {},
    track: ((event: string, properties: Record<string, unknown>) => tracked.push([event, properties])) as never,
    // Retries never fire by themselves: the test runs them with flush().
    setTimer: (() => 0 as unknown as ReturnType<typeof setTimeout>) as never,
    clearTimer: () => {},
    random: () => 1,
  });
  await engine.flush();
  await engine.flush();
  engine.stop();
  expect(tracked).toEqual(
    expect.arrayContaining([
      ['sync_failed', { error_code: 'sync_network' }],
      ['outbox_dead_added', { table: 'user_books', error_code: 'invalid_value' }],
    ]),
  );
  // outbox_dead keeps the refused entry's columns (the name) on the device; the event never does.
  const dead = await db.getAllAsync<{ columns: string }>('SELECT columns FROM outbox_dead', []);
  expect(dead.some((row) => row.columns.includes('Secreta'))).toBe(true);
  for (const [event, properties] of tracked as [string, Record<string, unknown>][]) {
    if (event === 'outbox_dead_added') expect(Object.keys(properties).sort()).toEqual(['error_code', 'table']);
  }

  // A database that cannot be written: db_write_failed with the driver's error as its cause.
  await db.closeAsync();
  errors.push(await repository.setLoan(BOOK.id, { to: NAME, since: '2026-12-30' }));
  errors.push(await repository.clearLoan(BOOK.id));

  for (const output of [tracked, logged, errors]) expect(dump(output)).not.toContain('Secreta');
});

it('never puts the Prestado name in analytics or errors online (sync_push refused, offline, Estado change)', async () => {
  // Analytics on, as in a build with a PostHog key: every event is kept here.
  const events: unknown[] = [];
  const key = process.env.EXPO_PUBLIC_POSTHOG_KEY;
  process.env.EXPO_PUBLIC_POSTHOG_KEY = 'phc_test';
  setAnalyticsTransport((event, properties) => events.push([event, properties]));
  try {
    const remote = createFakeRemote(USER);
    mockSupabase.remote = remote;
    remote.books.set(BOOK.id, { id: BOOK.id, title: BOOK.title, published_year: null, cover_url: null, language: 'es', authors: [] });
    const repository = createOnlineUserBookRepository(USER);
    await repository.saveBook(BOOK, 'own');
    const errors: unknown[] = [];
    remote.reject = 'invalid_value';
    errors.push(await repository.setLoan(BOOK.id, { to: NAME, since: '2026-12-30' }));
    remote.reject = null;
    remote.offline = true;
    errors.push(await repository.setLoan(BOOK.id, { to: NAME, since: '2026-12-30' }));
    remote.offline = false;
    expect(await repository.setLoan(BOOK.id, { to: NAME, since: '2026-12-30' })).toMatchObject({ ok: true });
    // The Estado change that clears it, refused, and its «Deshacer» (the name goes with it), offline.
    remote.reject = 'invalid_value';
    errors.push(await repository.setStatus(BOOK.id, 'want'));
    remote.reject = null;
    expect(await repository.setStatus(BOOK.id, 'want')).toMatchObject({ ok: true, value: { clearedLoan: { to: NAME } } });
    remote.offline = true;
    errors.push(await repository.setStatus(BOOK.id, 'own', { restoreLoan: { to: NAME, since: '2026-12-30' } }));
    remote.offline = false;
    for (const result of errors) expect(result).toMatchObject({ ok: false });
    expect(dump([errors, logged, events])).not.toContain('Secreta');
  } finally {
    setAnalyticsTransport(null);
    if (key === undefined) delete process.env.EXPO_PUBLIC_POSTHOG_KEY;
    else process.env.EXPO_PUBLIC_POSTHOG_KEY = key;
  }
});
