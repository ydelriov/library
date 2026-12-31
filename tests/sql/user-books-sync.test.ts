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
import { bookIdFromIsbn13, USER_BOOK_NAMESPACE, userBookId } from '../../src/domain/ids';
import idsCases from '../fixtures/ids-cases.json';

// Runs the real migrations (profiles_consents → catalog → user_books_sync → loans) on an in-memory Postgres
// (PGlite) with a minimal copy of what Supabase provides. The same checks run with pgTAP in
// supabase/tests/user_books_sync.test.sql. See tests/sql/apple-tokens.test.ts for why `npm test`
// runs Jest with --experimental-vm-modules.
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
const GONE = '33333333-3333-3333-3333-333333333333';
const BOOK = bookIdFromIsbn13('9789584271136');
const BOOK_2 = bookIdFromIsbn13('9780306406157');
const PENDING_OTHER = bookIdFromIsbn13('9788437604947');
const ROW = userBookId(READER, BOOK);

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
  // Historia 3.1: Prestado columns and the functions that take them (sync_push version 2).
  await db.exec(migration('_loans.sql'));
  // Historia 3.2: Listas, and sync_push dispatching by table (version 3).
  await db.exec(migration('_lists.sql'));
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.exec(`
    reset role;
    delete from public.user_books;
    delete from public.book_authors;
    delete from public.authors;
    delete from public.books;
    delete from auth.users;
    update public.app_config set min_supported_version = 1;
    insert into auth.users (id, aud, role) values
      ('${READER}', 'authenticated', 'authenticated'),
      ('${OTHER}', 'authenticated', 'authenticated');
    insert into public.books (id, isbn13, title, source, moderation_status) values
      ('${BOOK}', '9789584271136', 'Lo que no tiene nombre', 'external', 'approved'),
      ('${BOOK_2}', '9780306406157', 'Otro libro', 'external', 'approved');
    insert into public.books (id, isbn13, title, source, moderation_status, created_by) values
      ('${PENDING_OTHER}', '9788437604947', 'Pendiente ajeno', 'community', 'pending', '${OTHER}');
  `);
});

afterEach(async () => {
  await db.exec('reset role;');
});

