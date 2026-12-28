import assert from 'node:assert/strict';

import { readSecretKey } from './secret-key.ts';

const env = (values: Record<string, string>) => (name: string) => values[name];
const LEGACY_JWT = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.sig';

Deno.test('uses SB_SECRET_KEY when set', () => {
  assert.equal(
    readSecretKey(env({ SB_SECRET_KEY: 'sb_secret_a', SUPABASE_SECRET_KEYS: '{"default":"sb_secret_b"}' })),
    'sb_secret_a',
  );
});

Deno.test('uses the default entry of SUPABASE_SECRET_KEYS', () => {
  assert.equal(
    readSecretKey(env({ SUPABASE_SECRET_KEYS: '{"other":"sb_secret_o","default":"sb_secret_d"}' })),
    'sb_secret_d',
  );
});

Deno.test('uses the first secret key when there is no usable default', () => {
  assert.equal(
    readSecretKey(env({ SUPABASE_SECRET_KEYS: '{"main":"sb_secret_m","x":"sb_secret_x"}' })),
    'sb_secret_m',
  );
  assert.equal(
    readSecretKey(env({ SUPABASE_SECRET_KEYS: '{"default":42,"main":"sb_secret_m"}' })),
    'sb_secret_m',
  );
});

Deno.test('returns null for invalid JSON', () => {
  assert.equal(readSecretKey(env({ SUPABASE_SECRET_KEYS: '{not json' })), null);
  assert.equal(readSecretKey(env({ SUPABASE_SECRET_KEYS: 'null' })), null);
});

Deno.test('rejects legacy service_role JWTs', () => {
  assert.equal(readSecretKey(env({ SB_SECRET_KEY: LEGACY_JWT })), null);
  assert.equal(
    readSecretKey(env({ SUPABASE_SECRET_KEYS: JSON.stringify({ default: LEGACY_JWT }) })),
    null,
  );
});

Deno.test('returns null when nothing is set', () => {
  assert.equal(readSecretKey(env({})), null);
});
