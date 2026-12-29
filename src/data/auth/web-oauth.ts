import { appError, err, type Result } from '@/domain/result';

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
 * Native variant of ./web-oauth.web.ts. The browser OAuth redirect only exists on the web: on
 * iPhone and Android `/auth-callback` never opens as a screen (app/+native-intent.tsx), so these
 * never run there. They keep the same exports so app/auth-callback.tsx compiles for every platform.
 */

export const WEB_CALLBACK_PATH = '/auth-callback';

export async function startWebSignIn(_provider: WebSignInProvider): Promise<WebSignInStart> {
  return err(appError('auth_unknown', new Error('Web sign-in only runs in the browser')));
}

export async function completeWebSignIn(
  _url: string,
): Promise<Result<CompletedWebSignIn, WebSignInError>> {
  return err({
    ...appError('auth_unknown', new Error('Web sign-in only runs in the browser')),
    provider: null,
  });
}
