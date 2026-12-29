import assert from 'node:assert/strict';

import { createClientSecret, exchangeAuthorizationCode, exchangeCodeWithApple } from './apple.ts';
import { type AppleExchangeResult, createHandler, type HandlerDeps } from './handler.ts';

const USER_ID = '11111111-1111-1111-1111-111111111111';
const VALID_JWT = 'valid.jwt.token';

interface Fake {
  deps: HandlerDeps;
  saved: { userId: string; refreshToken: string }[];
  exchanged: string[];
  logs: { event: string; detail?: Record<string, string | number> }[];
}

function fake(overrides: Partial<HandlerDeps> = {}, exchange?: AppleExchangeResult): Fake {
  const saved: Fake['saved'] = [];
  const exchanged: string[] = [];
  const logs: Fake['logs'] = [];
  const deps: HandlerDeps = {
    verifyUser: (jwt) => Promise.resolve(jwt === VALID_JWT ? USER_ID : null),
    exchangeCode: (code) => {
      exchanged.push(code);
      return Promise.resolve(exchange ?? { ok: true, refreshToken: 'apple-refresh-token' });
    },
    saveRefreshToken: (userId, refreshToken) => {
      saved.push({ userId, refreshToken });
      return Promise.resolve();
    },
    log: (event, detail) => logs.push({ event, detail }),
    ...overrides,
  };
  return { deps, saved, exchanged, logs };
}

function request(options: { auth?: string | null; body?: unknown; method?: string } = {}): Request {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  const auth = options.auth === undefined ? `Bearer ${VALID_JWT}` : options.auth;
  if (auth) headers.set('Authorization', auth);
  const method = options.method ?? 'POST';
  const body =
    method === 'GET'
      ? undefined
      : typeof options.body === 'string'
        ? options.body
        : JSON.stringify(options.body ?? { authorizationCode: 'apple-code' });
  return new Request('http://localhost/apple-token-exchange', { method, headers, body });
}

Deno.test('success: upserts the refresh token for the JWT user and returns 204', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 204);
  assert.deepEqual(f.exchanged, ['apple-code']);
  assert.deepEqual(f.saved, [{ userId: USER_ID, refreshToken: 'apple-refresh-token' }]);
});

Deno.test('the user id comes from the JWT, never from the body', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(
    request({ body: { authorizationCode: 'apple-code', user_id: 'someone-else', userId: 'x' } }),
  );
  assert.equal(response.status, 204);
  assert.equal(f.saved[0].userId, USER_ID);
});

Deno.test('401 without Authorization header, nothing saved', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(request({ auth: null }));
  assert.equal(response.status, 401);
  assert.deepEqual(f.exchanged, []);
  assert.deepEqual(f.saved, []);
});

Deno.test('401 with a non-Bearer Authorization header', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(request({ auth: `Basic ${VALID_JWT}` }));
  assert.equal(response.status, 401);
  assert.deepEqual(f.saved, []);
});

Deno.test('401 with an invalid token, nothing saved', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(request({ auth: 'Bearer forged.jwt.token' }));
  assert.equal(response.status, 401);
  assert.deepEqual(f.exchanged, []);
  assert.deepEqual(f.saved, []);
});

Deno.test('401 when validating the token throws', async () => {
  const f = fake({ verifyUser: () => Promise.reject(new Error('auth down')) });
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 401);
  assert.deepEqual(f.saved, []);
});

for (const [name, body] of [
  ['no authorizationCode', {}],
  ['empty authorizationCode', { authorizationCode: '  ' }],
  ['non-string authorizationCode', { authorizationCode: 42 }],
  ['oversized authorizationCode', { authorizationCode: 'x'.repeat(5000) }],
  ['malformed JSON', '{not json'],
  ['JSON null', 'null'],
] as const) {
  Deno.test(`400 with ${name}, nothing saved`, async () => {
    const f = fake();
    const response = await createHandler(f.deps)(request({ body }));
    assert.equal(response.status, 400);
    assert.deepEqual(f.exchanged, []);
    assert.deepEqual(f.saved, []);
  });
}

Deno.test('401 takes precedence over a missing code', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(request({ auth: null, body: {} }));
  assert.equal(response.status, 401);
});

Deno.test('502 when Apple rejects the code, nothing saved, no PII logged', async () => {
  const f = fake({}, { ok: false, status: 400, error: 'invalid_grant' });
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 502);
  assert.deepEqual(f.saved, []);
  const logged = JSON.stringify(f.logs);
  assert.ok(logged.includes('invalid_grant'));
  assert.ok(!logged.includes('apple-code'));
  assert.ok(!logged.includes(USER_ID));
  assert.ok(!logged.includes(VALID_JWT));
});

Deno.test('502 when Apple cannot be reached', async () => {
  const f = fake({ exchangeCode: () => Promise.reject(new TypeError('network')) });
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 502);
  assert.deepEqual(f.saved, []);
});

Deno.test('502 with a distinct config reason when the Apple key is malformed', async () => {
  const f = fake({}, { ok: false, error: 'config' });
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 502);
  assert.deepEqual(f.saved, []);
  assert.deepEqual(f.logs.at(-1), { event: 'apple_rejected', detail: { error: 'config' } });
});

Deno.test('500 when saving fails', async () => {
  const f = fake({ saveRefreshToken: () => Promise.reject(new Error('db down')) });
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 500);
});

Deno.test('405 for methods other than POST', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(request({ method: 'GET' }));
  assert.equal(response.status, 405);
  assert.deepEqual(f.saved, []);
});

// --- apple.ts ---------------------------------------------------------------------------------

