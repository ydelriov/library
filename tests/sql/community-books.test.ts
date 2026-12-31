/**
 * @jest-environment node
 */
/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';

import { pushEntry } from '../../src/data/sync/entry';
import { SYNC_SCHEMA_VERSION } from '../../src/data/sync/schema-version';
import { authorIdFromName, bookIdFromIsbn13, newBookId, userBookId } from '../../src/domain/ids';
import {
  communitySubmitArgs,
  COMMUNITY_SUBMIT_RPC,
  parseCommunitySubmitAnswer,
  type CommunityBookRow,
  type CommunitySubmitAnswer,
} from '../../supabase/functions/_shared/community-submit-rpc';
import { coverObjectName } from '../../supabase/functions/_shared/covers';

// Runs the real migrations (… → user_books_sync → community_books) on an in-memory Postgres (PGlite)
// with a minimal copy of what Supabase provides (auth, roles, a storage schema with RLS on
// storage.objects). The same checks run with pgTAP in supabase/tests/community_books.test.sql.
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
  -- Storage as Supabase ships it, reduced to what the policies use.
  create schema storage;
  create table storage.buckets (
    id text primary key,
    name text not null,
    public boolean default false,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text not null,
    owner uuid,
    unique (bucket_id, name)
  );
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.objects to anon, authenticated, service_role;
  grant select on storage.buckets to anon, authenticated, service_role;
