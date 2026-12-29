import { isAuthRetryableFetchError } from '@supabase/supabase-js';

import type { AppErrorCode } from '@/domain/result';

/**
 * Pure helpers shared by every OAuth redirect flow that ends in a callback URL: Apple on Android
 * (deep link, ./apple.ts) and Google and Apple on the web (`/auth-callback`, ./web-oauth.web.ts).
 */

/** Errors the provider puts in the callback when the Reader backs out. */
const CANCEL_ERRORS = new Set(['access_denied', 'user_cancelled_authorize']);

export interface OAuthCallback {
  /** One-time PKCE code, exchanged for the session with the stored verifier. */
  code: string | null;
  /** OAuth `error` parameter (for example `access_denied`). */
  error: string | null;
  /** Supabase's PKCE flow id (`sb_flow_id`), when the callback carries one. */
  flowId: string | null;
}

/** Reads the callback's parameters from the query and the fragment. Never throws. */
export function callbackParams(url: string): Map<string, string> {
  const params = new Map<string, string>();
  const query = url.split('#')[0].split('?')[1] ?? '';
  const fragment = url.split('#')[1] ?? '';
  for (const part of [query, fragment]) {
    for (const pair of part.split('&')) {
      if (!pair) continue;
      const [key, ...rest] = pair.split('=');
      try {
        params.set(decodeURIComponent(key), decodeURIComponent(rest.join('=').replace(/\+/g, ' ')));
      } catch {
        // Ignores a malformed pair.
      }
    }
  }
  return params;
}

/** The parts of a callback URL the sign-in needs. Empty values count as missing. */
export function readOAuthCallback(url: string): OAuthCallback {
  const params = callbackParams(url);
  return {
    code: params.get('code') || null,
    error: params.get('error') || null,
    flowId: params.get('sb_flow_id') || null,
  };
}

/** Maps the callback's `error` parameter: backing out is silent, anything else is unknown. */
export function codeFromCallbackError(error: string): AppErrorCode {
  return CANCEL_ERRORS.has(error) ? 'auth_cancelled' : 'auth_unknown';
}

/** Maps a Supabase auth error: only network failures can be retried as such. */
export function codeFromSupabaseError(error: unknown): AppErrorCode {
  return isAuthRetryableFetchError(error) ? 'auth_network' : 'auth_unknown';
}
