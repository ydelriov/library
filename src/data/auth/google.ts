import {
  GoogleSignin,
  isCancelledResponse,
  isErrorWithCode,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { appError, err, ok, type AppErrorCode, type Result } from '@/domain/result';

import { closeSessionDatabase } from '../db/session-database';
import { getSupabase, isSupabaseConfigured } from '../supabase/client';

export interface SignedInReader {
  userId: string;
}

// Native network failures: Android CommonStatusCodes.NETWORK_ERROR ("7") and the
// NSURLErrorDomain codes iOS reports when offline or timing out.
const NETWORK_CODES = new Set(['7', '-1001', '-1004', '-1005', '-1009', '-1020']);

function readGoogleConfig(): { webClientId: string; iosClientId?: string } | null {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  if (!webClientId) return null;
  if (Platform.OS === 'ios' && !iosClientId) return null;
  return iosClientId ? { webClientId, iosClientId } : { webClientId };
}

/** True when Supabase and the Google client IDs needed on this platform are set. */
export function isGoogleSignInConfigured(): boolean {
  return isSupabaseConfigured() && readGoogleConfig() !== null;
}

/** Whether "Continuar con Google" works on this platform (see google.web.ts for the web). */
export function isGoogleSignInSupported(): boolean {
  return true;
}

let googleConfigured = false;
let inFlight = false;

function ensureGoogleConfigured(config: { webClientId: string; iosClientId?: string }) {
  if (googleConfigured) return;
  // The idToken is issued for the web client ID, which is the one registered in Supabase.
  GoogleSignin.configure(config);
  googleConfigured = true;
}

function codeFromGoogleError(error: unknown): AppErrorCode {
  if (!isErrorWithCode(error)) return 'auth_unknown';
  switch (error.code) {
    case statusCodes.SIGN_IN_CANCELLED:
      return 'auth_cancelled';
    case statusCodes.IN_PROGRESS:
      return 'auth_in_progress';
    case statusCodes.PLAY_SERVICES_NOT_AVAILABLE:
      return 'auth_play_services';
    default:
      return NETWORK_CODES.has(String(error.code)) ? 'auth_network' : 'auth_unknown';
  }
}

/**
 * Native Google sign-in, then exchange of the idToken for a Supabase session.
 * Never throws: every outcome is a Result with a stable error code.
 */
export async function signInWithGoogle(): Promise<Result<SignedInReader>> {
  const googleConfig = readGoogleConfig();
  const supabase = getSupabase();
  if (!googleConfig || !supabase) return err(appError('auth_not_configured'));
  if (inFlight) return err(appError('auth_in_progress'));

  inFlight = true;
  try {
    ensureGoogleConfigured(googleConfig);

    const hasPlayServices = await GoogleSignin.hasPlayServices({
      showPlayServicesUpdateDialog: true,
    });
    if (!hasPlayServices) return err(appError('auth_play_services'));

    const response = await GoogleSignin.signIn();
    if (isCancelledResponse(response)) return err(appError('auth_cancelled'));

    const idToken = response.data.idToken;
    if (!idToken) return err(appError('auth_unknown', new Error('Google returned no idToken')));

    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: 'google',
      token: idToken,
    });
    if (error) {
      return err(appError(isAuthRetryableFetchError(error) ? 'auth_network' : 'auth_unknown', error));
    }
    if (!data.user) return err(appError('auth_unknown', new Error('Supabase returned no user')));
    return ok({ userId: data.user.id });
  } catch (cause) {
    if (isAuthRetryableFetchError(cause)) return err(appError('auth_network', cause));
    return err(appError(codeFromGoogleError(cause), cause));
  } finally {
    inFlight = false;
  }
}

/**
 * Signs out of Supabase (this device) and Google. The local session is always removed,
 * even without network: Supabase's `local` scope deletes it before calling the server.
 */
export async function signOut(): Promise<Result<void>> {
  const supabase = getSupabase();
  let failure: unknown = null;

  if (supabase) {
    // Close the Reader's local database first; the sign-out flow (./sign-out-flow.ts) then deletes it.
    await closeSessionDatabase();
    try {
      // A network error here is expected offline; the local session is already gone.
      await supabase.auth.signOut({ scope: 'local' });
    } catch (cause) {
      failure = cause;
    }
  }

  // Also after a cold start: otherwise the next sign-in may reuse the old account silently.
  const googleConfig = readGoogleConfig();
  if (googleConfig) {
    try {
      ensureGoogleConfigured(googleConfig);
      await GoogleSignin.signOut();
    } catch {
      // Google keeps no app session that matters once Supabase's is gone.
    }
  }

  return failure ? err(appError('auth_unknown', failure)) : ok(undefined);
}