function base64UrlDecode(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function testKeyPair(): Promise<{ pem: string; publicKey: CryptoKey }> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const base64 = btoa(String.fromCharCode(...der));
  const lines = base64.match(/.{1,64}/g) ?? [];
  const pem = `-----BEGIN PRIVATE KEY-----\n${lines.join('\n')}\n-----END PRIVATE KEY-----\n`;
  return { pem, publicKey: pair.publicKey };
}

Deno.test('createClientSecret signs an ES256 JWT that verifies with the public key', async () => {
  const { pem, publicKey } = await testKeyPair();
  const secret = await createClientSecret({
    teamId: 'TEAM123456',
    keyId: 'KEY1234567',
    privateKeyPem: pem,
    clientId: 'com.example.app',
    now: 1_800_000_000,
  });
  const [header, payload, signature] = secret.split('.');
  assert.deepEqual(JSON.parse(new TextDecoder().decode(base64UrlDecode(header))), {
    alg: 'ES256',
    kid: 'KEY1234567',
  });
  assert.deepEqual(JSON.parse(new TextDecoder().decode(base64UrlDecode(payload))), {
    iss: 'TEAM123456',
    iat: 1_800_000_000,
    exp: 1_800_000_300,
    aud: 'https://appleid.apple.com',
    sub: 'com.example.app',
  });
  const valid = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    publicKey,
    base64UrlDecode(signature),
    new TextEncoder().encode(`${header}.${payload}`),
  );
  assert.ok(valid);
});

Deno.test('createClientSecret accepts a PEM with escaped newlines (as stored in secrets)', async () => {
  const { pem } = await testKeyPair();
  const secret = await createClientSecret({
    teamId: 'T',
    keyId: 'K',
    privateKeyPem: pem.replace(/\n/g, '\\n'),
    clientId: 'c',
  });
  assert.equal(secret.split('.').length, 3);
});

function fakeFetch(status: number, body: unknown, calls: { url: string; body: string }[]) {
  return ((url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), body: String(init?.body) });
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  }) as typeof fetch;
}

Deno.test('exchangeAuthorizationCode posts the code and returns the refresh token', async () => {
  const calls: { url: string; body: string }[] = [];
  const result = await exchangeAuthorizationCode({
    clientId: 'com.example.app',
    clientSecret: 'client-secret',
    authorizationCode: 'apple-code',
    fetch: fakeFetch(200, { access_token: 'a', refresh_token: 'r', id_token: 'i' }, calls),
  });
  assert.deepEqual(result, { ok: true, refreshToken: 'r' });
  assert.equal(calls[0].url, 'https://appleid.apple.com/auth/token');
  const sent = new URLSearchParams(calls[0].body);
  assert.equal(sent.get('client_id'), 'com.example.app');
  assert.equal(sent.get('client_secret'), 'client-secret');
  assert.equal(sent.get('code'), 'apple-code');
  assert.equal(sent.get('grant_type'), 'authorization_code');
});

Deno.test('exchangeAuthorizationCode reports Apple errors by code', async () => {
  const result = await exchangeAuthorizationCode({
    clientId: 'c',
    clientSecret: 's',
    authorizationCode: 'expired',
    fetch: fakeFetch(400, { error: 'invalid_grant' }, []),
  });
  assert.deepEqual(result, { ok: false, status: 400, error: 'invalid_grant' });
});

Deno.test('exchangeAuthorizationCode fails when Apple returns no refresh token', async () => {
  const result = await exchangeAuthorizationCode({
    clientId: 'c',
    clientSecret: 's',
    authorizationCode: 'code',
    fetch: fakeFetch(200, { access_token: 'a' }, []),
  });
  assert.equal(result.ok, false);
});

Deno.test('exchangeCodeWithApple reports a malformed private key as config, without calling Apple', async () => {
  const calls: { url: string; body: string }[] = [];
  for (const privateKeyPem of ['not base64 !!!', '-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----']) {
    const result = await exchangeCodeWithApple(
      { teamId: 'T', keyId: 'K', privateKeyPem, clientId: 'c' },
      'code',
      { fetch: fakeFetch(200, { refresh_token: 'r' }, calls) },
    );
    assert.deepEqual(result, { ok: false, error: 'config' });
  }
  assert.equal(calls.length, 0);
});

Deno.test('exchangeCodeWithApple signs the secret and exchanges the code', async () => {
  const { pem } = await testKeyPair();
  const calls: { url: string; body: string }[] = [];
  const result = await exchangeCodeWithApple(
    { teamId: 'T', keyId: 'K', privateKeyPem: pem, clientId: 'com.example.app' },
    'apple-code',
    { fetch: fakeFetch(200, { refresh_token: 'r' }, calls) },
  );
  assert.deepEqual(result, { ok: true, refreshToken: 'r' });
  assert.equal(new URLSearchParams(calls[0].body).get('client_secret')?.split('.').length, 3);
});

Deno.test('exchangeAuthorizationCode times out a hung Apple endpoint', async () => {
  const hanging = ((_url: string | URL | Request, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
    })) as typeof fetch;
  const result = await exchangeAuthorizationCode({
    clientId: 'c',
    clientSecret: 's',
    authorizationCode: 'code',
    fetch: hanging,
    timeoutMs: 10,
  });
  assert.deepEqual(result, { ok: false, error: 'timeout' });
});

Deno.test('exchangeAuthorizationCode reports a network failure', async () => {
  const failing = (() => Promise.reject(new TypeError('network'))) as typeof fetch;
  const result = await exchangeAuthorizationCode({
    clientId: 'c',
    clientSecret: 's',
    authorizationCode: 'code',
    fetch: failing,
  });
  assert.deepEqual(result, { ok: false, error: 'network' });
});