`;

const READER = '11111111-1111-1111-1111-111111111111';
const OTHER = '22222222-2222-2222-2222-222222222222';
const ISBN = '9786287641013';
const BOOK = bookIdFromIsbn13(ISBN);
const APPROVED_ISBN = '9789584271136';
const APPROVED = bookIdFromIsbn13(APPROVED_ISBN);
const T1 = '2026-06-01T10:00:00.000Z';

jest.setTimeout(60_000);

let db: PGlite;

beforeAll(async () => {
  // See tests/sql/user-books-sync.test.ts: PGlite's loader must not take its browser path.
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
  await db.exec(migration('_community_books.sql'));
  // sync_push of the current protocol version (Historia 3.1).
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
    delete from storage.objects;
    delete from public.user_books;
    delete from public.book_authors;
    delete from public.authors;
    delete from public.books;
    delete from auth.users;
    insert into auth.users (id, aud, role) values
      ('${READER}', 'authenticated', 'authenticated'),
      ('${OTHER}', 'authenticated', 'authenticated');
    insert into public.books (id, isbn13, title, source, moderation_status) values
      ('${APPROVED}', '${APPROVED_ISBN}', 'Lo que no tiene nombre', 'external', 'approved');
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

function community(overrides: Partial<CommunityBookRow> = {}): CommunityBookRow {
  return {
    id: BOOK,
    isbn13: ISBN,
    title: 'Cartas a un joven',
    publisher: 'Editorial Local',
    publishedYear: null,
    pageCount: 210,
    coverUrl: null,
    authors: [
      { id: authorIdFromName('Ana Pérez'), name: 'Ana Pérez' },
      { id: authorIdFromName('Luis Gómez'), name: 'Luis Gómez' },
    ],
    ...overrides,
  };
}

/** Calls the SQL function as book-submit does: service_role, with the same helpers. */
async function submit(book: CommunityBookRow, userId = READER): Promise<CommunitySubmitAnswer> {
  const args = communitySubmitArgs(userId, book);
  const rows = await asRole<{ answer: unknown }>(
    'service_role',
    `select public.${COMMUNITY_SUBMIT_RPC}(p_user_id => $1, p_book => $2::jsonb, p_authors => $3::jsonb) as answer`,
    userId,
    [args.p_user_id, JSON.stringify(args.p_book), JSON.stringify(args.p_authors)],
  );
  const answer = parseCommunitySubmitAnswer(rows[0].answer);
  if (!answer) throw new Error(`unexpected answer ${JSON.stringify(rows[0].answer)}`);
  return answer;
}

async function books(): Promise<Record<string, unknown>[]> {
  return (await db.query<Record<string, unknown>>('select * from public.books order by id')).rows;
}

describe('catalog_submit_community_book', () => {
  it('stores a pending community Libro created by the Reader, with its authors in order', async () => {
    const answer = await submit(community());
    expect(answer).toMatchObject({
      status: 'stored',
      book: {
        id: BOOK,
        isbn13: ISBN,
        title: 'Cartas a un joven',
        publisher: 'Editorial Local',
        page_count: 210,
        moderation_status: 'pending',
        created_by: READER,
        authors: ['Ana Pérez', 'Luis Gómez'],
      },
    });
    const { rows } = await db.query<{ source: string; server_seq: string }>(
      'select source, server_seq from public.books where id = $1',
      [BOOK],
    );
    expect(rows[0].source).toBe('community');
    expect(Number(rows[0].server_seq)).toBeGreaterThan(0);
  });

  it('is idempotent: the same submit twice answers the same and changes nothing', async () => {
    const first = await submit(community());
    const before = await books();
    const second = await submit(community());
    expect(second).toEqual(first);
    expect(await books()).toEqual(before);
  });

  it('returns an existing approved Libro with that ISBN untouched (same id)', async () => {
    const before = await books();
    const answer = await submit(community({ id: APPROVED, isbn13: APPROVED_ISBN, title: 'Otro título' }));
    expect(answer).toMatchObject({
      status: 'stored',
      book: { id: APPROVED, title: 'Lo que no tiene nombre', moderation_status: 'approved', created_by: null },
    });
    expect(await books()).toEqual(before);
  });

  it('never reveals another Reader’s pending Libro with that ISBN (in_review), nor changes it', async () => {
    await submit(community(), OTHER);
    const before = await books();
    expect(await submit(community({ title: 'Mi versión' }))).toEqual({ status: 'in_review' });
    expect(await books()).toEqual(before);
  });

  it('a rejected or removed Libro with that ISBN is hidden (permanent)', async () => {
    await submit(community(), OTHER);
    await db.exec(`update public.books set moderation_status = 'rejected' where id = '${BOOK}'`);
    expect(await submit(community())).toEqual({ status: 'hidden' });
    await db.exec(`update public.books set moderation_status = 'approved', deleted_at = now() where id = '${BOOK}'`);
    expect(await submit(community())).toEqual({ status: 'hidden' });
  });

  it('an ISBN held by a row with another id is hidden', async () => {
    await db.exec(`update public.books set isbn13 = '${ISBN}' where id = '${APPROVED}'`);
    expect(await submit(community())).toEqual({ status: 'hidden' });
  });

  it('refuses a 31st new pending Libro in 24 hours (rate_limited); resends still answer', async () => {
    const first = await submit(community());
    for (let n = 0; n < 29; n += 1) await submit(community({ id: newBookId(), isbn13: null }));
    expect(await submit(community({ id: newBookId(), isbn13: null }))).toEqual({ status: 'rate_limited' });
    expect(await submit(community())).toEqual(first);
  });

  it('takes the cover_url of the Reader’s own pending Libro only once the photo is in the bucket', async () => {
    await submit(community());
    const url = 'https://p.supabase.co/storage/v1/object/authenticated/covers/x.jpg';
    expect(await submit(community({ coverUrl: url }))).toMatchObject({ book: { cover_url: null } });
    await db.exec(`insert into storage.objects (bucket_id, name) values ('covers', '${coverObjectName(BOOK)}')`);
    expect(await submit(community({ coverUrl: url }))).toMatchObject({ book: { cover_url: url } });
    // Another Reader's (or an approved) Libro never takes it.
    expect(await submit(community({ id: APPROVED, isbn13: APPROVED_ISBN, coverUrl: url }))).toMatchObject({
      book: { cover_url: null },
    });
  });

  it('without ISBN: stores the phone’s UUID v7; the same id from another Reader is id_taken', async () => {
    const id = newBookId();
    const mine = await submit(community({ id, isbn13: null }));
    expect(mine).toMatchObject({ status: 'stored', book: { id, isbn13: null, created_by: READER } });
    expect(await submit(community({ id, isbn13: null }))).toEqual(mine);
    expect(await submit(community({ id, isbn13: null, title: 'Robado' }), OTHER)).toEqual({ status: 'id_taken' });
  });

  it('refuses an id that is not the v5 of the ISBN, or a non-v7 id without ISBN', async () => {
    await expect(submit(community({ id: newBookId() }))).rejects.toThrow(/invalid_id/);
    await expect(submit(community({ id: BOOK, isbn13: null }))).rejects.toThrow(/invalid_id/);
    await expect(submit(community({ authors: [] }))).rejects.toThrow(/invalid_authors/);
    await expect(submit(community({ title: '  ' }))).rejects.toThrow(/invalid_title/);
    expect(await books()).toHaveLength(1);
  });

  it('can only be called with the secret key (service_role)', async () => {
    const args = communitySubmitArgs(READER, community());
    for (const role of ['anon', 'authenticated'] as const) {
      await expect(
        asRole(role, `select public.${COMMUNITY_SUBMIT_RPC}($1, $2::jsonb, $3::jsonb)`, READER, [
          args.p_user_id,
          JSON.stringify(args.p_book),
          JSON.stringify(args.p_authors),
        ]),
      ).rejects.toThrow(/permission denied/);
    }
  });
});

describe('another Reader’s pending Libro (RLS)', () => {
  it('only its creator reads it (and its authors) with a direct query', async () => {
    await submit(community());
    const mine = await asRole<{ id: string }>('authenticated', `select id from public.books where isbn13 = '${ISBN}'`);
    expect(mine).toEqual([{ id: BOOK }]);
    expect(await asRole('authenticated', `select id from public.books where isbn13 = '${ISBN}'`, OTHER)).toEqual([]);
    expect(await asRole('authenticated', `select * from public.book_authors where book_id = '${BOOK}'`, OTHER)).toEqual([]);
    expect(
      await asRole('authenticated', `select name from public.authors where name = 'Ana Pérez'`, OTHER),
    ).toEqual([]);
  });

  it('another Reader cannot add it to their Biblioteca through sync_push', async () => {
    await submit(community());
    const entry = pushEntry({
      seq: 1,
      table: 'user_books',
      rowId: userBookId(OTHER, BOOK),
      op: 'upsert',
      columns: { user_id: OTHER, book_id: BOOK, created_at: T1, status: 'want' },
      createdAt: T1,
    });
    const rows = await asRole<{ answer: unknown }>(
      'authenticated',
      'select public.sync_push($1, $2::jsonb) as answer',
      OTHER,
      [SYNC_SCHEMA_VERSION, JSON.stringify([entry])],
    );
    expect(rows[0].answer).toEqual({ results: [{ seq: 1, status: 'rejected', code: 'book_not_found' }] });
  });

  it('its creator adds it to their Biblioteca through sync_push once it is submitted', async () => {
    await submit(community());
    const entry = pushEntry({
      seq: 1,
      table: 'user_books',
      rowId: userBookId(READER, BOOK),
      op: 'upsert',
      columns: { user_id: READER, book_id: BOOK, created_at: T1, status: 'own' },
      createdAt: T1,
    });
    const rows = await asRole<{ answer: unknown }>('authenticated', 'select public.sync_push($1, $2::jsonb) as answer', READER, [
      SYNC_SCHEMA_VERSION,
      JSON.stringify([entry]),
    ]);
    expect(rows[0].answer).toEqual({ results: [{ seq: 1, status: 'applied' }] });
  });
});

describe('covers bucket', () => {
  const object = coverObjectName(BOOK);

  async function upload(userId: string, name = object): Promise<void> {
    await asRole('authenticated', `insert into storage.objects (bucket_id, name, owner) values ('covers', $1, $2)`, userId, [
      name,
      userId,
    ]);
  }

  async function visible(userId: string): Promise<string[]> {
    return (
      await asRole<{ name: string }>('authenticated', `select name from storage.objects where bucket_id = 'covers'`, userId)
    ).map((row) => row.name);
  }

  it('is private, JPEG only', async () => {
    const { rows } = await db.query<{ public: boolean; allowed_mime_types: string[] }>(
      `select public, allowed_mime_types from storage.buckets where id = 'covers'`,
    );
    expect(rows).toEqual([{ public: false, allowed_mime_types: ['image/jpeg'] }]);
  });

  it('the creator of a pending Libro uploads and reads its cover; another Reader can do neither', async () => {
    await submit(community({ coverUrl: 'https://p.supabase.co/storage/v1/object/authenticated/covers/x.jpg' }));
    await expect(upload(OTHER)).rejects.toThrow(/row-level security/);
    await upload(READER);
    expect(await visible(READER)).toEqual([object]);
    expect(await visible(OTHER)).toEqual([]);
    expect(await asRole('anon', `select name from storage.objects`, OTHER)).toEqual([]);
    // Replacing it (upsert) is an update: only the creator, while pending.
    await asRole('authenticated', `update storage.objects set owner = owner where name = $1`, OTHER, [object]);
    await asRole('authenticated', `update storage.objects set owner = $2 where name = $1`, READER, [object, READER]);
    // Nobody deletes it from the app.
    await asRole('authenticated', `delete from storage.objects where name = $1`, READER, [object]);
    expect(await visible(READER)).toEqual([object]);
  });

  it('once approved, every Reader reads it and nobody uploads it any more', async () => {
    await submit(community());
    await upload(READER);
    await db.exec(`update public.books set moderation_status = 'approved' where id = '${BOOK}'`);
    expect(await visible(OTHER)).toEqual([object]);
    await expect(upload(READER, coverObjectName(APPROVED))).rejects.toThrow(/row-level security/);
  });

  it('refuses objects that are not `<book_id>.jpg` of the Reader’s own pending Libro', async () => {
    await submit(community());
    for (const name of [`${BOOK}.png`, `x/${BOOK}.jpg`, 'cover.jpg', coverObjectName(APPROVED)]) {
      await expect(upload(READER, name)).rejects.toThrow(/row-level security/);
    }
  });
});
