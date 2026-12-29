/**
 * @jest-environment node
 */
/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';

import {
  ACCEPT_CONSENT_RPC,
  acceptConsentArgs,
} from '../../supabase/functions/_shared/accept-consent-rpc';

// Runs the real migration on an in-memory Postgres (PGlite) with a minimal copy of what Supabase
// provides: auth.users, auth.uid(), the client roles and the default grants on schema public.
// The same checks run with pgTAP in supabase/tests/profiles_consents.test.sql (`supabase test db`).
// See tests/sql/apple-tokens.test.ts for why `npm test` runs Jest with --experimental-vm-modules.
const root = path.resolve(__dirname, '../..');
const migrationsDir = path.join(root, 'supabase/migrations');
const migration = fs
  .readdirSync(migrationsDir)
  .filter((name) => name.endsWith('_profiles_consents.sql'))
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
const VERSION = '2026-12-borrador';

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
    delete from public.consents;
    delete from public.profiles;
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
): Promise<T[]> {
  await db.exec(`
    set role ${role};
    select set_config('request.jwt.claims', '{"sub":"${READER}","role":"${role}"}', false);
  `);
  try {
    return (await db.query<T>(sql)).rows;
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`);
  }
}

/**
 * Calls accept_consent as the Edge Function does: as service_role, with named arguments built by
 * the same helper accept-consent/index.ts uses (PostgREST calls RPCs by argument name).
 */
async function acceptAsFunction(userId: string, country = 'CO', version = VERSION) {
  const args = acceptConsentArgs(userId, country, version);
  const named = Object.keys(args)
    .map((name, index) => `${name} => $${index + 1}`)
    .join(', ');
  await db.exec('set role service_role;');
  try {
    return (await db.query(`select public.${ACCEPT_CONSENT_RPC}(${named})`, Object.values(args)))
      .rows;
  } finally {
    await db.exec('reset role;');
  }
}

async function count(table: 'profiles' | 'consents'): Promise<number> {
  const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.${table}`);
  return rows[0].n;
}

