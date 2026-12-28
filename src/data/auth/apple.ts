import { isAuthRetryableFetchError, type SupabaseClient } from '@supabase/supabase-js';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { appError, err, ok, type AppErrorCode, type Result } from '@/domain/result';

import { getSupabase, isSupabaseConfigured } from '../supabase/client';
import type { SignedInReader } from './google';

/** Deep link the Android web flow returns to. Registered in Supabase's Redirect URLs. */
export const APPLE_REDIRECT_URL = 'library://auth-callback';
export const APPLE_TOKEN_EXCHANGE_FUNCTION = 'apple-token-exchange';

// Errors Apple's web flow puts in the callback when the Reader backs out.
const CANCEL_ERRORS = new Set(['access_denied', 'user_cancelled_authorize']);

let inFlight = false;

/** Apple only needs Supabase: the Services ID and keys live in the Supabase project. */
export function isAppleSignInConfigured(): boolean {
  return isSupabaseConfigured();
}

/**
 * Whether to offer "Continuar con Apple" on this device: native on iOS 13+ (asked to the system),
 * web OAuth on Android, nothing elsewhere.
 */
export async function isAppleSignInAvailable(): Promise<boolean> {
  if (Platform.OS === 'android') return true;
  if (Platform.OS !== 'ios') return false;
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

function codeFromSupabaseError(error: unknown): AppErrorCode {
  return isAuthRetryableFetchError(error) ? 'auth_network' : 'auth_unknown';
}

function codeFromAppleError(error: unknown): AppErrorCode {
  const code = (error as { code?: unknown } | null)?.code;
  return code === 'ERR_REQUEST_CANCELED' ? 'auth_cancelled' : 'auth_unknown';
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Logs why the authorization code could not be stored. Codes and statuses only (no tokens,
 * codes, emails or ids): the sign-in already succeeded and must not be affected.
 */
function logExchangeFailure(error: unknown): void {
  const context = (error as { context?: { status?: unknown } } | null)?.context;
  const status = typeof context?.status === 'number' ? context.status : undefined;
  const name = error instanceof Error ? error.name : 'unknown';
  console.warn('[auth] apple-token-exchange failed', status === undefined ? { name } : { name, status });
}

/**
 * Sends Apple's authorizationCode to the Edge Function that keeps the refresh token (needed to
 * revoke the account when it is deleted, Historia 10.1). Never awaited by the sign-in: the code
 * expires in 5 minutes and a failure only means the deletion will not revoke with Apple.
 */
export function sendAuthorizationCode(
  supabase: SupabaseClient,
  authorizationCode: string,
): Promise<void> {
  return supabase.functions
    .invoke(APPLE_TOKEN_EXCHANGE_FUNCTION, { body: { authorizationCode } })
    .then(({ error }) => {
      if (error) logExchangeFailure(error);
    })
    .catch(logExchangeFailure);
}

async function signInNative(supabase: SupabaseClient): Promise<Result<SignedInReader>> {
  // Apple gets the SHA-256 of the nonce and Supabase the original, so a stolen identityToken
  // cannot be replayed.
  const rawNonce = bytesToHex(Crypto.getRandomBytes(32));
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);

  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashedNonce,
    });
  } catch (cause) {
    return err(appError(codeFromAppleError(cause), cause));
  }

  if (!credential.identityToken) {
    return err(appError('auth_unknown', new Error('Apple returned no identityToken')));
  }

  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'apple',
    token: credential.identityToken,
    nonce: rawNonce,
  });
  if (error) return err(appError(codeFromSupabaseError(error), error));
  if (!data.user) return err(appError('auth_unknown', new Error('Supabase returned no user')));

  if (credential.authorizationCode) {
    void sendAuthorizationCode(supabase, credential.authorizationCode);
  } else {
    console.warn('[auth] apple-token-exchange skipped', { name: 'missing_authorization_code' });
  }
  return ok({ userId: data.user.id });
}

/** Reads the callback's parameters from the query and the fragment. */
function callbackParams(url: string): Map<string, string> {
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

async function signInWeb(supabase: SupabaseClient): Promise<Result<SignedInReader>> {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'apple',
    options: { redirectTo: APPLE_REDIRECT_URL, skipBrowserRedirect: true },
  });
  if (error) return err(appError(codeFromSupabaseError(error), error));
  if (!data.url) return err(appError('auth_unknown', new Error('Supabase returned no OAuth URL')));

  const result = await WebBrowser.openAuthSessionAsync(data.url, APPLE_REDIRECT_URL);
  if (result.type !== 'success') return err(appError('auth_cancelled'));

  const params = callbackParams(result.url);
  const callbackError = params.get('error');
  if (callbackError) {
    return err(
      appError(
        CANCEL_ERRORS.has(callbackError) ? 'auth_cancelled' : 'auth_unknown',
        new Error(`OAuth callback error: ${callbackError}`),
      ),
    );
  }
  const code = params.get('code');
  if (!code) return err(appError('auth_unknown', new Error('OAuth callback without code')));

  const flowId = params.get('sb_flow_id') ?? data.flowId ?? undefined;
  const exchange = await supabase.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
  if (exchange.error) return err(appError(codeFromSupabaseError(exchange.error), exchange.error));
  if (!exchange.data.user) {
    return err(appError('auth_unknown', new Error('Supabase returned no user')));
  }
  return ok({ userId: exchange.data.user.id });
}

/**
 * "Continuar con Apple": native sheet on iOS, Apple's web flow with PKCE on Android.
 * Never throws: every outcome is a Result with a stable error code.
 */
export async function signInWithApple(): Promise<Result<SignedInReader>> {
  const supabase = getSupabase();
  if (!supabase) return err(appError('auth_not_configured'));
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') {
    return err(appError('auth_unknown', new Error(`Apple sign-in unsupported on ${Platform.OS}`)));
  }
  if (inFlight) return err(appError('auth_in_progress'));

  inFlight = true;
  try {
    return Platform.OS === 'ios' ? await signInNative(supabase) : await signInWeb(supabase);
  } catch (cause) {
    if (isAuthRetryableFetchError(cause)) return err(appError('auth_network', cause));
    return err(appError(codeFromAppleError(cause), cause));
  } finally {
    inFlight = false;
  }
}
