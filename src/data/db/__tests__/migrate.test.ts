import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { migrate } from '../migrate';
import { LATEST_VERSION, MIGRATIONS, type Migration } from '../migrations';
import { openNodeDatabase } from './node-database';

async function userVersion(db: ReturnType<typeof openNodeDatabase>): Promise<number> {
  return (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []))!.user_version;
}

async function columns(db: ReturnType<typeof openNodeDatabase>, table: string): Promise<string[]> {
  const rows = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`, []);
  return rows.map((row) => row.name);
}

describe('migrations', () => {
  it('are numbered 1, 2, 3… without gaps', () => {
    expect(MIGRATIONS.map((migration) => migration.version)).toEqual(
      MIGRATIONS.map((_, index) => index + 1),
    );
    expect(LATEST_VERSION).toBe(MIGRATIONS.length);
  });

  it('create the profiles table with the common columns', async () => {
    const db = openNodeDatabase();
    expect(await migrate(db)).toEqual({ ok: true, value: { from: 0, to: LATEST_VERSION } });
    expect(await userVersion(db)).toBe(LATEST_VERSION);
    expect(await columns(db, 'profiles')).toEqual([
      'id',
      'country',
      'created_at',
      'client_updated_at',
      'field_clock',
      'server_seq',
      'deleted_at',
    ]);
  });

  it('do nothing on a migrated database (reopening)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'library-migrate-'));
    const file = path.join(dir, 'library-reader.db');
    try {
      const first = openNodeDatabase(file);
      await migrate(first);
      await first.runAsync(
        "INSERT INTO profiles (id, country, created_at, client_updated_at) VALUES ('a', 'CO', 'x', 'y')",
        [],
      );
      await first.closeAsync();

      const again = openNodeDatabase(file);
      expect(await migrate(again)).toEqual({ ok: true, value: { from: LATEST_VERSION, to: LATEST_VERSION } });
      expect(await again.getAllAsync('SELECT id FROM profiles', [])).toEqual([{ id: 'a' }]);
      await again.closeAsync();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('apply only the new migrations', async () => {
    const db = openNodeDatabase();
    await migrate(db);
    const next: Migration = { version: LATEST_VERSION + 1, name: 'extra', sql: 'CREATE TABLE extra (id TEXT);' };
    expect(await migrate(db, [...MIGRATIONS, next])).toEqual({
      ok: true,
      value: { from: LATEST_VERSION, to: LATEST_VERSION + 1 },
    });
    expect(await userVersion(db)).toBe(LATEST_VERSION + 1);
    expect(await columns(db, 'extra')).toEqual(['id']);
  });

  it('apply nothing when a step fails (one transaction)', async () => {
    const db = openNodeDatabase();
    const broken: Migration = { version: LATEST_VERSION + 1, name: 'broken', sql: 'CREATE TABLE nope (;' };
    const result = await migrate(db, [...MIGRATIONS, broken]);
    expect(result).toMatchObject({ ok: false, error: { code: 'db_unavailable' } });
    expect(await userVersion(db)).toBe(0);
    expect(await columns(db, 'profiles')).toEqual([]);
    // The database is usable afterwards: no transaction left open.
    expect(await migrate(db)).toMatchObject({ ok: true });
  });

  it('refuse a database from a newer app version', async () => {
    const db = openNodeDatabase();
    await db.execAsync(`PRAGMA user_version = ${LATEST_VERSION + 5}`);
    expect(await migrate(db)).toMatchObject({ ok: false, error: { code: 'db_unavailable' } });
  });

  it('refuse badly numbered migrations', async () => {
    const db = openNodeDatabase();
    const gap: Migration = { version: LATEST_VERSION + 2, name: 'gap', sql: 'SELECT 1;' };
    expect(await migrate(db, [...MIGRATIONS, gap])).toMatchObject({
      ok: false,
      error: { code: 'db_unavailable' },
    });
    expect(await userVersion(db)).toBe(0);
  });
});

describe('migrate with an unreadable user_version', () => {
  function withVersion(value: unknown) {
    const db = openNodeDatabase();
    const getFirstAsync = db.getFirstAsync.bind(db);
    db.getFirstAsync = async <T,>(source: string, params: (string | number | null)[]) =>
      source === 'PRAGMA user_version' ? ({ user_version: value } as T) : getFirstAsync<T>(source, params);
    return db;
  }

  it.each([['abc'], [1.5], [-1], [Number.NaN]])('refuses %p without applying anything', async (value) => {
    const db = withVersion(value);
    expect(await migrate(db)).toMatchObject({ ok: false, error: { code: 'db_unavailable' } });
    expect(await db.getAllAsync('PRAGMA table_info(profiles)', [])).toEqual([]);
  });

  it('treats a missing row as version 0', async () => {
    const db = openNodeDatabase();
    const getFirstAsync = db.getFirstAsync.bind(db);
    db.getFirstAsync = async <T,>(source: string, params: (string | number | null)[]) =>
      source === 'PRAGMA user_version' ? null : getFirstAsync<T>(source, params);
    expect(await migrate(db)).toMatchObject({ ok: true, value: { from: 0 } });
  });
});
