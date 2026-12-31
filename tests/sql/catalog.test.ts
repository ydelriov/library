/**
 * @jest-environment node
 */
/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';

import { authorIdFromName, bookIdFromIsbn13 } from '../../src/domain/ids';
import {
  CATALOG_STORE_RPC,
  catalogStoreArgs,
  type ExternalBookRow,
} from '../../supabase/functions/_shared/catalog-store-rpc';

// Runs the real migrations (profiles_consents first: it creates server_seq and its trigger) on an
// in-memory Postgres (PGlite) with a minimal copy of what Supabase provides. The same checks run
// with pgTAP in supabase/tests/catalog.test.sql (`supabase test db`). See
// tests/sql/apple-tokens.test.ts for why `npm test` runs Jest with --experimental-vm-modules.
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
const ISBN = '9789584271136';
const ISBN_2 = '9780306406157';

jest.setTimeout(60_000);

let db: PGlite;

beforeAll(async () => {
  // React Native's Jest setup defines a global `window`, which makes PGlite's loader take its
  // browser path. It is restored right after PGlite has loaded.
  const g = globalThis as { window?: unknown };
  const savedWindow = g.window;
  delete g.window;
  try {
    db = new PGlite();
    await db.waitReady;
  } finally {
    g.window = savedWindow;
  }
  await db.exec(SUPABASE_BASELINE);
  await db.exec(migration('_profiles_consents.sql'));
  await db.exec(migration('_catalog.sql'));
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.exec(`
    reset role;
    delete from public.book_authors;
    delete from public.authors;
    delete from public.books;
    delete from auth.users;
    insert into auth.users (id, aud, role) values
      ('${READER}', 'authenticated', 'authenticated'),
      ('${OTHER}', 'authenticated', 'authenticated');
  `);
});

afterEach(async () => {
  await db.exec('reset role;');
});

async function asRole<T = unknown>(
  role: 'anon' | 'authenticated' | 'service_role',
  sql: string,
  userId = READER,
): Promise<T[]> {
  await db.exec(`
    set role ${role};
    select set_config('request.jwt.claims', '{"sub":"${userId}","role":"${role}"}', false);
  `);
  try {
    return (await db.query<T>(sql)).rows;
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`);
  }
}

function externalBook(isbn13 = ISBN, overrides: Partial<ExternalBookRow> = {}): ExternalBookRow {
  const authors = ['Piedad Bonnett'];
  return {
    id: bookIdFromIsbn13(isbn13),
    isbn13,
    title: 'Lo que no tiene nombre',
    subtitle: null,
    publisher: 'Alfaguara',
    publishedYear: 2013,
    pageCount: 136,
    coverUrl: 'https://books.google.com/cover.jpg',
    language: 'es',
    authors: authors.map((name) => ({ id: authorIdFromName(name), name })),
    ...overrides,
  };
}

interface BookRow {
  id: string;
  isbn13: string | null;
  title: string;
  source: string;
  moderation_status: string;
  created_by: string | null;
  server_seq: string | number;
}

/** Calls the SQL function as catalog-lookup does: as service_role, with named arguments. */
async function storeAsFunction(book: ExternalBookRow): Promise<BookRow[]> {
  const args = catalogStoreArgs(book);
  await db.exec('set role service_role;');
  try {
    return (
      await db.query<BookRow>(
        `select * from public.${CATALOG_STORE_RPC}(p_book => $1::jsonb, p_authors => $2::jsonb)`,
        [JSON.stringify(args.p_book), JSON.stringify(args.p_authors)],
      )
    ).rows;
  } finally {
    await db.exec('reset role;');
  }
}

/** A community Libro (Historia 2.9 creates them through book-submit), written as postgres. */
async function insertCommunityBook(createdBy: string, isbn13: string | null, status = 'pending') {
  const id = isbn13 ? bookIdFromIsbn13(isbn13) : '0191f0a0-0000-7000-8000-000000000001';
  await db.query(
    `insert into public.books (id, isbn13, title, source, moderation_status, created_by)
     values ($1, $2, 'Libro de la comunidad', 'community', $3, $4)`,
    [id, isbn13, status, createdBy],
  );
  return id;
}

async function count(table: 'books' | 'authors' | 'book_authors'): Promise<number> {
  const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.${table}`);
  return rows[0].n;
}

