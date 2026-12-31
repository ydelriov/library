// The online Listas (browsers without crossOriginIsolated, Historia 3.2): read `lists` from
// Supabase and write through sync_push with the same entry the outbox would send (`table: 'lists'`).
// Supabase is a fake server (fake-remote.ts) with LWW and the server's name check.
import { isUuidV7 } from '@/domain/ids';

import { onTableChange } from '../../db/change-bus';
import { getSyncFlags, onAccountDeleted, resetSyncFlags } from '../../sync/status';
import { createOnlineListRepository } from '../list-repository.online';
import { createFakeRemote, type FakeRemote } from './fake-remote';

const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

const mockSupabase: { remote: FakeRemote | null } = { remote: null };

jest.mock('../../supabase/client', () => ({
  getSupabase: () => mockSupabase.remote?.client ?? null,
}));

let remote: FakeRemote;
let clock: number;

beforeEach(() => {
  remote = createFakeRemote(USER);
  mockSupabase.remote = remote;
  clock = Date.parse('2026-12-31T10:00:00.000Z');
  resetSyncFlags();
});

function repository() {
  return createOnlineListRepository(USER, { push: remote.push, now: () => clock });
}

describe('createOnlineListRepository', () => {
  it('creates a Lista with one sync_push entry of table lists and lists it from the server', async () => {
    let told = 0;
    const off = onTableChange('lists', () => {
      told += 1;
    });
    const created = await repository().createList(' Para  regalar ');
    off();
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(isUuidV7(created.value.id)).toBe(true);
    expect(told).toBe(1);
    expect(remote.pushes).toEqual([
      [
        {
          seq: 1,
          table: 'lists',
          row_id: created.value.id,
          op: 'upsert',
          columns: { user_id: USER, created_at: '2026-12-31T10:00:00.000Z', name: 'Para regalar' },
          field_clock: {
            user_id: '2026-12-31T10:00:00.000Z',
            created_at: '2026-12-31T10:00:00.000Z',
            name: '2026-12-31T10:00:00.000Z',
          },
        },
      ],
    ]);
    expect(await repository().listLists()).toEqual({
      ok: true,
      value: [{ list: expect.objectContaining({ id: created.value.id, name: 'Para regalar' }), nameConflict: false, refused: null }],
    });
  });

  it('refuses an empty or duplicated name before asking the server', async () => {
    const lists = repository();
    await lists.createList('Para Regalar');
    expect(await lists.createList('  ')).toMatchObject({ ok: false, error: { code: 'list_name_invalid' } });
    expect(await lists.createList('pará regalar')).toMatchObject({ ok: false, error: { code: 'list_name_duplicate' } });
    expect(remote.pushes).toHaveLength(1);
  });

  it('says list_name_duplicate when the server refuses the name (another device created it meanwhile)', async () => {
    remote.reject = 'duplicate_name';
    expect(await repository().createList('Para regalar')).toMatchObject({
      ok: false,
      error: { code: 'list_name_duplicate' },
    });
  });

  it('renames and deletes through sync_push; the Libros are not touched', async () => {
    const lists = repository();
    const created = await lists.createList('Para regalar');
    if (!created.ok) throw new Error('not created');
    clock += 1000;
    expect(await lists.renameList(created.value.id, 'Regalos')).toEqual({
      ok: true,
      value: { listId: created.value.id, change: 'renamed' },
    });
    expect(await lists.renameList(created.value.id, 'Regalos')).toMatchObject({ ok: true, value: { change: 'unchanged' } });
    clock += 1000;
    expect(await lists.deleteList(created.value.id)).toEqual({
      ok: true,
      value: { listId: created.value.id, change: 'deleted' },
    });
    expect(remote.pushes.map((batch) => [batch[0].op, batch[0].columns])).toEqual([
      ['upsert', expect.objectContaining({ name: 'Para regalar' })],
      ['upsert', { name: 'Regalos' }],
      ['delete', { deleted_at: '2026-12-31T10:00:02.000Z' }],
    ]);
    expect(remote.lists.get(created.value.id)).toMatchObject({ deleted_at: '2026-12-31T10:00:02.000Z' });
    expect(remote.pushes.flat().every((entry) => entry.table === 'lists')).toBe(true);
    expect(await lists.listLists()).toEqual({ ok: true, value: [] });
    expect(await lists.deleteList(created.value.id)).toMatchObject({ ok: false, error: { code: 'list_missing' } });
  });

  it('fails with sync_network without connection, writing nothing', async () => {
    remote.offline = true;
    expect(await repository().createList('Para regalar')).toMatchObject({ ok: false, error: { code: 'sync_network' } });
    expect(await repository().listLists()).toMatchObject({ ok: false, error: { code: 'sync_network' } });
  });

  it('reports app_outdated and account_deleted like the online Biblioteca', async () => {
    remote.code = 'app_outdated';
    expect(await repository().createList('Para regalar')).toMatchObject({ ok: false, error: { code: 'app_outdated' } });
    expect(getSyncFlags().appOutdated).toBe(true);
    const deleted: string[] = [];
    const off = onAccountDeleted((userId) => deleted.push(userId));
    remote.code = 'account_deleted';
    expect(await repository().createList('Club')).toMatchObject({ ok: false, error: { code: 'account_deleted' } });
    off();
    expect(deleted).toEqual([USER]);
  });

  it('says list_name_invalid when the server refuses the name as invalid_value', async () => {
    remote.reject = 'invalid_value';
    expect(await repository().createList('Para regalar')).toMatchObject({ ok: false, error: { code: 'list_name_invalid' } });
  });

  it('a rename another device beat (stale) reads again and says list_changed_elsewhere', async () => {
    const lists = repository();
    const created = await lists.createList('Para regalar');
    if (!created.ok) throw new Error('not created');
    // Renamed elsewhere with a later clock.
    Object.assign(remote.lists.get(created.value.id)!, {
      name: 'Regalos',
      field_clock: { name: '2027-01-01T00:00:00.000Z' },
    });
    const pages = remote.listPages;
    expect(await lists.renameList(created.value.id, 'Otra')).toMatchObject({
      ok: false,
      error: { code: 'list_changed_elsewhere' },
    });
    expect(remote.listPages).toBeGreaterThan(pages + 1);
    expect(remote.lists.get(created.value.id)).toMatchObject({ name: 'Regalos' });
  });

  it('reads every Lista past a page, by name, with the same field_clock as the phone', async () => {
    const lists = createOnlineListRepository(USER, { push: remote.push, now: () => clock, pageSize: 2 });
    const made = [];
    for (const name of ['Ce', 'Be', 'Á', 'De', 'Ee']) {
      clock += 1;
      made.push(await lists.createList(name));
    }
    expect(made[0]).toMatchObject({ ok: true, value: { fieldClock: { user_id: expect.any(String), created_at: expect.any(String), name: expect.any(String) } } });
    const pages = remote.listPages;
    const listed = await lists.listLists();
    expect(listed.ok && listed.value.map((item) => item.list.name)).toEqual(['Á', 'Be', 'Ce', 'De', 'Ee']);
    expect(remote.listPages - pages).toBe(3);
  });
});
