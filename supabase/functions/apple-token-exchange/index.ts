/**
 * Deno entry point of apple-token-exchange. Wiring only; the behavior lives in handler.ts.
 *
 * Secrets (`supabase secrets set`, never in the repo): APPLE_TEAM_ID, APPLE_KEY_ID,
 * APPLE_PRIVATE_KEY (contents of the `.p8`), APPLE_BUNDLE_ID. The Supabase secret key comes from
 * SUPABASE_SECRET_KEYS (provided by Supabase) or the SB_SECRET_KEY secret.
 * Deploy with `--no-verify-jwt`: the JWT is validated in code (AD-11).
 */
import { createClient } from 'npm:@supabase/supabase-js@2.120.1';

import { exchangeCodeWithApple } from './apple.ts';
import { createHandler } from './handler.ts';
import { readSecretKey } from '../_shared/secret-key.ts';

function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`apple-token-exchange: missing secret ${name}`);
  return value;
}

function requireSecretKey(): string {
  const key = readSecretKey((name) => Deno.env.get(name));
  if (!key) throw new Error('apple-token-exchange: missing Supabase secret key (sb_secret_…)');
  return key;
}

const supabaseUrl = requireEnv('SUPABASE_URL');
const admin = createClient(supabaseUrl, requireSecretKey(), {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const apple = {
  teamId: requireEnv('APPLE_TEAM_ID'),
  keyId: requireEnv('APPLE_KEY_ID'),
  privateKeyPem: requireEnv('APPLE_PRIVATE_KEY'),
  clientId: requireEnv('APPLE_BUNDLE_ID'),
};

const handler = createHandler({
  async verifyUser(jwt) {
    // Asks Supabase Auth, so expired, forged or deleted-user tokens are all rejected.
    const { data, error } = await admin.auth.getUser(jwt);
    if (error || !data.user) return null;
    return data.user.id;
  },
  exchangeCode(authorizationCode) {
    return exchangeCodeWithApple(apple, authorizationCode);
  },
  async saveRefreshToken(userId, refreshToken) {
    const { error } = await admin
      .from('apple_tokens')
      .upsert(
        { user_id: userId, refresh_token: refreshToken, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' },
      );
    if (error) throw new Error(`upsert failed: ${error.code ?? 'unknown'}`);
  },
  log(event, detail) {
    // Codes and statuses only: no tokens, authorization codes, emails or user ids.
    console.log(JSON.stringify({ fn: 'apple-token-exchange', event, ...detail }));
  },
});

Deno.serve(handler);
