import type { SupabaseClient } from '@supabase/supabase-js';

import { appError, err, ok, type Result } from '@/domain/result';

import { getSupabase } from '../supabase/client';
import {
  callbackParams,
  codeFromCallbackError,
  codeFromSupabaseError,
  readOAuthCallback,
} from './oauth-callback';
import type {
  CompletedWebSignIn,
  WebSignInError,
  WebSignInProvider,
  WebSignInStart,
} from './web-oauth-types';

export type {
  CompletedWebSignIn,
  WebSignInError,
  WebSignInProvider,
  WebSignInStart,
} from './web-oauth-types';

/**
 * Google and Apple sign-in in the browser: Supabase OAuth with PKCE and a full-page redirect to
 * `/auth-callback` (a popup would lose `window.opener` under COOP `same-origin`). The PKCE verifier
 * lives in `localStorage` (../supabase/secure-storage.web.ts), so it survives the redirect; the
 * chosen provider lives in `sessionStorage` only so "Reintentar" repeats it after coming back.
 */

/** Web route the provider returns to. Registered in Supabase's Redirect URLs (docs/web-deploy.md). */
export const WEB_CALLBACK_PATH = '/auth-callback';

/** Sub-path the web is served under (e.g. `/library` on GitHub Pages); empty at the domain root. */
const BASE_PATH = (process.env.EXPO_PUBLIC_BASE_URL ?? '').replace(/\/+$/, '');
/** `sessionStorage` key of the pending sign-in: `{ provider, flowId }`. No personal data. */
export const PENDING_SIGN_IN_KEY = 'library-oauth-pending';

const PROVIDERS: readonly WebSignInProvider[] = ['google', 'apple'];

/** Browser hooks, injectable for tests. */
export interface WebOAuthEnvironment {
  origin: () => string | null;
  navigate: (url: string) => void;
  store: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  /** Calls back when the page comes back from the back/forward cache after leaving. */
  onPageRestored: (callback: () => void) => () => void;
}

const browser: WebOAuthEnvironment = {
  origin: () => globalThis.location?.origin ?? null,
  navigate: (url) => globalThis.location.assign(url),
  store: () => {
    try {
      return globalThis.sessionStorage ?? null;
    } catch {
      return null;
    }
  },
  onPageRestored: (callback) => {
    const listener = (event: Event) => {
      if ((event as Event & { persisted?: boolean }).persisted) callback();
    };
    globalThis.addEventListener?.('pageshow', listener);
    return () => globalThis.removeEventListener?.('pageshow', listener);
  },
};

let environment = browser;

/** Tests only: replaces the browser hooks (`undefined` restores them). */
export function setWebOAuthEnvironment(next: WebOAuthEnvironment | undefined): void {
  environment = next ?? browser;
  inFlight = false;
  pendingCompletion = null;
}

let inFlight = false;

function isProvider(value: unknown): value is WebSignInProvider {
  return PROVIDERS.includes(value as WebSignInProvider);
}

function savePending(provider: WebSignInProvider, flowId: string | null): void {
  try {
    environment.store()?.setItem(PENDING_SIGN_IN_KEY, JSON.stringify({ provider, flowId }));
  } catch {
    // Without sessionStorage "Reintentar" falls back to the URL or the default provider.
  }
}

