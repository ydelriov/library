/**
 * @jest-environment node
 */
/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';

import { authorIdFromName, bookIdFromIsbn13 } from '../../src/domain/ids';
import {
  CATALOG_SEARCH_RPC,
  catalogSearchArgs,
  catalogSearchBook,
  type CatalogSearchRow,
} from '../../supabase/functions/_shared/catalog-search-rpc';

// Runs the real migrations (… → catalog → catalog_search) on an in-memory Postgres (PGlite) with a
// minimal copy of what Supabase provides, once with the unaccent extension and once without it. The
// same checks run with pgTAP in supabase/tests/catalog_search.test.sql.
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
  grant usage on schema extensions to anon, authenticated, service_role;
  alter default privileges in schema public
    grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public
    grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public
    grant all on functions to anon, authenticated, service_role;
`;

const READER = '11111111-1111-1111-1111-111111111111';
const OTHER = '22222222-2222-2222-2222-222222222222';

jest.setTimeout(60_000);

async function open(withUnaccent: boolean): Promise<PGlite> {
  // See tests/sql/catalog.test.ts: PGlite's loader must not take its browser path.
  const g = globalThis as { window?: unknown };
  const savedWindow = g.window;
  delete g.window;
  let db: PGlite;
  try {
    // With the extensions (as on Supabase), or without them (the migration then skips both).
    db = withUnaccent ? new PGlite({ extensions: { unaccent, pg_trgm } }) : new PGlite();
    await db.waitReady;
  } finally {
    g.window = savedWindow;
  }
  await db.exec(SUPABASE_BASELINE);
  await db.exec(migration('_profiles_consents.sql'));
  await db.exec(migration('_catalog.sql'));
  await db.exec(migration('_catalog_search.sql'));
  await db.exec(`
    insert into auth.users (id, aud, role) values
      ('${READER}', 'authenticated', 'authenticated'),
      ('${OTHER}', 'authenticated', 'authenticated');
  `);
  return db;
}

interface Seed {
  isbn13?: string | null;
  id?: string;
  title: string;
  authors: string[];
  status?: 'approved' | 'pending' | 'rejected';
  createdBy?: string | null;
  deleted?: boolean;
}

async function seed(db: PGlite, book: Seed): Promise<string> {
  const id = book.id ?? bookIdFromIsbn13(book.isbn13 as string);
  await db.query(
    `insert into public.books (id, isbn13, title, source, moderation_status, created_by, deleted_at)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [
      id,
      book.isbn13 ?? null,
      book.title,
      book.createdBy ? 'community' : 'external',
      book.status ?? 'approved',
      book.createdBy ?? null,
      book.deleted ? '2026-12-01T00:00:00Z' : null,
    ],
  );
  for (const [position, name] of book.authors.entries()) {
    const authorId = authorIdFromName(name);
    await db.query('insert into public.authors (id, name) values ($1, $2) on conflict (id) do nothing', [authorId, name]);
    await db.query('insert into public.book_authors (book_id, author_id, position) values ($1, $2, $3)', [
      id,
      authorId,
      position,
    ]);
  }
  return id;
}

/** Calls the SQL function as catalog-lookup does: as service_role, with named arguments. */
async function search(db: PGlite, query: string, userId = READER, limit?: number): Promise<CatalogSearchRow[]> {
  const args = catalogSearchArgs(userId, query, limit);
  await db.exec('set role service_role;');
  try {
    return (
      await db.query<CatalogSearchRow>(
        `select * from public.${CATALOG_SEARCH_RPC}(p_user_id => $1::uuid, p_query => $2, p_limit => $3)`,
        [args.p_user_id, args.p_query, args.p_limit],
      )
    ).rows;
  } finally {
    await db.exec('reset role;');
  }
}

const titles = (rows: CatalogSearchRow[]) => rows.map((row) => row.title);