async function asRole<T = unknown>(
  role: 'anon' | 'authenticated' | 'service_role',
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

type Response =
  | { results: ({ seq: number; status: string; code?: string })[] }
  | { code: string };

/** Calls sync_push as the app does: authenticated, with the Reader's JWT. */
async function push(entries: PushEntry[], userId = READER, version = SYNC_SCHEMA_VERSION): Promise<Response> {
  const rows = await asRole<{ sync_push: Response }>(
    'authenticated',
    'select public.sync_push(p_schema_version => $1, p_entries => $2::jsonb) as sync_push',
    userId,
    [version, JSON.stringify(entries)],
  );
  return rows[0].sync_push;
}

/** The outbox entry of saving a new Libro (as write-queue-core writes it). */
function created(seq: number, at = T1, overrides: Record<string, string | null> = {}, rowId = ROW): PushEntry {
  return pushEntry({
    seq,
    table: 'user_books',
    rowId,
    op: 'upsert',
    columns: { user_id: READER, book_id: BOOK, created_at: at, status: 'want', ...overrides },
    createdAt: at,
  });
}

function statusChange(seq: number, status: string, at: string): PushEntry {
  return pushEntry({ seq, table: 'user_books', rowId: ROW, op: 'upsert', columns: { status }, createdAt: at });
}

interface StoredRow {
  id: string;
  user_id: string;
  book_id: string;
  status: string;
  created_at: Date;
  client_updated_at: Date;
  field_clock: Record<string, string>;
  server_seq: string;
  deleted_at: Date | null;
  loaned_to: string | null;
  loaned_since: string | null;
}

async function stored(id = ROW): Promise<StoredRow | undefined> {
  const { rows } = await db.query<StoredRow>(
    `select *, loaned_since::text as loaned_since from public.user_books where id = $1`,
    [id],
  );
  return rows[0];
}

describe('sync_push', () => {
  it('creates the row with the Reader’s user_id, the client’s created_at and the clock of each column', async () => {
    expect(await push([created(1)])).toEqual({ results: [{ seq: 1, status: 'applied' }] });
    const row = await stored();
    expect(row).toMatchObject({ user_id: READER, book_id: BOOK, status: 'want', deleted_at: null });
    expect(row!.created_at.toISOString()).toBe(T1);
    expect(row!.client_updated_at.toISOString()).toBe(T1);
    expect(row!.field_clock).toEqual({ book_id: T1, created_at: T1, status: T1 });
    expect(Number(row!.server_seq)).toBeGreaterThan(0);
  });

  it('ignores a user_id sent by the client: the row is always the caller’s', async () => {
    const entry = created(1, T1, { user_id: OTHER });
    expect(await push([entry])).toEqual({ results: [{ seq: 1, status: 'applied' }] });
    expect((await stored())!.user_id).toBe(READER);
    expect(await asRole('authenticated', 'select id from public.user_books', OTHER)).toEqual([]);
  });

  it('is idempotent: the same batch twice gives the same results and the same row', async () => {
    const batch = [created(1), statusChange(2, 'own', T2), statusChange(3, 'read', T3)];
    const first = await push(batch);
    const after = await stored();
    const second = await push(batch);
    expect(second).toEqual(first);
    // Measured against the row as the batch left it: 1 and 2 were overwritten by 3 (same answer the
    // second time). The engine removes applied and stale entries alike.
    expect(first).toEqual({
      results: [
        { seq: 1, status: 'stale' },
        { seq: 2, status: 'stale' },
        { seq: 3, status: 'applied' },
      ],
    });
    expect(await stored()).toEqual(after);
    expect(after).toMatchObject({ status: 'read' });
  });

  it('applies the entries in seq order whatever order they arrive in', async () => {
    const result = await push([statusChange(3, 'read', T3), created(1), statusChange(2, 'own', T2)]);
    expect(result).toEqual({
      results: [
        { seq: 1, status: 'stale' },
        { seq: 2, status: 'stale' },
        { seq: 3, status: 'applied' },
      ],
    });
    expect((await stored())!.status).toBe('read');
  });

  it('does not apply a column whose clock is older than the stored one (stale), and applies the rest', async () => {
    await push([created(1), statusChange(2, 'read', T3)]);
    // Another phone, earlier: its Estado loses; its delete (newer) wins.
    const late = pushEntry({
      seq: 7,
      table: 'user_books',
      rowId: ROW,
      op: 'upsert',
      columns: { status: 'abandoned' },
      createdAt: T2,
    });
    expect(await push([late])).toEqual({ results: [{ seq: 7, status: 'stale' }] });
    expect((await stored())!.status).toBe('read');
  });

  it('merges different columns written on two phones (LWW per column)', async () => {
    await push([created(1)]);
    // Phone A changes the Estado at T3; phone B removes the Libro at T2 (each its own column).
    const removed = pushEntry({
      seq: 1,
      table: 'user_books',
      rowId: ROW,
      op: 'delete',
      columns: { deleted_at: T2 },
      createdAt: T2,
    });
    expect(await push([statusChange(4, 'reading', T3)])).toEqual({ results: [{ seq: 4, status: 'applied' }] });
    expect(await push([removed])).toEqual({ results: [{ seq: 1, status: 'applied' }] });
    const row = await stored();
    expect(row).toMatchObject({ status: 'reading' });
    expect(row!.deleted_at?.toISOString()).toBe(T2);
    expect(row!.field_clock).toMatchObject({ status: T3, deleted_at: T2 });
    expect(row!.client_updated_at.toISOString()).toBe(T3);
  });

  it('keeps the soft delete sticky: an upsert never clears deleted_at, only a restore does', async () => {
    await push([
      created(1),
      pushEntry({ seq: 2, table: 'user_books', rowId: ROW, op: 'delete', columns: { deleted_at: T2 }, createdAt: T2 }),
    ]);
    // An upsert may not carry deleted_at at all.
    const sneaky = pushEntry({
      seq: 3,
      table: 'user_books',
      rowId: ROW,
      op: 'upsert',
      columns: { status: 'own', deleted_at: null },
      createdAt: T3,
    });
    expect(await push([sneaky])).toEqual({ results: [{ seq: 3, status: 'rejected', code: 'invalid_entry' }] });
    // A plain Estado change leaves it removed.
    expect(await push([statusChange(4, 'own', T3)])).toEqual({ results: [{ seq: 4, status: 'applied' }] });
    expect((await stored())!.deleted_at?.toISOString()).toBe(T2);
    const restore = pushEntry({
      seq: 5,
      table: 'user_books',
      rowId: ROW,
      op: 'restore',
      columns: { status: 'want', deleted_at: null },
      createdAt: '2026-06-01T10:20:00.000Z',
    });
    expect(await push([restore])).toEqual({ results: [{ seq: 5, status: 'applied' }] });
    expect(await stored()).toMatchObject({ status: 'want', deleted_at: null });
  });

  it('rejects invalid entries with a stable code and goes on with the rest of the batch', async () => {
    const result = await push([
      created(1, T1, { status: 'lost' }),
      created(2, T1, { book_id: '99999999-9999-4999-8999-999999999999' }, userBookId(READER, '99999999-9999-4999-8999-999999999999')),
      created(3, T1, { book_id: PENDING_OTHER }, userBookId(READER, PENDING_OTHER)),
      { ...created(4), table: 'notes' } as unknown as PushEntry,
      pushEntry({ seq: 5, table: 'user_books', rowId: ROW, op: 'upsert', columns: { pages: 3 }, createdAt: T1 }),
      pushEntry({ seq: 6, table: 'user_books', rowId: userBookId(READER, BOOK_2), op: 'upsert', columns: { status: 'own' }, createdAt: T1 }),
      { ...created(7), field_clock: {} },
      created(8, T1, { created_at: 'ayer' }),
      created(9),
    ]);
    expect(result).toEqual({
      results: [
        { seq: 1, status: 'rejected', code: 'invalid_value' },
        { seq: 2, status: 'rejected', code: 'book_not_found' },
        { seq: 3, status: 'rejected', code: 'book_not_found' },
        { seq: 4, status: 'rejected', code: 'unknown_table' },
        { seq: 5, status: 'rejected', code: 'unknown_column' },
        { seq: 6, status: 'rejected', code: 'row_not_found' },
        { seq: 7, status: 'rejected', code: 'invalid_entry' },
        { seq: 8, status: 'rejected', code: 'invalid_value' },
        { seq: 9, status: 'applied' },
      ],
    });
    const { rows } = await db.query<{ id: string }>('select id from public.user_books');
    expect(rows).toEqual([{ id: ROW }]);
  });

  it('computes the same user_books ids as src/domain/ids.ts (tests/fixtures/ids-cases.json)', async () => {
    for (const { userId, bookId, id } of idsCases.userBooks) {
      const { rows } = await db.query<{ id: string }>(
        `select extensions.uuid_generate_v5($1::uuid, lower($2) || ':' || lower($3))::text as id`,
        [USER_BOOK_NAMESPACE, userId, bookId],
      );
      expect(rows[0].id).toBe(id);
    }
  });

  it('refuses a new row whose id is not the UUID v5 of the Reader and the Libro (forbidden)', async () => {
    const wrongId = '623ea0ab-d171-51f2-87ee-34fb3da4c8a7'; // another Reader's row for this Libro
    expect(await push([created(1, T1, {}, wrongId)])).toEqual({
      results: [{ seq: 1, status: 'rejected', code: 'forbidden' }],
    });
    expect(await push([created(2, T1, {}, '00000000-0000-4000-8000-000000000001')])).toEqual({
      results: [{ seq: 2, status: 'rejected', code: 'forbidden' }],
    });
    expect(await stored(wrongId)).toBeUndefined();
  });

  it('on a clock tie keeps the stored value: stale when the value differs, applied when it is the same', async () => {
    await push([created(1), statusChange(2, 'own', T2)]);
    expect(await push([statusChange(9, 'abandoned', T2)])).toEqual({ results: [{ seq: 9, status: 'stale' }] });
    expect((await stored())!.status).toBe('own');
    expect(await push([statusChange(10, 'own', T2)])).toEqual({ results: [{ seq: 10, status: 'applied' }] });
  });

  it('never keeps a clock more than 5 minutes in the future', async () => {
    await push([created(1)]);
    const { rows: before } = await db.query<{ now: Date }>(`select now() + interval '5 minutes' as now`);
    expect(await push([statusChange(2, 'read', '2099-01-01T00:00:00.000Z')])).toEqual({
      results: [{ seq: 2, status: 'applied' }],
    });
    const row = await stored();
    expect(row!.status).toBe('read');
    const clock = Date.parse(row!.field_clock.status);
    expect(clock).toBeLessThan(Date.parse('2099-01-01T00:00:00.000Z'));
    expect(clock).toBeLessThanOrEqual(before[0].now.getTime() + 60_000);
    expect(row!.client_updated_at.getTime()).toBe(clock);
  });

  it('never touches another Reader’s row with the same id', async () => {
    await push([created(1)]);
    const result = await push([statusChange(1, 'abandoned', T3)], OTHER);
    expect(result).toEqual({ results: [{ seq: 1, status: 'rejected', code: 'forbidden' }] });
    expect((await stored())!.status).toBe('want');
  });

  it('answers app_outdated when the app is older than min_supported_version, and writes nothing', async () => {
    await db.exec('update public.app_config set min_supported_version = 2');
    expect(await push([created(1)], READER, 1)).toEqual({ code: 'app_outdated' });
    expect(await stored()).toBeUndefined();
  });

  it('answers schema_unsupported to an app newer than the server', async () => {
    expect(await push([created(1)], READER, SYNC_SCHEMA_VERSION + 1)).toEqual({ code: 'schema_unsupported' });
  });

  it('answers account_deleted when the Reader’s account no longer exists', async () => {
    expect(await push([created(1)], GONE)).toEqual({ code: 'account_deleted' });
    expect(await stored()).toBeUndefined();
  });

  it('refuses a malformed batch as a whole (no numeric seq, or not an array)', async () => {
    await expect(
      asRole('authenticated', `select public.sync_push(1, '[{"seq":"x"}]'::jsonb)`),
    ).rejects.toMatchObject({ code: '22023' });
    await expect(asRole('authenticated', `select public.sync_push(1, '{}'::jsonb)`)).rejects.toMatchObject({
      code: '22023',
    });
  });

  it('assigns a new server_seq on every applied change and none on a stale one', async () => {
    await push([created(1)]);
    const first = Number((await stored())!.server_seq);
    await push([statusChange(2, 'own', T2)]);
    const second = Number((await stored())!.server_seq);
    expect(second).toBeGreaterThan(first);
    await push([statusChange(3, 'read', T1)]);
    expect(Number((await stored())!.server_seq)).toBe(second);
  });

  it.each(['anon'] as const)('cannot be executed by %s', async (role) => {
    await expect(asRole(role, `select public.sync_push(1, '[]'::jsonb)`)).rejects.toMatchObject({ code: '42501' });
  });

  it('keeps its helper functions out of the clients’ reach', async () => {
    const { rows } = await db.query<{ apply: boolean; push_anon: boolean; push_reader: boolean }>(`
      select
        has_function_privilege('authenticated', 'public.sync_apply_user_book(uuid, jsonb)', 'execute') as apply,
        has_function_privilege('anon', 'public.sync_push(integer, jsonb)', 'execute') as push_anon,
        has_function_privilege('authenticated', 'public.sync_push(integer, jsonb)', 'execute') as push_reader
    `);
    expect(rows[0]).toEqual({ apply: false, push_anon: false, push_reader: true });
  });
});

describe('user_books row level security', () => {
  beforeEach(async () => {
    await push([created(1)]);
    await push(
      [
        pushEntry({
          seq: 1,
          table: 'user_books',
          rowId: userBookId(OTHER, BOOK_2),
          op: 'upsert',
          columns: { user_id: OTHER, book_id: BOOK_2, created_at: T1, status: 'own' },
          createdAt: T1,
        }),
      ],
      OTHER,
    );
  });

  it('lets a Reader read only their own rows', async () => {
    expect(await asRole('authenticated', 'select id, status from public.user_books')).toEqual([
      { id: ROW, status: 'want' },
    ]);
    expect(await asRole('authenticated', 'select book_id from public.user_books', OTHER)).toEqual([
      { book_id: BOOK_2 },
    ]);
  });

  it.each([
    `insert into public.user_books (id, user_id, book_id, status) values (gen_random_uuid(), '${READER}', '${BOOK_2}', 'want')`,
    `update public.user_books set status = 'read'`,
    'delete from public.user_books',
  ])('denies direct writes: %s', async (sql) => {
    await expect(asRole('authenticated', sql)).rejects.toMatchObject({ code: '42501' });
    expect((await stored())!.status).toBe('want');
  });

  it('gives anon nothing', async () => {
    await expect(asRole('anon', 'select * from public.user_books')).rejects.toMatchObject({ code: '42501' });
  });

  it('removes the rows when the Reader’s account is deleted', async () => {
    await db.exec(`delete from auth.users where id = '${READER}'`);
    const { rows } = await db.query<{ user_id: string }>('select user_id from public.user_books');
    expect(rows).toEqual([{ user_id: OTHER }]);
  });
});

describe('books read through user_books', () => {
  it('lets a Reader read a Libro of their Biblioteca after it stops being approved, not others', async () => {
    await push([created(1)]);
    await db.exec(`update public.books set moderation_status = 'rejected' where id in ('${BOOK}', '${BOOK_2}')`);
    expect(await asRole('authenticated', 'select id from public.books')).toEqual([{ id: BOOK }]);
    expect(await asRole('authenticated', 'select id from public.books', OTHER)).toEqual([{ id: PENDING_OTHER }]);
    await db.exec(`update public.books set deleted_at = now() where id = '${BOOK}'`);
    expect(await asRole('authenticated', 'select id from public.books')).toEqual([]);
  });
  it('keeps a Libro readable after the Reader removed it from their Biblioteca (the Ficha shows it)', async () => {
    await push([created(1)]);
    await push([
      pushEntry({ seq: 2, table: 'user_books', rowId: ROW, op: 'delete', columns: { deleted_at: T2 }, createdAt: T2 }),
    ]);
    expect((await stored())!.deleted_at).not.toBeNull();
    // Not approved any more: only the soft-deleted row of the Reader's Biblioteca lets them read it.
    await db.exec(`update public.books set moderation_status = 'rejected' where id = '${BOOK}'`);
    expect(await asRole('authenticated', `select id from public.books where id = '${BOOK}'`)).toEqual([{ id: BOOK }]);
    expect(await asRole('authenticated', `select id from public.books where id = '${BOOK}'`, OTHER)).toEqual([]);
  });
});

describe('app_config', () => {
  it('has one row that authenticated reads and nobody writes', async () => {
    expect(await asRole('authenticated', 'select id, min_supported_version from public.app_config')).toEqual([
      { id: 1, min_supported_version: 1 },
    ]);
    await expect(asRole('authenticated', 'update public.app_config set min_supported_version = 9')).rejects.toMatchObject({
      code: '42501',
    });
    await expect(asRole('anon', 'select * from public.app_config')).rejects.toMatchObject({ code: '42501' });
    await expect(db.query('insert into public.app_config (id) values (2)')).rejects.toMatchObject({ code: '23514' });
  });
});

describe('Prestado (Historia 3.1)', () => {
  /** The outbox entry of marking or clearing the Prestado (both columns, one clock). */
  function loan(seq: number, to: string | null, since: string | null, at: string, extra: Record<string, string> = {}): PushEntry {
    return pushEntry({
      seq,
      table: 'user_books',
      rowId: ROW,
      op: 'upsert',
      columns: { ...extra, loaned_to: to, loaned_since: since },
      createdAt: at,
    });
  }

  beforeEach(async () => {
    await push([created(1, T1, { status: 'read' })]);
  });

  it('adds the columns with no Prestado on existing rows', async () => {
    expect(await stored()).toMatchObject({ loaned_to: null, loaned_since: null });
  });

  it('marks, changes and clears the Prestado with the clock of each column', async () => {
    expect(await push([loan(2, 'Ana', '2026-05-30', T2)])).toEqual({ results: [{ seq: 2, status: 'applied' }] });
    let row = await stored();
    expect(row).toMatchObject({ loaned_to: 'Ana', loaned_since: '2026-05-30', status: 'read' });
    expect(row!.field_clock).toMatchObject({ loaned_to: T2, loaned_since: T2, status: T1 });
    expect(row!.client_updated_at.toISOString()).toBe(T2);

    expect(await push([loan(3, 'Ana María', '2026-05-30', T3)])).toEqual({ results: [{ seq: 3, status: 'applied' }] });
    expect((await stored())!.loaned_to).toBe('Ana María');

    expect(await push([loan(4, null, null, '2026-06-01T10:20:00.000Z')])).toEqual({
      results: [{ seq: 4, status: 'applied' }],
    });
    row = await stored();
    expect(row).toMatchObject({ loaned_to: null, loaned_since: null });
  });

  it('is idempotent and LWW: an older Prestado is stale, the same entry twice changes nothing', async () => {
    const batch = [loan(2, 'Ana', '2026-05-30', T3)];
    expect(await push(batch)).toEqual({ results: [{ seq: 2, status: 'applied' }] });
    const after = await stored();
    expect(await push(batch)).toEqual({ results: [{ seq: 2, status: 'applied' }] });
    expect(await stored()).toEqual(after);
    // Another phone cleared it earlier: it loses.
    expect(await push([loan(7, null, null, T2)])).toEqual({ results: [{ seq: 7, status: 'stale' }] });
    expect(await stored()).toMatchObject({ loaned_to: 'Ana', loaned_since: '2026-05-30' });
  });

  it('changes the Estado and clears the Prestado in one entry (Quiero / Abandonado)', async () => {
    await push([loan(2, 'Ana', '2026-05-30', T2)]);
    expect(await push([loan(3, null, null, T3, { status: 'want' })])).toEqual({ results: [{ seq: 3, status: 'applied' }] });
    expect(await stored()).toMatchObject({ status: 'want', loaned_to: null, loaned_since: null });
    // «Deshacer»: both back in one entry.
    const undo = loan(4, 'Ana', '2026-05-30', '2026-06-01T10:20:00.000Z', { status: 'read' });
    expect(await push([undo])).toEqual({ results: [{ seq: 4, status: 'applied' }] });
    expect(await stored()).toMatchObject({ status: 'read', loaned_to: 'Ana', loaned_since: '2026-05-30' });
  });

  it('merges a Prestado from one phone with an Estado from another (LWW per column)', async () => {
    await push([loan(2, 'Ana', '2026-05-30', T3)]);
    await push([statusChange(3, 'own', T2)]);
    expect(await stored()).toMatchObject({ status: 'own', loaned_to: 'Ana', loaned_since: '2026-05-30' });
  });

  it('rejects an invalid Prestado with a stable code and keeps the row as it was', async () => {
    const tomorrow = await db.query<{ day: string }>(
      `select ((now() at time zone 'UTC')::date + 2)::text as day`,
    );
    const result = await push([
      loan(2, '', '2026-05-30', T2),
      loan(3, ' Ana', '2026-05-30', T2),
      loan(4, 'A'.repeat(101), '2026-05-30', T2),
      loan(5, 'Ana', tomorrow.rows[0].day, T2),
      loan(6, 'Ana', '30/05/2026', T2),
      loan(7, 'Ana', '2026-02-30', T2),
      loan(8, 'Ana', null, T2),
      loan(9, null, '2026-05-30', T2),
      pushEntry({ seq: 10, table: 'user_books', rowId: ROW, op: 'upsert', columns: { loaned_to: 'Ana' }, createdAt: T2 }),
      { ...loan(11, 'Ana', '2026-05-30', T2), field_clock: { loaned_to: T2, loaned_since: T3 } },
      { ...loan(12, 'Ana', '2026-05-30', T2), columns: { loaned_to: 5, loaned_since: '2026-05-30' } } as unknown as PushEntry,
      loan(13, 'Ana  María', '2026-05-30', T2),
      loan(14, 'A'.repeat(100), '2026-05-30', T2),
    ]);
    expect(result).toEqual({
      results: [
        { seq: 2, status: 'rejected', code: 'invalid_value' },
        { seq: 3, status: 'rejected', code: 'invalid_value' },
        { seq: 4, status: 'rejected', code: 'invalid_value' },
        { seq: 5, status: 'rejected', code: 'invalid_value' },
        { seq: 6, status: 'rejected', code: 'invalid_value' },
        { seq: 7, status: 'rejected', code: 'invalid_value' },
        { seq: 8, status: 'rejected', code: 'invalid_value' },
        { seq: 9, status: 'rejected', code: 'invalid_value' },
        { seq: 10, status: 'rejected', code: 'invalid_entry' },
        { seq: 11, status: 'rejected', code: 'invalid_entry' },
        { seq: 12, status: 'rejected', code: 'invalid_value' },
        { seq: 13, status: 'rejected', code: 'invalid_value' },
        { seq: 14, status: 'applied' },
      ],
    });
    expect((await stored())!.loaned_to).toBe('A'.repeat(100));
  });

  it('keeps both columns together in the table itself (direct writes as the owner)', async () => {
    await expect(db.query(`update public.user_books set loaned_to = 'Ana' where id = $1`, [ROW])).rejects.toMatchObject({
      code: '23514',
    });
    await expect(
      db.query(`update public.user_books set loaned_to = ' Ana ', loaned_since = '2026-05-30' where id = $1`, [ROW]),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      db.query(`update public.user_books set loaned_to = 'Ana  María', loaned_since = '2026-05-30' where id = $1`, [ROW]),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('accepts today and today + 1 (UTC, a phone east of UTC), refuses today + 2', async () => {
    const { rows } = await db.query<{ today: string; next: string; after: string }>(
      `select (now() at time zone 'UTC')::date::text as today,
              ((now() at time zone 'UTC')::date + 1)::text as next,
              ((now() at time zone 'UTC')::date + 2)::text as after`,
    );
    const [{ today, next, after }] = rows;
    expect(await push([loan(2, 'Ana', today, T2)])).toEqual({ results: [{ seq: 2, status: 'applied' }] });
    expect(await push([loan(3, 'Ana', next, T3)])).toEqual({ results: [{ seq: 3, status: 'applied' }] });
    expect(await push([loan(4, 'Ana', after, '2026-06-01T10:20:00.000Z')])).toEqual({
      results: [{ seq: 4, status: 'rejected', code: 'invalid_value' }],
    });
    expect((await stored())!.loaned_since).toBe(next);
  });

  it('never keeps a Prestado in Quiero or Abandonado: an old app’s Estado change clears it', async () => {
    await push([loan(2, 'Ana', '2026-05-30', T2)]);
    // Protocol 1: only the Estado, no Prestado columns.
    expect(await push([statusChange(3, 'abandoned', T3)], READER, 1)).toEqual({
      results: [{ seq: 3, status: 'applied' }],
    });
    const row = await stored();
    expect(row).toMatchObject({ status: 'abandoned', loaned_to: null, loaned_since: null });
    expect(row!.field_clock).toMatchObject({ loaned_to: T3, loaned_since: T3 });
    // A Prestado that arrives while it is in Quiero/Abandonado does not land (stale).
    expect(await push([loan(4, 'Luis', '2026-05-30', '2026-06-01T10:20:00.000Z')])).toEqual({
      results: [{ seq: 4, status: 'stale' }],
    });
    expect(await stored()).toMatchObject({ loaned_to: null });
    // A new row in Quiero with a Prestado is created without it.
    const other = userBookId(READER, BOOK_2);
    await push([
      pushEntry({
        seq: 5,
        table: 'user_books',
        rowId: other,
        op: 'upsert',
        columns: { user_id: READER, book_id: BOOK_2, created_at: T1, status: 'want', loaned_to: 'Ana', loaned_since: '2026-05-30' },
        createdAt: T1,
      }),
    ]);
    expect(await stored(other)).toMatchObject({ status: 'want', loaned_to: null, loaned_since: null });
  });

  it('accepts an app of the previous protocol version (it uploads without Prestado)', async () => {
    expect(await push([statusChange(2, 'own', T2)], READER, 1)).toEqual({ results: [{ seq: 2, status: 'applied' }] });
  });

  it('lets only the Reader read their Prestado (RLS)', async () => {
    await push([loan(2, 'Ana', '2026-05-30', T2)]);
    expect(await asRole('authenticated', 'select loaned_to from public.user_books')).toEqual([{ loaned_to: 'Ana' }]);
    expect(await asRole('authenticated', 'select loaned_to from public.user_books', OTHER)).toEqual([]);
  });
});