function readPending(): { provider: WebSignInProvider | null; flowId: string | null } {
  try {
    const raw = environment.store()?.getItem(PENDING_SIGN_IN_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (typeof parsed !== 'object' || parsed === null) return { provider: null, flowId: null };
    const { provider, flowId } = parsed as { provider?: unknown; flowId?: unknown };
    return {
      provider: isProvider(provider) ? provider : null,
      flowId: typeof flowId === 'string' && flowId ? flowId : null,
    };
  } catch {
    return { provider: null, flowId: null };
  }
}

function clearPending(): void {
  try {
    environment.store()?.removeItem(PENDING_SIGN_IN_KEY);
  } catch {
    // Nothing to clear.
  }
}

/**
 * Starts "Continuar con Google/Apple" in the browser: asks Supabase for the provider URL (PKCE)
 * and navigates the whole page to it. While the page is leaving the promise stays pending, so the
 * button keeps its loading state; if the Reader comes back with the browser's back button (page
 * restored from the back/forward cache) it resolves `auth_cancelled`. Never throws.
 */
export async function startWebSignIn(provider: WebSignInProvider): Promise<WebSignInStart> {
  const supabase = getSupabase();
  if (!supabase) return err(appError('auth_not_configured'));
  if (inFlight) return err(appError('auth_in_progress'));
  const origin = environment.origin();
  if (!origin) return err(appError('auth_unknown', new Error('No browser origin')));

  inFlight = true;
  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        // The provider also travels in the URL, so "Reintentar" works without sessionStorage.
        redirectTo: `${origin}${BASE_PATH}${WEB_CALLBACK_PATH}?provider=${provider}`,
        skipBrowserRedirect: true,
      },
    });
    if (error) {
      inFlight = false;
      return err(appError(codeFromSupabaseError(error), error));
    }
    if (!data.url) {
      inFlight = false;
      return err(appError('auth_unknown', new Error('Supabase returned no OAuth URL')));
    }
    savePending(provider, data.flowId ?? null);

    return await new Promise<WebSignInStart>((resolve) => {
      const stop = environment.onPageRestored(() => {
        stop();
        clearPending();
        inFlight = false;
        resolve(err(appError('auth_cancelled')));
      });
      try {
        environment.navigate(data.url);
      } catch (cause) {
        stop();
        clearPending();
        inFlight = false;
        resolve(err(appError('auth_unknown', cause)));
      }
    });
  } catch (cause) {
    inFlight = false;
    return err(appError(codeFromSupabaseError(cause), cause));
  }
}

async function existingSession(supabase: SupabaseClient): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.user.id ?? null;
  } catch {
    return null;
  }
}

async function complete(url: string): Promise<Result<CompletedWebSignIn, WebSignInError>> {
  const stored = readPending();
  // The provider in the callback URL (set in redirectTo) wins over sessionStorage.
  const fromUrl = callbackParams(url).get('provider');
  const pending = { ...stored, provider: isProvider(fromUrl) ? fromUrl : stored.provider };
  const fail = (code: WebSignInError['code'], cause?: unknown) =>
    err<WebSignInError>({ ...appError(code, cause), provider: pending.provider });

  const supabase = getSupabase();
  if (!supabase) return fail('auth_not_configured');

  const callback = readOAuthCallback(url);
  if (callback.error) {
    const code = codeFromCallbackError(callback.error);
    if (code === 'auth_cancelled') clearPending();
    return fail(code, new Error(`OAuth callback error: ${callback.error}`));
  }
  // Some providers come back with neither a code nor an error when the Reader backs out.
  if (!callback.code) {
    const userId = await existingSession(supabase);
    if (userId) return ok({ userId, provider: pending.provider });
    clearPending();
    return fail('auth_cancelled', new Error('OAuth callback without code'));
  }

  let failure: { code: WebSignInError['code']; cause: unknown };
  try {
    const flowId = callback.flowId ?? pending.flowId ?? undefined;
    const exchange = await supabase.auth.exchangeCodeForSession(
      callback.code,
      flowId ? { flowId } : undefined,
    );
    if (!exchange.error && exchange.data.user) {
      clearPending();
      return ok({ userId: exchange.data.user.id, provider: pending.provider });
    }
    failure = exchange.error
      ? { code: codeFromSupabaseError(exchange.error), cause: exchange.error }
      : { code: 'auth_unknown', cause: new Error('Supabase returned no user') };
  } catch (cause) {
    failure = { code: codeFromSupabaseError(cause), cause };
  }

  // A reloaded callback reuses a spent code: the Reader is already in if the first try worked.
  const userId = await existingSession(supabase);
  if (userId) {
    clearPending();
    return ok({ userId, provider: pending.provider });
  }
  return fail(failure.code, failure.cause);
}

let pendingCompletion: { url: string; promise: Promise<Result<CompletedWebSignIn, WebSignInError>> } | null =
  null;

/**
 * Finishes the sign-in on `/auth-callback`: exchanges the PKCE `code` of `url` for the session
 * (stored in `localStorage`). Errors carry the provider that was tried, for "Reintentar".
 * The same URL is exchanged only once per page (a code is single-use). Never throws.
 */
export function completeWebSignIn(url: string): Promise<Result<CompletedWebSignIn, WebSignInError>> {
  if (pendingCompletion?.url === url) return pendingCompletion.promise;
  const promise = complete(url).catch((cause: unknown) =>
    err<WebSignInError>({ ...appError('auth_unknown', cause), provider: null }),
  );
  pendingCompletion = { url, promise };
  return promise;
}
