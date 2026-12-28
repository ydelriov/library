import { appError, err, type Result } from '@/domain/result';

import { isSupabaseConfigured } from '../supabase/client';
import type { SignedInReader } from './google';

/**
 * Web variant of ./apple.ts with the same exports the features use and no expo-apple-authentication
 * (it must stay out of the web bundle). Signing in with Apple from the browser arrives in
 * Historia 1.5; until then the button is not offered.
 */

export function isAppleSignInConfigured(): boolean {
  return isSupabaseConfigured();
}

/** "Continuar con Apple" is hidden on the web until Historia 1.5. */
export async function isAppleSignInAvailable(): Promise<boolean> {
  return false;
}

/** Not available on the web yet: never calls any SDK. */
export async function signInWithApple(): Promise<Result<SignedInReader>> {
  return err(appError('auth_not_configured', new Error('Apple sign-in unsupported on web')));
}