describe('accept_consent', () => {
  it('creates the consent and the profile', async () => {
    await acceptAsFunction(READER, 'CO');
    const consents = await db.query<{ user_id: string; policy_version: string; country: string }>(
      'select user_id, policy_version, country, accepted_at from public.consents',
    );
    expect(consents.rows).toEqual([
      expect.objectContaining({ user_id: READER, policy_version: VERSION, country: 'CO' }),
    ]);
    const profiles = await db.query<{
      id: string;
      country: string;
      server_seq: string | number;
      field_clock: Record<string, string>;
      deleted_at: string | null;
    }>('select id, country, server_seq, field_clock, deleted_at from public.profiles');
    expect(profiles.rows).toHaveLength(1);
    expect(profiles.rows[0]).toMatchObject({ id: READER, country: 'CO', deleted_at: null });
    expect(Number(profiles.rows[0].server_seq)).toBeGreaterThan(0);
    expect(profiles.rows[0].field_clock.country).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('is idempotent for the profile: a retry adds a consent but never a second profile', async () => {
    await acceptAsFunction(READER, 'CO');
    await acceptAsFunction(READER, 'MX');
    const { rows } = await db.query<{ country: string }>('select country from public.profiles');
    expect(rows).toEqual([{ country: 'CO' }]);
    // The consent records the country the profile actually has, not the retry's.
    const consents = await db.query<{ country: string }>('select country from public.consents');
    expect(consents.rows).toEqual([{ country: 'CO' }, { country: 'CO' }]);
  });

  it('saves nothing when the country is invalid', async () => {
    for (const country of ['co', 'COL', '', 'C1']) {
      await expect(acceptAsFunction(READER, country)).rejects.toMatchObject({ code: '23514' });
    }
    expect(await count('consents')).toBe(0);
    expect(await count('profiles')).toBe(0);
  });

  it('saves nothing for a user that does not exist', async () => {
    await expect(
      acceptAsFunction('33333333-3333-3333-3333-333333333333'),
    ).rejects.toMatchObject({ code: '23503' });
    expect(await count('consents')).toBe(0);
    expect(await count('profiles')).toBe(0);
  });

  it.each(['anon', 'authenticated'] as const)('cannot be executed by %s', async (role) => {
    await expect(
      asRole(role, `select public.accept_consent('${READER}', 'CO', '${VERSION}')`),
    ).rejects.toMatchObject({ code: '42501' });
    expect(await count('consents')).toBe(0);
    expect(await count('profiles')).toBe(0);
  });
});

describe('profiles', () => {
  it('assigns a new server_seq on every insert and update', async () => {
    await acceptAsFunction(READER);
    await acceptAsFunction(OTHER);
    const before = await db.query<{ id: string; server_seq: string | number }>(
      'select id, server_seq from public.profiles order by server_seq',
    );
    expect(before.rows.map((row) => row.id)).toEqual([READER, OTHER]);
    await db.exec(`update public.profiles set country = 'MX' where id = '${READER}'`);
    const after = await db.query<{ id: string }>('select id from public.profiles order by server_seq');
    expect(after.rows.map((row) => row.id)).toEqual([OTHER, READER]);
  });

  it('rejects a country that is not two uppercase letters', async () => {
    await expect(
      db.query(`insert into public.profiles (id, country) values ('${READER}', 'Colombia')`),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('lets a Reader read only their own profile', async () => {
    await acceptAsFunction(READER);
    await acceptAsFunction(OTHER);
    const rows = await asRole<{ id: string }>('authenticated', 'select id from public.profiles');
    expect(rows).toEqual([{ id: READER }]);
  });

  it('gives anon nothing', async () => {
    await acceptAsFunction(READER);
    await expect(asRole('anon', 'select * from public.profiles')).rejects.toMatchObject({
      code: '42501',
    });
  });

  it.each([
    ['authenticated', `insert into public.profiles (id, country) values ('${READER}', 'CO')`],
    ['authenticated', `update public.profiles set country = 'MX'`],
    ['authenticated', 'delete from public.profiles'],
    ['anon', `insert into public.profiles (id, country) values ('${READER}', 'CO')`],
    ['anon', `update public.profiles set country = 'MX'`],
  ] as const)('denies %s: %s', async (role, sql) => {
    await acceptAsFunction(READER, 'CO');
    await expect(asRole(role, sql)).rejects.toMatchObject({ code: '42501' });
    const { rows } = await db.query<{ country: string }>('select country from public.profiles');
    expect(rows).toEqual([{ country: 'CO' }]);
  });

  it('is deleted with its user', async () => {
    await acceptAsFunction(READER);
    await acceptAsFunction(OTHER);
    await db.exec(`delete from auth.users where id = '${READER}'`);
    const { rows } = await db.query<{ id: string }>('select id from public.profiles');
    expect(rows).toEqual([{ id: OTHER }]);
  });
});

describe('consents', () => {
  it('has row level security on and no policies', async () => {
    const rls = await db.query<{ relrowsecurity: boolean }>(
      "select relrowsecurity from pg_class where oid = 'public.consents'::regclass",
    );
    expect(rls.rows[0].relrowsecurity).toBe(true);
    const policies = await db.query(
      "select 1 from pg_policies where schemaname = 'public' and tablename = 'consents'",
    );
    expect(policies.rows).toHaveLength(0);
  });

  it.each(['anon', 'authenticated'] as const)('gives %s no table privileges', async (role) => {
    const { rows } = await db.query<{ granted: boolean }>(
      `select has_table_privilege('${role}', 'public.consents',
         'select, insert, update, delete, truncate, references, trigger') as granted`,
    );
    expect(rows[0].granted).toBe(false);
  });

  it.each([
    ['authenticated', 'select * from public.consents'],
    [
      'authenticated',
      `insert into public.consents (user_id, policy_version, country)
       values ('${READER}', '${VERSION}', 'CO')`,
    ],
    ['authenticated', `update public.consents set country = 'MX'`],
    ['authenticated', 'delete from public.consents'],
    ['anon', 'select * from public.consents'],
    [
      'anon',
      `insert into public.consents (user_id, policy_version, country)
       values ('${READER}', '${VERSION}', 'CO')`,
    ],
  ] as const)('denies %s: %s', async (role, sql) => {
    await acceptAsFunction(READER);
    await expect(asRole(role, sql)).rejects.toMatchObject({ code: '42501' });
    expect(await count('consents')).toBe(1);
  });

  it('is deleted with its user', async () => {
    await acceptAsFunction(READER);
    await acceptAsFunction(OTHER);
    await db.exec(`delete from auth.users where id = '${READER}'`);
    const { rows } = await db.query<{ user_id: string }>('select user_id from public.consents');
    expect(rows).toEqual([{ user_id: OTHER }]);
  });

  it('keeps the sequence away from clients', async () => {
    for (const role of ['anon', 'authenticated']) {
      const { rows } = await db.query<{ granted: boolean }>(
        `select has_sequence_privilege('${role}', 'public.server_seq', 'usage, select, update') as granted`,
      );
      expect(rows[0].granted).toBe(false);
    }
  });
});
