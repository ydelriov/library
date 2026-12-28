import { appError, err, ok, type Result } from '@/domain/result';

import { getSupabase, isSupabaseConfigured } from '../supabase/client';

export interface SignedInReader {
  userId: string;
}

/**
 * Web variant of ./google.ts with the same exports and no native Google SDK (it must stay out of
 * the web bundle). Signing in from the browser arrives in Historia 1.5 (OAuth with PKCE); until
 * then the sign-in screen shows the button disabled with a message.
 */

/** On the web Google only needs Supabase (Historia 1.5 uses Supabase's OAuth redirect). */
export function isGoogleSignInConfigured(): boolean {
  return isSupabaseConfigured();
}

/** Whether "Continuar con Google" works on this platform. False on the web until Historia 1.5. */
export function isGoogleSignInSupported(): boolean {
  return false;
}

/** Not available on the web yet: never calls any SDK. */
export async function signInWithGoogle(): Promise<Result<SignedInReader>> {
  return err(appError('auth_not_configured', new Error('Google sign-in unsupported on web')));
}

/** Signs out of Supabase in this browser. The local session is always removed. */
export async function signOut(): Promise<Result<void>> {
  const supabase = getSupabase();
  if (!supabase) return ok(undefined);
  try {
    // A network error here is expected offline; the local session is already gone.
    await supabase.auth.signOut({ scope: 'local' });
    return ok(undefined);
  } catch (cause) {
    return err(appError('auth_unknown', cause));
  }
}
