// The download of the Listas (Historia 3.2) over a real SQLite database (node:sqlite adapter), with
// both variants of the write queue: its own cursor in sync_cursors, the merge that never overwrites
// a change still in the outbox, and «another phone»: a Lista created on A reaches B.
import { newListId } from '@/domain/ids';

import { onTableChange } from '../../db/change-bus';
import { openNodeDatabase, type NodeTestDatabase } from '../../db/__tests__/node-database';
import { migrate } from '../../db/migrate';
import { enqueueWrite as nativeEnqueueWrite } from '../../db/write-queue';
import { enqueueWrite as webEnqueueWrite } from '../../db/write-queue.web';
import { createFakeRemote, type FakeRemote } from '../../repositories/__tests__/fake-remote';
import { createLocalListRepository } from '../../repositories/list-repository';
import { createOnlineListRepository } from '../../repositories/list-repository.online';
import { LISTS_CURSOR, PULL_LIST_COLUMNS, pullLists, readCursor, supabaseListPullSource } from '../pull';
import { SYNC_SCHEMA_VERSION } from '../schema-version';

const mockSupabase: { client: unknown } = { client: null };
jest.mock('../../supabase/client', () => ({ getSupabase: () => mockSupabase.client }));

const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

const VARIANTS = [
  ['native', nativeEnqueueWrite],
  ['web', webEnqueueWrite],
] as const;

async function database(): Promise<NodeTestDatabase> {
  const db = openNodeDatabase();
  await migrate(db);
  return db;
}

function serverList(remote: FakeRemote, name: string, clock = '2026-12-30T10:00:00.000Z', user = USER): string {
  const id = newListId();
  remote.lists.set(id, {
    id,
    user_id: user,
    name,
    created_at: clock.replace('Z', '+00:00'),
    client_updated_at: clock.replace('Z', '+00:00'),
    field_clock: { created_at: clock, name: clock },
    server_seq: ++remote.seq,
    deleted_at: null,
  });
  return id;
}

