/**
 * @jest-environment node
 */
/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';

// Runs the real migration on an in-memory Postgres (PGlite) with a minimal copy of what Supabase
// provides: the auth.users table, the client roles and the default grants on schema public.
// The same checks run with pgTAP in supabase/tests/apple_tokens.test.sql (`supabase test db`).
// PGlite loads Node built-ins with dynamic import(), which is why `npm test` runs Jest with
// --experimental-vm-modules (a bare `npx jest` cannot run this file).
const root = path.resolve(__dirname, '../..');
const migrationsDir = path.join(root, 'supabase/migrations');
const migration = fs
  .readdirSync(migrationsDir)
  .filter((name) => name.endsWith('_apple_tokens.sql'))
  .map((name) => fs.readFileSync(path.join(migrationsDir, name), 'utf8'))[0];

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
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public
    grant all on tables to anon, authenticated, service_role;
`;

const READER = '11111111-1111-1111-1111-111111111111';
const OTHER = '22222222-2222-2222-2222-222222222222';

jest.setTimeout(60_000);

let db: PGlite;

beforeAll(async () => {
  expect(migration).toBeDefined();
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
  await db.exec(migration);
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.exec(`
    reset role;
    delete from auth.users;
    insert into auth.users (id, aud, role) values
      ('${READER}', 'authenticated', 'authenticated'),
      ('${OTHER}', 'authenticated', 'authenticated');
    insert into public.apple_tokens (user_id, refresh_token) values
      ('${READER}', 'reader-refresh-token'),
      ('${OTHER}', 'other-refresh-token');
  `);
});

afterEach(async () => {
  await db.exec('reset role;');
});

async function asRole(role: 'anon' | 'authenticated', sql: string): Promise<unknown> {
  await db.exec(`
    set role ${role};
    select set_config('request.jwt.claims', '{"sub":"${READER}","role":"${role}"}', false);
  `);
  try {
    return await db.query(sql);
  } finally {
    await db.exec('reset role;');
  }
}

async function count(): Promise<number> {
  const { rows } = await db.query<{ n: number }>('select count(*)::int as n from public.apple_tokens');
  return rows[0].n;
}

describe('apple_tokens', () => {
  it('has row level security on and no policies', async () => {
    const rls = await db.query<{ relrowsecurity: boolean }>(
      "select relrowsecurity from pg_class where oid = 'public.apple_tokens'::regclass",
    );
    expect(rls.rows[0].relrowsecurity).toBe(true);
    const policies = await db.query(
      "select 1 from pg_policies where schemaname = 'public' and tablename = 'apple_tokens'",
    );
    expect(policies.rows).toHaveLength(0);
  });

  it.each(['anon', 'authenticated'] as const)('gives %s no table privileges', async (role) => {
    const { rows } = await db.query<{ granted: boolean }>(
      `select has_table_privilege('${role}', 'public.apple_tokens',
         'select, insert, update, delete, truncate, references, trigger') as granted`,
    );
    expect(rows[0].granted).toBe(false);
  });

  it.each([
    ['anon', 'select * from public.apple_tokens'],
    ['authenticated', 'select * from public.apple_tokens'],
    ['authenticated', `select refresh_token from public.apple_tokens where user_id = '${READER}'`],
    ['anon', `insert into public.apple_tokens (user_id, refresh_token) values ('${READER}', 'x')`],
    [
      'authenticated',
      `insert into public.apple_tokens (user_id, refresh_token) values ('${READER}', 'x')
       on conflict (user_id) do update set refresh_token = excluded.refresh_token`,
    ],
    ['authenticated', "update public.apple_tokens set refresh_token = 'x'"],
    ['authenticated', 'delete from public.apple_tokens'],
    ['anon', 'delete from public.apple_tokens'],
  ] as const)('denies %s: %s', async (role, sql) => {
    await expect(asRole(role, sql)).rejects.toMatchObject({ code: '42501' });
    expect(await count()).toBe(2);
  });

  it('lets the Edge Function role (service_role) upsert a token', async () => {
    await db.exec(`
      set role service_role;
      insert into public.apple_tokens (user_id, refresh_token, updated_at)
      values ('${READER}', 'new-refresh-token', now())
      on conflict (user_id) do update
        set refresh_token = excluded.refresh_token, updated_at = excluded.updated_at;
      reset role;
    `);
    const { rows } = await db.query<{ refresh_token: string }>(
      `select refresh_token from public.apple_tokens where user_id = '${READER}'`,
    );
    expect(rows[0].refresh_token).toBe('new-refresh-token');
  });

  it('deletes the token when its user is deleted', async () => {
    await db.exec(`delete from auth.users where id = '${READER}'`);
    const { rows } = await db.query<{ user_id: string }>('select user_id from public.apple_tokens');
    expect(rows).toEqual([{ user_id: OTHER }]);
  });

  it('rejects a token for a user that does not exist', async () => {
    await expect(
      db.query(
        `insert into public.apple_tokens (user_id, refresh_token)
         values ('33333333-3333-3333-3333-333333333333', 'x')`,
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });
});