describe('catalog_store_external_book', () => {
  it('stores an external, approved Libro with its authors in order', async () => {
    const book = externalBook(ISBN, {
      authors: ['Héctor Abad Faciolince', 'Piedad Bonnett'].map((name) => ({
        id: authorIdFromName(name),
        name,
      })),
    });
    const rows = await storeAsFunction(book);
    expect(rows).toEqual([
      expect.objectContaining({
        id: book.id,
        isbn13: ISBN,
        title: 'Lo que no tiene nombre',
        source: 'external',
        moderation_status: 'approved',
        created_by: null,
      }),
    ]);
    expect(Number(rows[0].server_seq)).toBeGreaterThan(0);
    const authors = await db.query<{ name: string; position: number }>(
      `select a.name, ba.position from public.book_authors ba
       join public.authors a on a.id = ba.author_id
       where ba.book_id = $1 order by ba.position`,
      [book.id],
    );
    expect(authors.rows).toEqual([
      { name: 'Héctor Abad Faciolince', position: 0 },
      { name: 'Piedad Bonnett', position: 1 },
    ]);
  });

  it('keeps one Libro per ISBN: a second call returns the existing one untouched', async () => {
    await storeAsFunction(externalBook());
    const again = await storeAsFunction(externalBook(ISBN, { title: 'Otro título' }));
    expect(again).toEqual([expect.objectContaining({ id: bookIdFromIsbn13(ISBN), title: 'Lo que no tiene nombre' })]);
    expect(await count('books')).toBe(1);
    expect(await count('book_authors')).toBe(1);
  });

  it('approves another Reader’s pending Libro with that ISBN, with the external data and authors', async () => {
    const id = await insertCommunityBook(OTHER, ISBN);
    const stale = authorIdFromName('Autor escrito a mano');
    await db.query(`insert into public.authors (id, name) values ($1, 'Autor escrito a mano')`, [stale]);
    await db.query(`insert into public.book_authors (book_id, author_id, position) values ($1, $2, 0)`, [
      id,
      stale,
    ]);
    const before = await db.query<{ server_seq: string }>('select server_seq from public.books');
    const rows = await storeAsFunction(externalBook());
    expect(rows).toEqual([
      expect.objectContaining({
        id,
        title: 'Lo que no tiene nombre',
        source: 'external',
        moderation_status: 'approved',
        created_by: OTHER,
      }),
    ]);
    expect(Number(rows[0].server_seq)).toBeGreaterThan(Number(before.rows[0].server_seq));
    expect(await count('books')).toBe(1);
    const authors = await db.query<{ name: string }>(
      `select a.name from public.book_authors ba join public.authors a on a.id = ba.author_id`,
    );
    expect(authors.rows).toEqual([{ name: 'Piedad Bonnett' }]);
    // Now every Reader sees it.
    const visible = await asRole<{ id: string }>('authenticated', 'select id from public.books');
    expect(visible).toEqual([{ id }]);
  });

  it.each(['rejected', 'deleted'] as const)('leaves a %s Libro with that ISBN untouched', async (kind) => {
    const id = await insertCommunityBook(OTHER, ISBN, kind === 'rejected' ? 'rejected' : 'pending');
    if (kind === 'deleted') await db.query('update public.books set deleted_at = now() where id = $1', [id]);
    const rows = await storeAsFunction(externalBook());
    expect(rows).toEqual([expect.objectContaining({ id, source: 'community', title: 'Libro de la comunidad' })]);
    expect(await count('books')).toBe(1);
    expect(await count('book_authors')).toBe(0);
  });

  it('reuses an author shared by two Libros', async () => {
    await storeAsFunction(externalBook(ISBN));
    await storeAsFunction(externalBook(ISBN_2));
    expect(await count('books')).toBe(2);
    expect(await count('authors')).toBe(1);
    expect(await count('book_authors')).toBe(2);
  });

  it('stores nothing when the data breaks a check', async () => {
    await expect(storeAsFunction(externalBook(ISBN, { coverUrl: 'http://insecure.example/c.jpg' }))).rejects.toMatchObject({
      code: '23514',
    });
    await expect(storeAsFunction(externalBook(ISBN, { isbn13: '978-958-42-7113-6' }))).rejects.toMatchObject({
      code: '23514',
    });
    expect(await count('books')).toBe(0);
    expect(await count('authors')).toBe(0);
  });

  it.each(['anon', 'authenticated'] as const)('cannot be executed by %s', async (role) => {
    const args = catalogStoreArgs(externalBook());
    await expect(
      asRole(
        role,
        `select * from public.${CATALOG_STORE_RPC}('${JSON.stringify(args.p_book)}'::jsonb, '[]'::jsonb)`,
      ),
    ).rejects.toMatchObject({ code: '42501' });
    expect(await count('books')).toBe(0);
  });
});

