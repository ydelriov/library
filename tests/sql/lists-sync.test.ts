/**
 * @jest-environment node
 */
/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';

import { pushEntry, type PushEntry } from '../../src/data/sync/entry';
import { SYNC_SCHEMA_VERSION } from '../../src/data/sync/schema-version';
import { bookIdFromIsbn13, newListId, userBookId } from '../../src/domain/ids';
import { cleanListName, foldListName, LIST_NAME_MAX } from '../../src/domain/list';

// Historia 3.2: the real migrations (… → user_books_sync → loans → lists) on an in-memory Postgres
// (PGlite) with a minimal copy of what Supabase provides: `lists`, its RLS, `sync_push` dispatching
// by table, LWW, the sticky delete and names used once per Reader (without case nor accents). The
// same checks run with pgTAP in supabase/tests/lists.test.sql.
const root = path.resolve(__dirname, '../..');
const migrationsDir = path.join(root, 'supabase/migrations');
function migration(suffix: string): string {
  const name = fs.readdirSync(migrationsDir).find((file) => file.endsWith(suffix));
  if (!name) throw new Error(`missing migration *${suffix}`);
  return fs.readFileSync(path.join(migrationsDir, name), 'utf8');
}

const SUPABASE_BASELINE = `
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;
  create schema auth;
  create schema extensions;
  create table auth.users (
    id uuid primary key,
    aud varchar(255),
    role varchar(255)
  );
  create function auth.uid() returns uuid language sql stable as $$
    select coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
    )::uuid
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public
    grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public
    grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public
    grant all on functions to anon, authenticated, service_role;
`;

const READER = '11111111-1111-1111-1111-111111111111';
const OTHER = '22222222-2222-2222-2222-222222222222';
const BOOK = bookIdFromIsbn13('9789584271136');
const LIST = newListId();
const LIST_2 = newListId();

const T1 = '2026-06-01T10:00:00.000Z';
const T2 = '2026-06-01T10:05:00.000Z';
const T3 = '2026-06-01T10:10:00.000Z';

jest.setTimeout(60_000);

let db: PGlite;

beforeAll(async () => {
  // React Native's Jest setup defines a global `window`, which makes PGlite's loader take its
  // browser path. It is restored right after PGlite has loaded.
  const g = globalThis as { window?: unknown };
  const savedWindow = g.window;
  delete g.window;
  try {
    db = new PGlite({ extensions: { uuid_ossp } });
    await db.waitReady;
  } finally {
    g.window = savedWindow;
  }
  await db.exec(SUPABASE_BASELINE);
  await db.exec(migration('_profiles_consents.sql'));
  await db.exec(migration('_catalog.sql'));
  await db.exec(migration('_user_books_sync.sql'));
  await db.exec(migration('_loans.sql'));
  await db.exec(migration('_lists.sql'));
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.exec(`
    reset role;
    delete from public.lists;
    delete from public.user_books;
    delete from public.books;
    delete from auth.users;
    insert into auth.users (id, aud, role) values
      ('${READER}', 'authenticated', 'authenticated'),
      ('${OTHER}', 'authenticated', 'authenticated');
    insert into public.books (id, isbn13, title, source, moderation_status) values
      ('${BOOK}', '9789584271136', 'Lo que no tiene nombre', 'external', 'approved');
  `);
});

afterEach(async () => {
  await db.exec('reset role;');
});