describe('catalog_search_books (with unaccent)', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await open(true);
    await seed(db, { isbn13: '9789584271136', title: 'Lo que no tiene nombre', authors: ['Piedad Bonnett'] });
    await seed(db, {
      isbn13: '9780306406157',
      title: 'Cien años de soledad',
      authors: ['Gabriel García Márquez'],
    });
    await seed(db, {
      isbn13: '9789585581005',
      title: 'El olvido que seremos',
      authors: ['Héctor Abad Faciolince', 'Otra Persona'],
    });
    await seed(db, { isbn13: '9786287641013', title: 'Cartas a un joven', authors: ['Ana Pérez'], createdBy: READER, status: 'pending' });
    await seed(db, { isbn13: '9789584200109', title: 'Cartas ajenas', authors: ['Ana Pérez'], createdBy: OTHER, status: 'pending' });
    await seed(db, { isbn13: '9789580000005', title: 'Cartas rechazadas', authors: ['Ana Pérez'], createdBy: READER, status: 'rejected' });
    await seed(db, { isbn13: '9789581111112', title: 'Cartas borradas', authors: ['Ana Pérez'], deleted: true });
    await seed(db, {
      id: '0191f0a0-0000-7000-8000-000000000001',
      title: 'Cartas sin ISBN 100% reales',
      authors: ['Ana Pérez'],
      createdBy: OTHER,
      status: 'approved',
    });
  });

  afterAll(async () => {
    await db.close();
  });

  it('finds by title ignoring case and accents, with the authors in order', async () => {
    const rows = await search(db, 'CIEN anos');
    expect(rows.map(catalogSearchBook)).toEqual([
      {
        bookId: bookIdFromIsbn13('9780306406157'),
        isbn13: '9780306406157',
        title: 'Cien años de soledad',
        subtitle: null,
        authors: ['Gabriel García Márquez'],
        publisher: null,
        publishedYear: null,
        pageCount: null,
        coverUrl: null,
        language: null,
      },
    ]);
    expect(titles(await search(db, 'olvido'))).toEqual(['El olvido que seremos']);
    expect((await search(db, 'olvido'))[0].authors).toEqual(['Héctor Abad Faciolince', 'Otra Persona']);
  });

  it('finds by any author, without accents', async () => {
    expect(titles(await search(db, 'garcia marquez'))).toEqual(['Cien años de soledad']);
    expect(titles(await search(db, 'otra persona'))).toEqual(['El olvido que seremos']);
  });

  it('shows approved Libros and the Reader’s own pending ones; never others’ pending, rejected or deleted', async () => {
    expect(titles(await search(db, 'cartas'))).toEqual(['Cartas a un joven', 'Cartas sin ISBN 100% reales']);
    expect(titles(await search(db, 'cartas', OTHER))).toEqual(['Cartas ajenas', 'Cartas sin ISBN 100% reales']);
  });

  it('orders titles that start with the text first, then titles, then authors', async () => {
    await seed(db, { isbn13: '9789582222229', title: 'Ana y el mar', authors: ['Nadie'] });
    await seed(db, { isbn13: '9789583333336', title: 'La casa de Ana', authors: ['Otro'] });
    try {
      expect(titles(await search(db, 'ana'))).toEqual([
        'Ana y el mar',
        'La casa de Ana',
        'Cartas a un joven',
        'Cartas sin ISBN 100% reales',
      ]);
    } finally {
      await db.exec(`delete from public.books where isbn13 in ('9789582222229', '9789583333336')`);
    }
  });

  it('takes LIKE wildcards literally', async () => {
    expect(titles(await search(db, '100%'))).toEqual(['Cartas sin ISBN 100% reales']);
    expect(await search(db, '%%')).toEqual([]);
    expect(await search(db, '__')).toEqual([]);
  });

  it('answers nothing for less than 2 or more than 200 characters, and caps the limit', async () => {
    expect(await search(db, ' c ')).toEqual([]);
    expect(await search(db, 'c'.repeat(201))).toEqual([]);
    expect(await search(db, 'a', READER)).toEqual([]);
    expect(await search(db, 'e', READER, 1)).toEqual([]);
    expect(await search(db, 'es', READER, 1)).toHaveLength(1);
    expect(titles(await search(db, '  cien    años  '))).toEqual(['Cien años de soledad']);
  });

  it('only service_role may call it, and it is security definer with an empty search_path', async () => {
    const { rows } = await db.query<{ service: boolean; authenticated: boolean; anon: boolean; definer: boolean }>(`
      select
        has_function_privilege('service_role', 'public.catalog_search_books(uuid, text, integer)', 'execute') as service,
        has_function_privilege('authenticated', 'public.catalog_search_books(uuid, text, integer)', 'execute') as authenticated,
        has_function_privilege('anon', 'public.catalog_search_books(uuid, text, integer)', 'execute') as anon,
        (select prosecdef and proconfig @> array['search_path=""'] from pg_proc
         where oid = 'public.catalog_search_books(uuid, text, integer)'::regprocedure) as definer
    `);
    expect(rows[0]).toEqual({ service: true, authenticated: false, anon: false, definer: true });
  });

  it('the fold is immutable and the folded title and author names have trigram indexes', async () => {
    const { rows } = await db.query<{ volatile: string; indexes: string[] }>(`
      select
        (select provolatile from pg_proc where oid = 'public.catalog_search_fold(text)'::regprocedure) as volatile,
        array(select indexname::text from pg_indexes
              where indexname in ('books_title_fold_trgm_idx', 'authors_name_fold_trgm_idx')
              order by indexname) as indexes
    `);
    expect(rows[0]).toEqual({ volatile: 'i', indexes: ['authors_name_fold_trgm_idx', 'books_title_fold_trgm_idx'] });
  });

  it('writes nothing', async () => {
    const before = await db.query<{ n: number }>('select count(*)::int as n from public.books');
    await search(db, 'cartas');
    const after = await db.query<{ n: number }>('select count(*)::int as n from public.books');
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });
});

describe('catalog_search_books (without unaccent)', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await open(false);
    await seed(db, {
      isbn13: '9780306406157',
      title: 'Cien años de soledad',
      authors: ['Gabriel García Márquez'],
    });
  });

  afterAll(async () => {
    await db.close();
  });

  it('has no trigram indexes without pg_trgm', async () => {
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_indexes where indexname like '%_fold_trgm_idx'`,
    );
    expect(rows[0].n).toBe(0);
  });

  it('still ignores case (accents must match)', async () => {
    expect(titles(await search(db, 'CIEN años'))).toEqual(['Cien años de soledad']);
    expect(titles(await search(db, 'garcía'))).toEqual(['Cien años de soledad']);
    expect(await search(db, 'garcia')).toEqual([]);
  });
});
