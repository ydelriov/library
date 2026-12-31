/**
 * Deno entry point of book-submit. Wiring only; the behavior lives in handler.ts.
 *
 * Secrets: the Supabase secret key (SUPABASE_SECRET_KEYS, provided by Supabase, or SB_SECRET_KEY).
 * Deploy with `--no-verify-jwt`: the JWT is validated in code (AD-11).
 */
import { createClient } from 'npm:@supabase/supabase-js@2.120.1';
import { corsHeaders } from 'npm:@supabase/supabase-js@2.120.1/cors';

import {
  COMMUNITY_SUBMIT_RPC,
  communitySubmitArgs,
  parseCommunitySubmitAnswer,
} from '../_shared/community-submit-rpc.ts';
import { coverObjectUrl } from '../_shared/covers.ts';
import { readSecretKey } from '../_shared/secret-key.ts';
import { createHandler } from './handler.ts';

function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`book-submit: missing secret ${name}`);
  return value;
}

function requireSecretKey(): string {
  const key = readSecretKey((name) => Deno.env.get(name));
  if (!key) throw new Error('book-submit: missing Supabase secret key (sb_secret_…)');
  return key;
}

const supabaseUrl = requireEnv('SUPABASE_URL');
const admin = createClient(supabaseUrl, requireSecretKey(), {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const handler = createHandler({
  async verifyUser(jwt) {
    // Asks Supabase Auth, so expired, forged or deleted-user tokens are all rejected.
    const { data, error } = await admin.auth.getUser(jwt);
    if (error || !data.user) return null;
    return data.user.id;
  },
  async submitBook(userId, book) {
    const { data, error } = await admin.rpc(COMMUNITY_SUBMIT_RPC, communitySubmitArgs(userId, book));
    if (error) throw new Error(`${COMMUNITY_SUBMIT_RPC} failed: ${error.code ?? 'unknown'}`);
    const answer = parseCommunitySubmitAnswer(data);
    if (!answer) throw new Error(`${COMMUNITY_SUBMIT_RPC} answered something unexpected`);
    return answer;
  },
  coverUrlFor: (bookId) => coverObjectUrl(supabaseUrl, bookId),
  corsHeaders,
  log(event, detail) {
    // Codes only: no tokens, user ids, ISBNs or titles.
    console.log(JSON.stringify({ fn: 'book-submit', event, ...detail }));
  },
});

Deno.serve(handler);
