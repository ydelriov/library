import { appError, err, ok, type Result } from '@/domain/result';

import { closeSessionDatabase } from '../db/session-database';
import { getSupabase, isSupabaseConfigured } from '../supabase/client';
import { startWebSignIn } from './web-oauth.web';

export interface SignedInReader {
  userId: string;
}

/**
 * Web variant of ./google.ts with the same exports and no native Google SDK (it must stay out of
 * the web bundle). "Continuar con Google" is Supabase's OAuth with PKCE and a full-page redirect
 * (./web-oauth.web.ts); the session arrives on `/auth-callback`.
 */

/** On the web Google only needs Supabase (the Google client lives in the Supabase project). */
export function isGoogleSignInConfigured(): boolean {
  return isSupabaseConfigured();
}

/** "Continuar con Google" works in the browser. */
export function isGoogleSignInSupported(): boolean {
  return true;
}

/**
 * Leaves for Google. The promise only resolves when the redirect cannot start (or the Reader comes
 * back with the browser's back button); the signed-in Reader arrives on `/auth-callback`.
 */
export async function signInWithGoogle(): Promise<Result<SignedInReader>> {
  return startWebSignIn('google');
}

/** Signs out of Supabase in this browser. The local session is always removed. */
export async function signOut(): Promise<Result<void>> {
  const supabase = getSupabase();
  if (!supabase) return ok(undefined);
  // Close the Reader's local database first; the sign-out flow (./sign-out-flow.ts) then deletes it.
  await closeSessionDatabase();
  try {
    // A network error here is expected offline; the local session is already gone.
    await supabase.auth.signOut({ scope: 'local' });
    return ok(undefined);
  } catch (cause) {
    return err(appError('auth_unknown', cause));
  }
}