async function asRole<T = unknown>(
  role: 'anon' | 'authenticated',
  sql: string,
  userId = READER,
  params: unknown[] = [],
): Promise<T[]> {
  await db.exec(`
    set role ${role};
    select set_config('request.jwt.claims', '{"sub":"${userId}","role":"${role}"}', false);
  `);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`);
  }
}

type Response = { results: { seq: number; status: string; code?: string }[] } | { code: string };

async function push(entries: PushEntry[], userId = READER, version = SYNC_SCHEMA_VERSION): Promise<Response> {
  const rows = await asRole<{ sync_push: Response }>(
    'authenticated',
    'select public.sync_push(p_schema_version => $1, p_entries => $2::jsonb) as sync_push',
    userId,
    [version, JSON.stringify(entries)],
  );
  return rows[0].sync_push;
}

/** The outbox entry of creating a Lista (as the list repository writes it). */
function created(seq: number, name: string, at = T1, rowId = LIST, user = READER): PushEntry {
  return pushEntry({
    seq,
    table: 'lists',
    rowId,
    op: 'upsert',
    columns: { user_id: user, created_at: at, name },
    createdAt: at,
  });
}

function renamed(seq: number, name: string, at: string, rowId = LIST): PushEntry {
  return pushEntry({ seq, table: 'lists', rowId, op: 'upsert', columns: { name }, createdAt: at });
}

function deleted(seq: number, at: string, rowId = LIST): PushEntry {
  return pushEntry({ seq, table: 'lists', rowId, op: 'delete', columns: { deleted_at: at }, createdAt: at });
}

interface StoredList {
  id: string;
  user_id: string;
  name: string;
  created_at: Date;
  client_updated_at: Date;
  field_clock: Record<string, string>;
  server_seq: string;
  deleted_at: Date | null;
}

async function stored(id = LIST): Promise<StoredList | undefined> {
  const { rows } = await db.query<StoredList>('select * from public.lists where id = $1', [id]);
  return rows[0];
}

describe('lists through sync_push', () => {
  it('creates the Lista with the Reader’s user_id, its name and the clock of each column', async () => {
    expect(await push([created(1, 'Para regalar')])).toEqual({ results: [{ seq: 1, status: 'applied' }] });
    const row = await stored();
    expect(row).toMatchObject({ user_id: READER, name: 'Para regalar', deleted_at: null });
    expect(row!.created_at.toISOString()).toBe(T1);
    expect(row!.field_clock).toEqual({ created_at: T1, name: T1 });
    expect(Number(row!.server_seq)).toBeGreaterThan(0);
  });

  it('forces the Reader as owner, whatever user_id the entry carries', async () => {
    await push([created(1, 'Para regalar', T1, LIST, OTHER)]);
    expect(await stored()).toMatchObject({ user_id: READER });
  });

  it('is idempotent: the same batch twice leaves the same row and answers the same', async () => {
    const batch = [created(1, 'Para regalar'), renamed(2, 'Regalos', T2)];
    const first = await push(batch);
    const before = await stored();
    expect(await push(batch)).toEqual(first);
    expect(await stored()).toEqual(before);
    expect(first).toEqual({
      results: [
        { seq: 1, status: 'stale' },
        { seq: 2, status: 'applied' },
      ],
    });
  });

  it('renames with LWW: a newer name wins, an older one is stale', async () => {
    await push([created(1, 'Para regalar')]);
    expect(await push([renamed(2, 'Regalos', T3)])).toEqual({ results: [{ seq: 2, status: 'applied' }] });
    expect(await push([renamed(3, 'Club de lectura', T2)])).toEqual({ results: [{ seq: 3, status: 'stale' }] });
    expect(await stored()).toMatchObject({ name: 'Regalos' });
  });

  it('deletes with deleted_at (sticky): a later rename does not bring it back; only a restore would', async () => {
    await push([created(1, 'Para regalar')]);
    expect(await push([deleted(2, T2)])).toEqual({ results: [{ seq: 2, status: 'applied' }] });
    expect((await stored())!.deleted_at!.toISOString()).toBe(T2);
    await push([renamed(3, 'Regalos', T3)]);
    expect((await stored())!.deleted_at).not.toBeNull();
    // A delete can never come as an upsert.
    const sneaky = pushEntry({
      seq: 4,
      table: 'lists',
      rowId: LIST,
      op: 'upsert',
      columns: { deleted_at: null },
      createdAt: T3,
    });
    expect(await push([sneaky])).toEqual({ results: [{ seq: 4, status: 'rejected', code: 'invalid_entry' }] });
  });

  it('leaves the Reader’s Libros as they are when a Lista is deleted', async () => {
    const row = userBookId(READER, BOOK);
    await push([
      pushEntry({
        seq: 1,
        table: 'user_books',
        rowId: row,
        op: 'upsert',
        columns: { user_id: READER, book_id: BOOK, created_at: T1, status: 'read' },
        createdAt: T1,
      }),
      created(2, 'Para regalar'),
      deleted(3, T2),
    ]);
    const { rows } = await db.query<{ status: string; deleted_at: Date | null }>(
      'select status, deleted_at from public.user_books where id = $1',
      [row],
    );
    expect(rows[0]).toEqual({ status: 'read', deleted_at: null });
  });

  it('refuses a name another live Lista of the Reader has, without regard to case, accents or spaces', async () => {
    await push([created(1, 'Para Regalar')]);
    for (const name of ['para regalar', 'PARÁ REGALAR', 'Pará regalar']) {
      expect(foldListName(name)).toBe(foldListName('Para Regalar'));
      expect(await push([created(2, name, T2, LIST_2)])).toEqual({
        results: [{ seq: 2, status: 'rejected', code: 'duplicate_name' }],
      });
    }
    expect(await stored(LIST_2)).toBeUndefined();
    // Renaming another Lista to it, too.
    await push([created(3, 'Club de lectura', T2, LIST_2)]);
    expect(await push([renamed(4, 'para regalar', T3, LIST_2)])).toEqual({
      results: [{ seq: 4, status: 'rejected', code: 'duplicate_name' }],
    });
    expect(await stored(LIST_2)).toMatchObject({ name: 'Club de lectura' });
  });

  it('two phones without network: the second Lista with the same name is refused; renaming it creates it', async () => {
    await push([created(1, 'Para regalar', T1, LIST)]);
    expect(await push([created(1, 'Para regalar', T2, LIST_2)])).toEqual({
      results: [{ seq: 1, status: 'rejected', code: 'duplicate_name' }],
    });
    // The Reader renames it on the second phone: an upsert with only the name creates it.
    expect(await push([renamed(2, 'Para regalar 2', T3, LIST_2)])).toEqual({ results: [{ seq: 2, status: 'applied' }] });
    expect(await stored(LIST_2)).toMatchObject({ user_id: READER, name: 'Para regalar 2', deleted_at: null });
  });

  it('frees the name of a deleted Lista', async () => {
    await push([created(1, 'Para regalar'), deleted(2, T2)]);
    expect(await push([created(3, 'Para regalar', T3, LIST_2)])).toEqual({ results: [{ seq: 3, status: 'applied' }] });
  });

  it('lets two Readers use the same name', async () => {
    await push([created(1, 'Para regalar')]);
    expect(await push([created(1, 'Para regalar', T1, LIST_2)], OTHER)).toEqual({
      results: [{ seq: 1, status: 'applied' }],
    });
  });

  it('deleting a Lista the server never had (its creation was refused) changes nothing', async () => {
    expect(await push([deleted(1, T2, LIST_2)])).toEqual({ results: [{ seq: 1, status: 'applied' }] });
    expect(await stored(LIST_2)).toBeUndefined();
  });

  it('rejects invalid entries with a stable code', async () => {
    await push([created(1, 'Mía')], OTHER);
    const result = await push([
      created(1, ''),
      created(2, ' Para regalar', T1, LIST_2),
      created(3, 'Para  regalar', T1, LIST_2),
      created(4, 'x'.repeat(LIST_NAME_MAX + 1), T1, LIST_2),
      renamed(5, 'Robada', T2, LIST),
      pushEntry({ seq: 6, table: 'lists', rowId: LIST_2, op: 'upsert', columns: { color: 'red' }, createdAt: T1 }),
      pushEntry({ seq: 7, table: 'lists', rowId: LIST_2, op: 'restore', columns: { deleted_at: null }, createdAt: T1 }),
      // A new Lista's id is a UUID v7.
      created(8, 'Otra', T1, '623ea0ab-d171-51f2-87ee-34fb3da4c8a7'),
      created(9, 'x'.repeat(LIST_NAME_MAX), T1, LIST_2),
    ]);
    expect(result).toEqual({
      results: [
        { seq: 1, status: 'rejected', code: 'invalid_value' },
        { seq: 2, status: 'rejected', code: 'invalid_value' },
        { seq: 3, status: 'rejected', code: 'invalid_value' },
        { seq: 4, status: 'rejected', code: 'invalid_value' },
        { seq: 5, status: 'rejected', code: 'forbidden' },
        { seq: 6, status: 'rejected', code: 'unknown_column' },
        { seq: 7, status: 'rejected', code: 'row_not_found' },
        { seq: 8, status: 'rejected', code: 'invalid_entry' },
        { seq: 9, status: 'applied' },
      ],
    });
    expect(await stored()).toMatchObject({ user_id: OTHER, name: 'Mía' });
  });

  it('goes on with user_books entries in the same batch, each through its own function', async () => {
    const row = userBookId(READER, BOOK);
    const result = await push([
      created(1, 'Para regalar'),
      pushEntry({
        seq: 2,
        table: 'user_books',
        rowId: row,
        op: 'upsert',
        columns: { user_id: READER, book_id: BOOK, created_at: T1, status: 'own' },
        createdAt: T1,
      }),
      { ...created(3, 'Notas', T1, LIST_2), table: 'notes' } as unknown as PushEntry,
    ]);
    expect(result).toEqual({
      results: [
        { seq: 1, status: 'applied' },
        { seq: 2, status: 'applied' },
        { seq: 3, status: 'rejected', code: 'unknown_table' },
      ],
    });
  });

  it('keeps version 2 of the protocol (additive): a newer app is refused, version 1 still uploads', async () => {
    expect(SYNC_SCHEMA_VERSION).toBe(2);
    expect(await push([created(1, 'Para regalar')], READER, 3)).toEqual({ code: 'schema_unsupported' });
    expect(await push([created(1, 'Para regalar')], READER, 1)).toEqual({ results: [{ seq: 1, status: 'applied' }] });
  });
});

describe('list_name_is_clean', () => {
  it('accepts exactly the names the app cleans to (NFC, the same set of spaces)', async () => {
    const raw = [
      'Para regalar',
      '  Para \t regalar\n',
      'Para\u0085regalar',
      'Pare\u0301ntesis',
      '\u00a0Para\u00a0regalar',
      'Para\u2028\u2029regalar',
      '📚'.repeat(LIST_NAME_MAX),
    ];
    for (const name of raw) {
      const cleaned = cleanListName(name);
      const clean = async (value: string) =>
        (await db.query<{ ok: boolean }>('select public.list_name_is_clean($1) as ok', [value])).rows[0].ok;
      expect(await clean(cleaned)).toBe(true);
      // A name the app would still clean is refused as it is.
      expect(await clean(name)).toBe(name === cleaned);
    }
  });
});

describe('list_name_fold', () => {
  it('folds names exactly like the app (src/domain/list.ts foldListName)', async () => {
    const names = ['Para Regalar', 'PARÁ regalar', 'Ñandú', 'Pare\u0301ntesis', 'Ça va', 'Über', 'club de LECTURA', '📚 Míos'];
    for (const name of names) {
      const { rows } = await db.query<{ folded: string }>('select public.list_name_fold($1) as folded', [name]);
      expect(rows[0].folded).toBe(foldListName(name));
    }
  });
});

describe('lists RLS', () => {
  it('lets the Reader read only their own Listas', async () => {
    await push([created(1, 'Para regalar')]);
    await push([created(1, 'Ajena', T1, LIST_2)], OTHER);
    expect(await asRole<{ id: string }>('authenticated', 'select id from public.lists order by id')).toEqual([
      { id: LIST },
    ]);
    expect(await asRole<{ id: string }>('authenticated', 'select id from public.lists', OTHER)).toEqual([{ id: LIST_2 }]);
    expect(
      await asRole('authenticated', 'select id from public.lists where id = $1', READER, [LIST_2]),
    ).toEqual([]);
  });

  it('never lets a client write directly, and anon reads nothing', async () => {
    await expect(
      asRole('authenticated', `insert into public.lists (id, user_id, name) values ('${LIST}', '${READER}', 'X')`),
    ).rejects.toMatchObject({ code: '42501' });
    await push([created(1, 'Para regalar')]);
    await expect(
      asRole('authenticated', `update public.lists set name = 'X' where id = '${LIST}'`),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(asRole('authenticated', `delete from public.lists where id = '${LIST}'`)).rejects.toMatchObject({
      code: '42501',
    });
    await expect(asRole('anon', 'select * from public.lists')).rejects.toMatchObject({ code: '42501' });
    await expect(
      asRole('authenticated', `select public.sync_apply_list('${READER}', '{}'::jsonb)`),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('keeps one live name per Reader in the table itself (the unique index)', async () => {
    await push([created(1, 'Para regalar')]);
    await expect(
      db.query(`insert into public.lists (id, user_id, name) values ('${LIST_2}', '${READER}', 'PARÁ regalar')`),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('deletes the Reader’s Listas with their account', async () => {
    await push([created(1, 'Para regalar')]);
    await db.exec(`delete from auth.users where id = '${READER}'`);
    expect(await stored()).toBeUndefined();
  });
});
