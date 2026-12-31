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

  it('create the Biblioteca tables (0002): user_books with the common columns, outbox and the Catálogo copy', async () => {
    const db = openNodeDatabase();
    await migrate(db);
    expect(await columns(db, 'user_books')).toEqual([
      'id',
      'user_id',
      'book_id',
      'status',
      'created_at',
      'client_updated_at',
      'field_clock',
      'server_seq',
      'deleted_at',
      'loaned_to',
      'loaned_since',
    ]);
    expect(await columns(db, 'outbox')).toEqual(['seq', 'table', 'row_id', 'op', 'columns', 'created_at']);
    expect(await columns(db, 'outbox_dead')).toEqual([
      'seq',
      'table',
      'row_id',
      'op',
      'columns',
      'created_at',
      'failed_at',
      'error_code',
    ]);
    expect(await columns(db, 'books')).toContain('cover_url');
    expect(await columns(db, 'authors')).toEqual(['id', 'name']);
    expect(await columns(db, 'book_authors')).toEqual(['book_id', 'author_id', 'position']);
    const indexes = await db.getAllAsync<{ name: string }>('PRAGMA index_list(user_books)', []);
    expect(indexes.map((index) => index.name)).toContain('user_books_user_id_deleted_at_idx');
  });

  it('accept only Estado codes and outbox operations', async () => {
    const db = openNodeDatabase();
    await migrate(db);
    const insert = (status: string) =>
      db.runAsync(
        `INSERT INTO user_books (id, user_id, book_id, status, created_at, client_updated_at)
         VALUES (?, 'u', ?, ?, 'x', 'x')`,
        [status, status, status],
      );
    for (const status of ['want', 'own', 'reading', 'read', 'abandoned']) await insert(status);
    await expect(insert('Quiero')).rejects.toThrow();
    await expect(
      db.runAsync(`INSERT INTO outbox ("table", row_id, op, columns, created_at) VALUES ('user_books', 'a', 'merge', '{}', 'x')`, []),
    ).rejects.toThrow();
  });

  it('create the download cursors (0003): one per table, from a database of version 2 too', async () => {
    const db = openNodeDatabase();
    await migrate(db, MIGRATIONS.slice(0, 2));
    expect(await migrate(db)).toEqual({ ok: true, value: { from: 2, to: LATEST_VERSION } });
    expect(await columns(db, 'sync_cursors')).toEqual(['table_name', 'cursor', 'schema_version']);
    await db.runAsync("INSERT INTO sync_cursors (table_name, cursor, schema_version) VALUES ('user_books', 3, 1)", []);
    await expect(
      db.runAsync("INSERT INTO sync_cursors (table_name, cursor, schema_version) VALUES ('user_books', 4, 1)", []),
    ).rejects.toThrow();
  });

  it('add Prestado to user_books (0005): rows of version 4 keep their data, without a Prestado', async () => {
    const db = openNodeDatabase();
    await migrate(db, MIGRATIONS.slice(0, 4));
    await db.runAsync(
      `INSERT INTO user_books (id, user_id, book_id, status, created_at, client_updated_at)
       VALUES ('r', 'u', 'b', 'read', 'x', 'y')`,
      [],
    );
    expect(await migrate(db)).toEqual({ ok: true, value: { from: 4, to: LATEST_VERSION } });
    expect(await db.getAllAsync('SELECT id, status, loaned_to, loaned_since FROM user_books', [])).toEqual([
      { id: 'r', status: 'read', loaned_to: null, loaned_since: null },
    ]);
    await db.runAsync("UPDATE user_books SET loaned_to = 'Ana', loaned_since = '2026-12-31' WHERE id = 'r'", []);
    expect(await db.getFirstAsync('SELECT loaned_to, loaned_since FROM user_books', [])).toEqual({
      loaned_to: 'Ana',
      loaned_since: '2026-12-31',
    });
    // The same rules as the server's constraints (triggers: SQLite has no ALTER … ADD CHECK).
    for (const [to, since] of [
      ['Ana', null],
      [null, '2026-12-31'],
      ['', '2026-12-31'],
      [' Ana', '2026-12-31'],
      ['Ana  María', '2026-12-31'],
      ['A'.repeat(101), '2026-12-31'],
    ]) {
      await expect(
        db.runAsync('UPDATE user_books SET loaned_to = ?, loaned_since = ? WHERE id = ?', [to, since, 'r']),
      ).rejects.toThrow();
    }
    await expect(
      db.runAsync(
        `INSERT INTO user_books (id, user_id, book_id, status, created_at, client_updated_at, loaned_to)
         VALUES ('s', 'u', 'c', 'read', 'x', 'y', 'Ana')`,
        [],
      ),
    ).rejects.toThrow();
    await db.runAsync('UPDATE user_books SET loaned_to = ?, loaned_since = ? WHERE id = ?', ['😀'.repeat(100), '2026-12-31', 'r']);
    await db.runAsync('UPDATE user_books SET loaned_to = NULL, loaned_since = NULL WHERE id = ?', ['r']);
  });

  it('add lists (0006): a database of version 5 keeps its Biblioteca and gets the Listas table', async () => {
    const db = openNodeDatabase();
    await migrate(db, MIGRATIONS.slice(0, 5));
    await db.runAsync(
      `INSERT INTO user_books (id, user_id, book_id, status, created_at, client_updated_at)
       VALUES ('r', 'u', 'b', 'read', 'x', 'y')`,
      [],
    );
    expect(await migrate(db)).toEqual({ ok: true, value: { from: 5, to: LATEST_VERSION } });
    expect(await columns(db, 'lists')).toEqual([
      'id',
      'user_id',
      'name',
      'created_at',
      'client_updated_at',
      'field_clock',
      'server_seq',
      'deleted_at',
    ]);
    expect(await db.getAllAsync('SELECT id, status FROM user_books', [])).toEqual([{ id: 'r', status: 'read' }]);
    await db.runAsync(
      "INSERT INTO lists (id, user_id, name, created_at, client_updated_at) VALUES ('l', 'u', 'Para regalar', 'x', 'y')",
      [],
    );
    // The same rules as the server's check on name.
    for (const name of ['', ' Para', 'Para  regalar', 'x'.repeat(61)]) {
      await expect(db.runAsync("UPDATE lists SET name = ? WHERE id = 'l'", [name])).rejects.toThrow();
    }
    await db.runAsync("UPDATE lists SET name = ? WHERE id = 'l'", ['📚'.repeat(60)]);
  });

  it('bring a database of version 1 to the latest, keeping its profile', async () => {
    const db = openNodeDatabase();
    await migrate(db, MIGRATIONS.slice(0, 1));
    await db.runAsync(
      "INSERT INTO profiles (id, country, created_at, client_updated_at) VALUES ('a', 'CO', 'x', 'y')",
      [],
    );
    expect(await migrate(db)).toEqual({ ok: true, value: { from: 1, to: LATEST_VERSION } });
    expect(await db.getAllAsync('SELECT id FROM profiles', [])).toEqual([{ id: 'a' }]);
    expect(await columns(db, 'user_books')).toContain('status');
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

describe('migration 0004 (Libros created by hand)', () => {
  it('keeps the pending outbox and its seq counter, and accepts submit and upload', async () => {
    const db = openNodeDatabase();
    await migrate(db, MIGRATIONS.slice(0, 3));
    const add = (op: string) =>
      db.runAsync(`INSERT INTO outbox ("table", row_id, op, columns, created_at) VALUES ('user_books', 'r', ?, '{}', 'x')`, [
        op,
      ]);
    for (let n = 0; n < 4; n += 1) await add('upsert');
    // Two already uploaded (3 and 4, one of them refused): the next seq is 5, never a reused one.
    await db.runAsync('DELETE FROM outbox WHERE seq > 2', []);
    await db.runAsync(
      `INSERT INTO outbox_dead (seq, "table", row_id, op, columns, created_at, failed_at, error_code)
       VALUES (3, 'user_books', 'r', 'upsert', '{}', 'x', 'y', 'book_not_found')`,
      [],
    );
    expect(await migrate(db)).toEqual({ ok: true, value: { from: 3, to: LATEST_VERSION } });
    expect(await db.getAllAsync('SELECT seq FROM outbox ORDER BY seq', [])).toEqual([{ seq: 1 }, { seq: 2 }]);
    expect(await db.getAllAsync('SELECT seq, error_code FROM outbox_dead', [])).toEqual([{ seq: 3, error_code: 'book_not_found' }]);
    await db.runAsync(`INSERT INTO outbox ("table", row_id, op, columns, created_at) VALUES ('books', 'b', 'submit', '{}', 'x')`, []);
    await db.runAsync(`INSERT INTO outbox ("table", row_id, op, columns, created_at) VALUES ('covers', 'b', 'upload', '{}', 'x')`, []);
    expect(await db.getAllAsync('SELECT seq, op FROM outbox WHERE seq > 2 ORDER BY seq', [])).toEqual([
      { seq: 5, op: 'submit' },
      { seq: 6, op: 'upload' },
    ]);
    await expect(add('merge')).rejects.toThrow();
    expect(await columns(db, 'books')).toEqual(expect.arrayContaining(['moderation_status', 'created_by', 'local_cover_uri']));
  });
});