describe.each(VARIANTS)('pullLists (%s queue)', (_name, enqueueWrite) => {
  it('brings the Reader’s Listas, moves its own cursor and tells the lists listeners', async () => {
    const db = await database();
    const remote = createFakeRemote(USER);
    const first = serverList(remote, 'Para regalar');
    const second = serverList(remote, 'Club de lectura');
    let told = 0;
    const off = onTableChange('lists', () => {
      told += 1;
    });
    const result = await pullLists({ db, userId: USER, enqueueWrite, source: remote.listSource, pageSize: 1 });
    off();
    expect(result).toEqual({ ok: true, value: { pulled: 2, skipped: 0 } });
    expect(told).toBe(2);
    expect(await readCursor(db, LISTS_CURSOR)).toBe(remote.seq);
    const rows = await db.getAllAsync<{ id: string; name: string; created_at: string; server_seq: number }>(
      'SELECT id, name, created_at, server_seq FROM lists ORDER BY server_seq',
      [],
    );
    expect(rows).toEqual([
      { id: first, name: 'Para regalar', created_at: '2026-12-30T10:00:00.000Z', server_seq: 1 },
      { id: second, name: 'Club de lectura', created_at: '2026-12-30T10:00:00.000Z', server_seq: 2 },
    ]);
    // Nothing new: nothing more.
    expect(await pullLists({ db, userId: USER, enqueueWrite, source: remote.listSource })).toEqual({
      ok: true,
      value: { pulled: 0, skipped: 0 },
    });
  });

  it('marks the cursor on the first download even when there are no Listas', async () => {
    const db = await database();
    const remote = createFakeRemote(USER);
    expect(await readCursor(db, LISTS_CURSOR)).toBeNull();
    await pullLists({ db, userId: USER, enqueueWrite, source: remote.listSource });
    expect(await db.getFirstAsync('SELECT cursor, schema_version FROM sync_cursors WHERE table_name = ?', [LISTS_CURSOR])).toEqual({
      cursor: 0,
      schema_version: SYNC_SCHEMA_VERSION,
    });
  });

  it('takes a rename and a delete from another phone, but never a name still pending here', async () => {
    const db = await database();
    const remote = createFakeRemote(USER);
    const id = serverList(remote, 'Para regalar');
    const other = serverList(remote, 'Club');
    await pullLists({ db, userId: USER, enqueueWrite, source: remote.listSource });
    // Here: renamed, not uploaded yet.
    const local = createLocalListRepository(db, USER, enqueueWrite);
    await local.renameList(id, 'Regalos');
    // There: renamed and the other one deleted.
    Object.assign(remote.lists.get(id)!, {
      name: 'Para regalar (A)',
      field_clock: { ...remote.lists.get(id)!.field_clock, name: '2026-12-30T11:00:00.000Z' },
      server_seq: ++remote.seq,
    });
    Object.assign(remote.lists.get(other)!, {
      deleted_at: '2026-12-30T11:00:00+00:00',
      field_clock: { ...remote.lists.get(other)!.field_clock, deleted_at: '2026-12-30T11:00:00.000Z' },
      server_seq: ++remote.seq,
    });
    await pullLists({ db, userId: USER, enqueueWrite, source: remote.listSource });
    expect(await db.getAllAsync('SELECT id, name, deleted_at FROM lists ORDER BY name', [])).toEqual([
      { id: other, name: 'Club', deleted_at: '2026-12-30T11:00:00.000Z' },
      { id, name: 'Regalos', deleted_at: null },
    ]);
    expect(await local.listLists()).toMatchObject({ ok: true, value: [{ list: { id, name: 'Regalos' } }] });
  });

  it('skips rows it cannot read, moving past them', async () => {
    const db = await database();
    const remote = createFakeRemote(USER);
    remote.lists.set('bad', { id: 'bad', user_id: USER, name: '', field_clock: {}, server_seq: ++remote.seq });
    const good = serverList(remote, 'Buena');
    const result = await pullLists({ db, userId: USER, enqueueWrite, source: remote.listSource });
    expect(result).toEqual({ ok: true, value: { pulled: 1, skipped: 1 } });
    expect(await db.getAllAsync('SELECT id FROM lists', [])).toEqual([{ id: good }]);
  });

  it('skips (logs, no failure) a server without the lists table, marking the cursor at 0', async () => {
    const db = await database();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const missing = { code: 'PGRST205', message: 'Could not find the table public.lists' };
    const source = { fetchLists: async () => ({ ok: false as const, error: { code: 'sync_unknown' as const, cause: missing } }) };
    expect(await pullLists({ db, userId: USER, enqueueWrite, source })).toEqual({ ok: true, value: { pulled: 0, skipped: 0 } });
    expect(await readCursor(db, LISTS_CURSOR)).toBe(0);
    expect(warn).toHaveBeenCalledWith(expect.any(String), { code: 'lists_missing' });
    warn.mockRestore();
  });

  it('a local delete still pending is kept when the server row comes down live', async () => {
    const db = await database();
    const remote = createFakeRemote(USER);
    const id = serverList(remote, 'Para regalar');
    await pullLists({ db, userId: USER, enqueueWrite, source: remote.listSource });
    await createLocalListRepository(db, USER, enqueueWrite).deleteList(id);
    Object.assign(remote.lists.get(id)!, {
      name: 'Regalos',
      field_clock: { ...remote.lists.get(id)!.field_clock, name: '2026-12-30T11:00:00.000Z' },
      server_seq: ++remote.seq,
    });
    await pullLists({ db, userId: USER, enqueueWrite, source: remote.listSource });
    const row = await db.getFirstAsync<{ name: string; deleted_at: string | null; server_seq: number }>(
      'SELECT name, deleted_at, server_seq FROM lists WHERE id = ?',
      [id],
    );
    expect(row).toEqual({ name: 'Regalos', deleted_at: expect.any(String), server_seq: remote.seq });
  });

  it('fails with sync_network without moving the cursor', async () => {
    const db = await database();
    const remote = createFakeRemote(USER);
    serverList(remote, 'Para regalar');
    remote.offline = true;
    expect(await pullLists({ db, userId: USER, enqueueWrite, source: remote.listSource })).toMatchObject({
      ok: false,
      error: { code: 'sync_network' },
    });
    expect(await readCursor(db, LISTS_CURSOR)).toBeNull();
  });
});

it('another phone: a Lista created on A (online) reaches B in the download', async () => {
  const remote = createFakeRemote(USER);
  mockSupabase.client = remote.client;
  const phoneA = createOnlineListRepository(USER, { push: remote.push });
  const created = await phoneA.createList('Para regalar');
  if (!created.ok) throw new Error('not created');
  const phoneB = await database();
  await pullLists({ db: phoneB, userId: USER, enqueueWrite: nativeEnqueueWrite, source: remote.listSource });
  expect(await createLocalListRepository(phoneB, USER).listLists()).toMatchObject({
    ok: true,
    value: [{ list: { id: created.value.id, name: 'Para regalar' } }],
  });
  mockSupabase.client = null;
});

it('reads lists over PostgREST by server_seq, only the Reader’s', async () => {
  const calls: unknown[][] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'gt', 'order', 'limit']) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  builder.abortSignal = () => Promise.resolve({ data: [{ id: 'a' }], error: null, status: 200 });
  mockSupabase.client = {
    from: (table: string) => {
      calls.push(['from', table]);
      return builder;
    },
  };
  expect(await supabaseListPullSource.fetchLists(USER, 7, 50)).toEqual({ ok: true, value: [{ id: 'a' }] });
  expect(calls).toEqual([
    ['from', 'lists'],
    ['select', PULL_LIST_COLUMNS],
    ['eq', 'user_id', USER],
    ['gt', 'server_seq', 7],
    ['order', 'server_seq', { ascending: true }],
    ['limit', 50],
  ]);
  mockSupabase.client = null;
});
