import assert from 'node:assert/strict';

import { createHandler, type HandlerDeps } from './handler.ts';

const USER_ID = '11111111-1111-1111-1111-111111111111';
const VALID_JWT = 'valid.jwt.token';
const VERSION = '2026-12-borrador';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization' };

interface Fake {
  deps: HandlerDeps;
  accepted: { userId: string; country: string; policyVersion: string }[];
  logs: { event: string; detail?: Record<string, string | number> }[];
}

function fake(overrides: Partial<HandlerDeps> = {}): Fake {
  const accepted: Fake['accepted'] = [];
  const logs: Fake['logs'] = [];
  const deps: HandlerDeps = {
    verifyUser: (jwt) => Promise.resolve(jwt === VALID_JWT ? USER_ID : null),
    acceptConsent: (userId, country, policyVersion) => {
      accepted.push({ userId, country, policyVersion });
      return Promise.resolve();
    },
    corsHeaders: CORS,
    log: (event, detail) => logs.push({ event, detail }),
    ...overrides,
  };
  return { deps, accepted, logs };
}

function request(options: { auth?: string | null; body?: unknown; method?: string } = {}): Request {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  const auth = options.auth === undefined ? `Bearer ${VALID_JWT}` : options.auth;
  if (auth) headers.set('Authorization', auth);
  const method = options.method ?? 'POST';
  const body =
    method === 'GET' || method === 'OPTIONS'
      ? undefined
      : typeof options.body === 'string'
        ? options.body
        : JSON.stringify(options.body ?? { country: 'CO', policyVersion: VERSION });
  return new Request('http://localhost/accept-consent', { method, headers, body });
}

Deno.test('success: accepts for the JWT user and returns 204 with CORS headers', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
  assert.deepEqual(f.accepted, [{ userId: USER_ID, country: 'CO', policyVersion: VERSION }]);
});

Deno.test('the user id comes from the JWT, never from the body', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(
    request({ body: { country: 'MX', policyVersion: VERSION, userId: 'someone-else', user_id: 'x' } }),
  );
  assert.equal(response.status, 204);
  assert.deepEqual(f.accepted, [{ userId: USER_ID, country: 'MX', policyVersion: VERSION }]);
});

Deno.test('a retry calls accept_consent again (the SQL keeps one profile)', async () => {
  const f = fake();
  const handler = createHandler(f.deps);
  assert.equal((await handler(request())).status, 204);
  assert.equal((await handler(request())).status, 204);
  assert.equal(f.accepted.length, 2);
});

Deno.test('answers the CORS preflight without authentication', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(request({ method: 'OPTIONS', auth: null }));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('Access-Control-Allow-Headers'), 'authorization');
  assert.deepEqual(f.accepted, []);
});

Deno.test('401 without Authorization header, nothing saved', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(request({ auth: null }));
  assert.equal(response.status, 401);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
  assert.deepEqual(f.accepted, []);
});

Deno.test('401 with a non-Bearer Authorization header', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(request({ auth: `Basic ${VALID_JWT}` }));
  assert.equal(response.status, 401);
  assert.deepEqual(f.accepted, []);
});

Deno.test('401 with an invalid token, nothing saved', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(request({ auth: 'Bearer forged.jwt.token' }));
  assert.equal(response.status, 401);
  assert.deepEqual(f.accepted, []);
});

Deno.test('401 when validating the token throws', async () => {
  const f = fake({ verifyUser: () => Promise.reject(new Error('auth down')) });
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 401);
  assert.deepEqual(f.accepted, []);
});

Deno.test('401 takes precedence over an invalid body', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(request({ auth: null, body: {} }));
  assert.equal(response.status, 401);
});

for (const [name, body, reason] of [
  ['no country', { policyVersion: VERSION }, 'invalid_country'],
  ['unlisted country', { country: 'XX', policyVersion: VERSION }, 'invalid_country'],
  ['lowercase country', { country: 'co', policyVersion: VERSION }, 'invalid_country'],
  ['non-string country', { country: 57, policyVersion: VERSION }, 'invalid_country'],
  ['prototype key as country', { country: '__proto__', policyVersion: VERSION }, 'invalid_country'],
  ['no policy version', { country: 'CO' }, 'invalid_policy_version'],
  ['old policy version', { country: 'CO', policyVersion: '2025-01' }, 'invalid_policy_version'],
  ['malformed JSON', '{not json', 'invalid_json'],
  ['JSON null', 'null', 'invalid_json'],
] as const) {
  Deno.test(`400 with ${name}, nothing saved`, async () => {
    const f = fake();
    const response = await createHandler(f.deps)(request({ body }));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: reason });
    assert.deepEqual(f.accepted, []);
  });
}

Deno.test('500 when saving fails, no PII logged', async () => {
  const f = fake({ acceptConsent: () => Promise.reject(new Error('db down')) });
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 500);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
  const logged = JSON.stringify(f.logs);
  assert.ok(!logged.includes(USER_ID));
  assert.ok(!logged.includes(VALID_JWT));
});

Deno.test('405 for methods other than POST', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(request({ method: 'GET' }));
  assert.equal(response.status, 405);
  assert.deepEqual(f.accepted, []);
});

Deno.test('success logs no user id or token', async () => {
  const f = fake();
  await createHandler(f.deps)(request());
  const logged = JSON.stringify(f.logs);
  assert.ok(logged.includes('accepted'));
  assert.ok(!logged.includes(USER_ID));
  assert.ok(!logged.includes(VALID_JWT));
});
