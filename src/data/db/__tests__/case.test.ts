import type { Profile } from '@/domain/profile';

import {
  camelToSnake,
  keysToCamel,
  keysToSnake,
  profileFromRow,
  profileToRow,
  snakeToCamel,
} from '../case';

const PROFILE: Profile = {
  id: '11111111-1111-1111-1111-111111111111',
  country: 'MX',
  createdAt: '2026-12-29T10:00:00.000Z',
  clientUpdatedAt: '2026-12-29T10:00:01.000Z',
  fieldClock: { country: '2026-12-29T10:00:01.000Z' },
  serverSeq: 42,
  deletedAt: null,
};

describe('snake_case ↔ camelCase', () => {
  it('converts names both ways', () => {
    expect(snakeToCamel('client_updated_at')).toBe('clientUpdatedAt');
    expect(camelToSnake('clientUpdatedAt')).toBe('client_updated_at');
    expect(snakeToCamel('id')).toBe('id');
    expect(camelToSnake('id')).toBe('id');
    for (const name of ['created_at', 'field_clock', 'server_seq', 'deleted_at']) {
      expect(camelToSnake(snakeToCamel(name))).toBe(name);
    }
  });

  it('renames keys without touching values', () => {
    expect(keysToCamel({ server_seq: 1, field_clock: '{}' })).toEqual({ serverSeq: 1, fieldClock: '{}' });
    expect(keysToSnake({ serverSeq: 1, deletedAt: null })).toEqual({ server_seq: 1, deleted_at: null });
  });
});

describe('profile rows', () => {
  it('round-trips a profile through its SQLite row without loss', () => {
    const row = profileToRow(PROFILE);
    expect(row).toEqual({
      id: PROFILE.id,
      country: 'MX',
      created_at: PROFILE.createdAt,
      client_updated_at: PROFILE.clientUpdatedAt,
      field_clock: JSON.stringify(PROFILE.fieldClock),
      server_seq: 42,
      deleted_at: null,
    });
    expect(profileFromRow(row as unknown as Record<string, unknown>)).toEqual(PROFILE);
  });

  it('reads the Supabase row (field_clock as an object)', () => {
    expect(
      profileFromRow({
        id: PROFILE.id,
        country: 'MX',
        created_at: PROFILE.createdAt,
        client_updated_at: PROFILE.clientUpdatedAt,
        field_clock: PROFILE.fieldClock,
        server_seq: 42,
        deleted_at: null,
      }),
    ).toEqual(PROFILE);
  });

  it('rejects rows that are not a valid profile', () => {
    const row = profileToRow(PROFILE) as unknown as Record<string, unknown>;
    expect(profileFromRow(null)).toBeNull();
    expect(profileFromRow({ ...row, country: 'XX' })).toBeNull();
    expect(profileFromRow({ ...row, id: 7 })).toBeNull();
    expect(profileFromRow({ ...row, field_clock: 'not json' })).toBeNull();
    expect(profileFromRow({ ...row, field_clock: '[]' })).toBeNull();
    expect(profileFromRow({ ...row, created_at: null })).toBeNull();
  });
});
