import type { AppError, Result } from '@/domain/result';

/** Types shared by ./web-oauth.ts (native) and ./web-oauth.web.ts. */

export type WebSignInProvider = 'google' | 'apple';

export interface CompletedWebSignIn {
  userId: string;
  /** Provider that was used, when the browser still remembers it. */
  provider: WebSignInProvider | null;
}

/** An error of the web sign-in plus the provider that was tried, so "Reintentar" repeats it. */
export interface WebSignInError extends AppError {
  provider: WebSignInProvider | null;
}

/** Starting a redirect never yields a session in this page: success means "leaving the page". */
export type WebSignInStart = Result<never, AppError>;
