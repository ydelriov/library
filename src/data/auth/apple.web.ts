import type { Result } from '@/domain/result';

import { isSupabaseConfigured } from '../supabase/client';
import type { SignedInReader } from './google';
import { startWebSignIn } from './web-oauth.web';

/**
 * Web variant of ./apple.ts with the same exports the features use and no expo-apple-authentication
 * (it must stay out of the web bundle). "Continuar con Apple" is Supabase's OAuth with PKCE and a
 * full-page redirect (./web-oauth.web.ts), never `apple-token-exchange` (iPhone only).
 */

export function isAppleSignInConfigured(): boolean {
  return isSupabaseConfigured();
}

/** "Continuar con Apple" is offered in the browser when Supabase is configured. */
export async function isAppleSignInAvailable(): Promise<boolean> {
  return isSupabaseConfigured();
}

/** Leaves for Apple; the signed-in Reader arrives on `/auth-callback`. */
export async function signInWithApple(): Promise<Result<SignedInReader>> {
  return startWebSignIn('apple');
}