describe('books', () => {
  it('has a partial unique index on isbn13: one Libro per ISBN, any number without', async () => {
    await insertCommunityBook(READER, ISBN);
    await expect(
      db.query(
        `insert into public.books (id, isbn13, title, source) values (gen_random_uuid(), '${ISBN}', 'x', 'community')`,
      ),
    ).rejects.toMatchObject({ code: '23505' });
    await db.exec(`
      insert into public.books (id, title, source) values (gen_random_uuid(), 'Sin ISBN 1', 'community');
      insert into public.books (id, title, source) values (gen_random_uuid(), 'Sin ISBN 2', 'community');
    `);
    expect(await count('books')).toBe(3);
    const index = await db.query<{ indexdef: string }>(
      "select indexdef from pg_indexes where indexname = 'books_isbn13_key'",
    );
    expect(index.rows[0].indexdef).toMatch(/UNIQUE INDEX .* WHERE \(isbn13 IS NOT NULL\)/);
  });

  it.each([
    ['isbn13', `'978-958-42-7113-6'`],
    ['source', `'google'`],
    ['moderation_status', `'hidden'`],
    ['cover_url', `'http://example.com/c.jpg'`],
    ['title', `''`],
  ])('rejects an invalid %s', async (column, value) => {
    const columns = { isbn13: 'null', title: "'Título'", source: "'external'", moderation_status: "'approved'", cover_url: 'null' } as Record<string, string>;
    columns[column] = value;
    await expect(
      db.query(
        `insert into public.books (id, ${Object.keys(columns).join(', ')})
         values (gen_random_uuid(), ${Object.values(columns).join(', ')})`,
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('assigns a new server_seq on every insert and update', async () => {
    await storeAsFunction(externalBook(ISBN));
    await storeAsFunction(externalBook(ISBN_2));
    const before = await db.query<{ isbn13: string }>('select isbn13 from public.books order by server_seq');
    expect(before.rows.map((row) => row.isbn13)).toEqual([ISBN, ISBN_2]);
    await db.exec(`update public.books set moderation_status = 'rejected' where isbn13 = '${ISBN}'`);
    const after = await db.query<{ isbn13: string }>('select isbn13 from public.books order by server_seq');
    expect(after.rows.map((row) => row.isbn13)).toEqual([ISBN_2, ISBN]);
  });

  it('keeps a community Libro when its creator is deleted (created_by set to null)', async () => {
    const id = await insertCommunityBook(READER, ISBN);
    await db.exec(`delete from auth.users where id = '${READER}'`);
    const { rows } = await db.query<{ id: string; created_by: string | null }>(
      'select id, created_by from public.books',
    );
    expect(rows).toEqual([{ id, created_by: null }]);
  });
});

describe('row level security', () => {
  beforeEach(async () => {
    await storeAsFunction(externalBook(ISBN)); // approved, external
    await insertCommunityBook(READER, ISBN_2); // pending, the Reader's own
    await insertCommunityBook(OTHER, null); // pending, someone else's
  });

  it('is on for the three tables', async () => {
    const { rows } = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `select relname, relrowsecurity from pg_class
       where oid in ('public.books'::regclass, 'public.authors'::regclass, 'public.book_authors'::regclass)
       order by relname`,
    );
    expect(rows).toEqual([
      { relname: 'authors', relrowsecurity: true },
      { relname: 'book_authors', relrowsecurity: true },
      { relname: 'books', relrowsecurity: true },
    ]);
  });

  it('lets a Reader read approved Libros and their own, never someone else’s pending one', async () => {
    const rows = await asRole<{ isbn13: string | null }>(
      'authenticated',
      'select isbn13 from public.books order by isbn13',
    );
    expect(rows).toEqual([{ isbn13: ISBN_2 }, { isbn13: ISBN }]);
    const other = await asRole<{ isbn13: string | null; created_by: string | null }>(
      'authenticated',
      'select isbn13, created_by from public.books order by isbn13 nulls first',
      OTHER,
    );
    expect(other).toEqual([{ isbn13: null, created_by: OTHER }, { isbn13: ISBN, created_by: null }]);
  });

  it('hides soft-deleted Libros, and their authors, from every Reader (even the creator)', async () => {
    await db.exec(`update public.books set deleted_at = now() where isbn13 in ('${ISBN}', '${ISBN_2}')`);
    expect(await asRole('authenticated', 'select id from public.books')).toEqual([]);
    expect(await asRole('authenticated', 'select name from public.authors')).toEqual([]);
    expect(await asRole('authenticated', 'select book_id from public.book_authors')).toEqual([]);
  });

  it('shows authors and book_authors only for readable Libros', async () => {
    // An author only on the other Reader's pending Libro.
    const hidden = authorIdFromName('Autor oculto');
    await db.query(`insert into public.authors (id, name) values ($1, 'Autor oculto')`, [hidden]);
    await db.query(
      `insert into public.book_authors (book_id, author_id, position)
       select id, $1, 0 from public.books where created_by = $2`,
      [hidden, OTHER],
    );
    const authors = await asRole<{ name: string }>('authenticated', 'select name from public.authors');
    expect(authors).toEqual([{ name: 'Piedad Bonnett' }]);
    const links = await asRole<{ book_id: string }>('authenticated', 'select book_id from public.book_authors');
    expect(links).toEqual([{ book_id: bookIdFromIsbn13(ISBN) }]);
    const asOther = await asRole<{ name: string }>(
      'authenticated',
      'select name from public.authors order by name',
      OTHER,
    );
    expect(asOther).toEqual([{ name: 'Autor oculto' }, { name: 'Piedad Bonnett' }]);
  });

  it.each(['books', 'authors', 'book_authors'])('gives anon nothing on %s', async (table) => {
    await expect(asRole('anon', `select * from public.${table}`)).rejects.toMatchObject({ code: '42501' });
  });

  it.each([
    ['books', 'select, insert, update, delete, truncate, references, trigger'],
    ['authors', 'select, insert, update, delete, truncate, references, trigger'],
    ['book_authors', 'select, insert, update, delete, truncate, references, trigger'],
  ])('gives clients only select on %s', async (table, privileges) => {
    const { rows } = await db.query<{ anon: boolean; reader_write: boolean; reader_select: boolean }>(
      `select
         has_table_privilege('anon', 'public.${table}', '${privileges}') as anon,
         has_table_privilege('authenticated', 'public.${table}', 'insert, update, delete, truncate, references, trigger') as reader_write,
         has_table_privilege('authenticated', 'public.${table}', 'select') as reader_select`,
    );
    expect(rows[0]).toEqual({ anon: false, reader_write: false, reader_select: true });
  });

  it.each([
    `insert into public.books (id, title, source, moderation_status) values (gen_random_uuid(), 'x', 'community', 'approved')`,
    `update public.books set moderation_status = 'approved'`,
    `update public.books set title = 'Cambiado'`,
    'delete from public.books',
    `insert into public.authors (id, name) values (gen_random_uuid(), 'x')`,
    `update public.authors set name = 'x'`,
    'delete from public.book_authors',
  ])('denies authenticated: %s', async (sql) => {
    await expect(asRole('authenticated', sql)).rejects.toMatchObject({ code: '42501' });
    const { rows } = await db.query<{ status: string }>(
      `select moderation_status as status from public.books order by moderation_status`,
    );
    expect(rows).toEqual([{ status: 'approved' }, { status: 'pending' }, { status: 'pending' }]);
    expect(await count('book_authors')).toBe(1);
  });
});
