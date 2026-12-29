import type { Profile } from '@/domain/profile';

import { onTableChange } from '../../db/change-bus';
import { migrate } from '../../db/migrate';
import { openNodeDatabase } from '../../db/__tests__/node-database';
import {
  createLocalProfileRepository,
  createOnlineProfileRepository,
  fetchRemoteProfile,
  fetchRemoteProfileRow,
} from '../profile-repository';

const USER = '11111111-1111-1111-1111-111111111111';

const mockQuery = {
  result: { data: null, error: null, status: 200 } as { data: unknown; error: unknown; status: number },
  throws: null as unknown,
  calls: [] as { table: string; columns: string; id: string; deletedAt: [string, unknown] }[],
};
let mockConfigured = true;

jest.mock('../../supabase/client', () => ({
  getSupabase: () =>
    mockConfigured
      ? {
          from: (table: string) => ({
            select: (columns: string) => ({
              eq: (_column: string, id: string) => ({
                is: (column: string, value: unknown) => ({
                  abortSignal: () => ({
                    maybeSingle: () => {
                      mockQuery.calls.push({ table, columns, id, deletedAt: [column, value] });
                      return mockQuery.throws
                        ? Promise.reject(mockQuery.throws)
                        : Promise.resolve(mockQuery.result);
                    },
                  }),
                }),
              }),
            }),
          }),
        }
      : null,
}));

function profile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: USER,
    country: 'CO',
    createdAt: '2026-12-29T10:00:00.000Z',
    clientUpdatedAt: '2026-12-29T10:00:00.000Z',
    fieldClock: {},
    serverSeq: 3,
    deletedAt: null,
    ...overrides,
  };
}

function remoteRow(value: Profile) {
  return {
    id: value.id,
    country: value.country,
    created_at: value.createdAt,
    client_updated_at: value.clientUpdatedAt,
    field_clock: value.fieldClock,
    server_seq: value.serverSeq,
    deleted_at: value.deletedAt,
  };
}

beforeEach(() => {
  mockQuery.result = { data: null, error: null, status: 200 };
  mockQuery.throws = null;
  mockQuery.calls = [];
  mockConfigured = true;
});

describe('local profile repository (SQLite)', () => {
  async function setup() {
    const db = openNodeDatabase();
    await migrate(db);
    return { db, repository: createLocalProfileRepository(db) };
  }

  it('returns null without a row', async () => {
    const { repository } = await setup();
    expect(await repository.get(USER)).toEqual({ ok: true, value: null });
  });

  it('saves, reads back and tells the profiles listeners', async () => {
    const { db, repository } = await setup();
    const listener = jest.fn();
    const off = onTableChange('profiles', listener);
    const saved = profile({ country: 'MX', fieldClock: { country: '2026-12-29T10:00:00.000Z' } });
    expect(await repository.save(saved)).toEqual({ ok: true, value: undefined });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(await repository.get(USER)).toEqual({ ok: true, value: saved });
    // Stored snake_case, JSON as text.
    expect(await db.getFirstAsync('SELECT country, field_clock FROM profiles', [])).toEqual({
      country: 'MX',
      field_clock: '{"country":"2026-12-29T10:00:00.000Z"}',
    });
    off();
  });

  it('updates the existing row', async () => {
    const { db, repository } = await setup();
    await repository.save(profile());
    await repository.save(profile({ country: 'AR', serverSeq: 9 }));
    expect(await repository.get(USER)).toMatchObject({ ok: true, value: { country: 'AR', serverSeq: 9 } });
    expect(await db.getAllAsync('SELECT id FROM profiles', [])).toHaveLength(1);
  });

  it('never replaces a newer row with an older answer', async () => {
    const { repository } = await setup();
    await repository.save(profile({ country: 'AR', serverSeq: 9 }));
    expect(await repository.save(profile({ country: 'CO', serverSeq: 3 }))).toEqual({ ok: true, value: undefined });
    expect(await repository.get(USER)).toMatchObject({ ok: true, value: { country: 'AR', serverSeq: 9 } });
  });

  it('only returns the asked Reader, and not a deleted profile', async () => {
    const { repository } = await setup();
    await repository.save(profile({ id: 'other', country: 'PE' }));
    expect(await repository.get(USER)).toEqual({ ok: true, value: null });
    await repository.save(profile({ deletedAt: '2026-12-29T11:00:00.000Z' }));
    expect(await repository.get(USER)).toEqual({ ok: true, value: null });
  });

  it('returns db_unavailable instead of throwing when the database fails', async () => {
    const { db, repository } = await setup();
    await db.closeAsync();
    expect(await repository.get(USER)).toMatchObject({ ok: false, error: { code: 'db_unavailable' } });
    expect(await repository.save(profile())).toMatchObject({ ok: false, error: { code: 'db_unavailable' } });
  });
});

describe('fetchRemoteProfile and the online repository', () => {
  it('reads the Reader’s own non-deleted row', async () => {
    const value = profile({ country: 'CL' });
    mockQuery.result = { data: remoteRow(value), error: null, status: 200 };
    expect(await fetchRemoteProfile(USER)).toEqual({ ok: true, value });
    expect(mockQuery.calls).toEqual([
      {
        table: 'profiles',
        columns: 'id, country, created_at, client_updated_at, field_clock, server_seq, deleted_at',
        id: USER,
        deletedAt: ['deleted_at', null],
      },
    ]);
  });

  it('returns null without a row', async () => {
    expect(await fetchRemoteProfile(USER)).toEqual({ ok: true, value: null });
  });

  it('reports profile_network offline and profile_unknown for server errors', async () => {
    mockQuery.result = { data: null, error: { message: 'Failed to fetch' }, status: 0 };
    expect(await fetchRemoteProfile(USER)).toMatchObject({ ok: false, error: { code: 'profile_network' } });
    mockQuery.result = { data: null, error: { message: 'Bad Gateway' }, status: 502 };
    expect(await fetchRemoteProfile(USER)).toMatchObject({ ok: false, error: { code: 'profile_unknown' } });
    mockQuery.result = { data: null, error: null, status: 0 };
    mockQuery.throws = new TypeError('Network request failed');
    expect(await fetchRemoteProfile(USER)).toMatchObject({ ok: false, error: { code: 'profile_network' } });
    mockQuery.throws = null;
    mockQuery.result = { data: { id: USER, country: 'XX' }, error: null, status: 200 };
    expect(await fetchRemoteProfile(USER)).toMatchObject({ ok: false, error: { code: 'profile_unknown' } });
    mockConfigured = false;
    expect(await fetchRemoteProfile(USER)).toMatchObject({ ok: false, error: { code: 'profile_unknown' } });
  });

  it('online repository reads from Supabase and never stores nor announces anything', async () => {
    const repository = createOnlineProfileRepository();
    const value = profile({ country: 'UY' });
    mockQuery.result = { data: remoteRow(value), error: null, status: 200 };
    expect(await repository.get(USER)).toEqual({ ok: true, value });
    const listener = jest.fn();
    const off = onTableChange('profiles', listener);
    expect(await repository.save(value)).toEqual({ ok: true, value: undefined });
    expect(listener).not.toHaveBeenCalled();
    off();
  });

  it('fetchRemoteProfileRow returns the raw row even when it is not a valid profile', async () => {
    mockQuery.result = { data: { id: USER, country: 'XX' }, error: null, status: 200 };
    expect(await fetchRemoteProfileRow(USER)).toEqual({ ok: true, value: { id: USER, country: 'XX' } });
  });
});
