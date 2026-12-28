import type { AppErrorCode } from '@/domain/result';

export type CallbackProvider = 'google' | 'apple';

/** Result of finishing the web sign-in on `/auth-callback` (null while it runs). */
export type CallbackOutcome =
  | { ok: true; provider: CallbackProvider | null }
  | { ok: false; code: AppErrorCode; provider: CallbackProvider | null };

export type CallbackSessionStatus = 'loading' | 'signedIn' | 'signedOut';

export type CallbackRoute =
  | { pathname: '/' }
  | { pathname: '/sign-in'; params?: { error: AppErrorCode; provider?: CallbackProvider } };

/** How long `/auth-callback` waits for the exchange and the session before giving up. */
export const CALLBACK_TIMEOUT_MS = 10_000;

const SILENT_CODES: readonly AppErrorCode[] = ['auth_cancelled', 'auth_in_progress'];

function signInWithError(code: AppErrorCode, provider: CallbackProvider | null): CallbackRoute {
  return { pathname: '/sign-in', params: provider ? { error: code, provider } : { error: code } };
}

/**
 * Where `/auth-callback` sends the Reader, or null to keep waiting. Signed in always means home
 * (sign-in is guarded for a signed-in Reader); otherwise the outcome decides, and after the timeout
 * a missing outcome or session becomes `auth_unknown`, so the screen never stays forever.
 */
export function callbackRoute(
  outcome: CallbackOutcome | null,
  session: CallbackSessionStatus,
  timedOut: boolean,
): CallbackRoute | null {
  if (session === 'signedIn' && (outcome !== null || timedOut)) return { pathname: '/' };
  if (outcome && !outcome.ok) {
    return SILENT_CODES.includes(outcome.code)
      ? { pathname: '/sign-in' }
      : signInWithError(outcome.code, outcome.provider);
  }
  if (!timedOut) return null;
  return signInWithError('auth_unknown', outcome?.provider ?? null);
}
