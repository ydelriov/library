/**
 * Deno entry point of accept-consent. Wiring only; the behavior lives in handler.ts.
 *
 * The Supabase secret key comes from SUPABASE_SECRET_KEYS (provided by Supabase) or the
 * SB_SECRET_KEY secret. Deploy with `--no-verify-jwt`: the JWT is validated in code (AD-11).
 */
import { createClient } from 'npm:@supabase/supabase-js@2.120.1';
import { corsHeaders } from 'npm:@supabase/supabase-js@2.120.1/cors';

import { ACCEPT_CONSENT_RPC, acceptConsentArgs } from '../_shared/accept-consent-rpc.ts';
import { readSecretKey } from '../_shared/secret-key.ts';
import { createHandler } from './handler.ts';

function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`accept-consent: missing secret ${name}`);
  return value;
}

function requireSecretKey(): string {
  const key = readSecretKey((name) => Deno.env.get(name));
  if (!key) throw new Error('accept-consent: missing Supabase secret key (sb_secret_…)');
  return key;
}

const admin = createClient(requireEnv('SUPABASE_URL'), requireSecretKey(), {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const handler = createHandler({
  async verifyUser(jwt) {
    // Asks Supabase Auth, so expired, forged or deleted-user tokens are all rejected.
    const { data, error } = await admin.auth.getUser(jwt);
    if (error || !data.user) return null;
    return data.user.id;
  },
  async acceptConsent(userId, country, policyVersion) {
    const { error } = await admin.rpc(
      ACCEPT_CONSENT_RPC,
      acceptConsentArgs(userId, country, policyVersion),
    );
    if (error) throw new Error(`accept_consent failed: ${error.code ?? 'unknown'}`);
  },
  corsHeaders,
  log(event, detail) {
    // Codes only: no tokens, emails or user ids.
    console.log(JSON.stringify({ fn: 'accept-consent', event, ...detail }));
  },
});

Deno.serve(handler);
