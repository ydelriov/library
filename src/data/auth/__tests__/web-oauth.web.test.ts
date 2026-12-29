import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';

import type * as NativeWebOAuth from '../web-oauth';
import * as WebOAuth from '../web-oauth.web';

const mockAuth = {
  signInWithOAuth: jest.fn(),
  exchangeCodeForSession: jest.fn(),
  getSession: jest.fn(),
};
let mockConfigured = true;

jest.mock('../../supabase/client', () => ({
  getSupabase: () => (mockConfigured ? { auth: mockAuth } : null),
  isSupabaseConfigured: () => mockConfigured,
}));

// The native stub keeps the same exports so app/auth-callback.tsx compiles everywhere.
const sameInterface: Pick<
  typeof NativeWebOAuth,
  'startWebSignIn' | 'completeWebSignIn' | 'WEB_CALLBACK_PATH'
> = WebOAuth;

const ORIGIN = 'https://library-dev.pages.dev';
const OAUTH_URL = 'https://abc.supabase.co/auth/v1/authorize?provider=google';
const { PENDING_SIGN_IN_KEY } = WebOAuth;

let store: Map<string, string>;
let navigate: jest.Mock;
let restore: (() => void) | null;
let unsubscribe: jest.Mock;

function memoryStore() {
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  jest.clearAllMocks();
  mockConfigured = true;
  store = new Map();
  navigate = jest.fn();
  restore = null;
  unsubscribe = jest.fn();
  WebOAuth.setWebOAuthEnvironment({
    origin: () => ORIGIN,
    navigate,
    store: memoryStore,
    onPageRestored: (callback) => {
      restore = callback;
      return unsubscribe;
    },
  });
  mockAuth.signInWithOAuth.mockResolvedValue({
    data: { provider: 'google', url: OAUTH_URL, flowId: 'flow-1' },
    error: null,
  });
  mockAuth.exchangeCodeForSession.mockResolvedValue({
    data: { user: { id: 'uid-1' }, session: {} },
    error: null,
  });
  mockAuth.getSession.mockResolvedValue({ data: { session: null }, error: null });
});

afterAll(() => WebOAuth.setWebOAuthEnvironment(undefined));

describe('web-oauth.web: start', () => {
  it('has the exports of the native stub', () => {
    expect(sameInterface.WEB_CALLBACK_PATH).toBe('/auth-callback');
  });

  it('asks Supabase for the provider URL with the web callback and navigates to it', async () => {
    const pending = WebOAuth.startWebSignIn('google');
    await flush();
    expect(mockAuth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: `${ORIGIN}/auth-callback?provider=google`, skipBrowserRedirect: true },
    });
    expect(navigate).toHaveBeenCalledWith(OAUTH_URL);
    expect(JSON.parse(store.get(PENDING_SIGN_IN_KEY) ?? '')).toEqual({
      provider: 'google',
      flowId: 'flow-1',
    });

    // Leaving the page: the promise stays pending until the page comes back.
    let settled = false;
    void pending.then(() => (settled = true));
    await flush();
    expect(settled).toBe(false);
    restore?.();
    await expect(pending).resolves.toMatchObject({ ok: false, error: { code: 'auth_cancelled' } });
    expect(unsubscribe).toHaveBeenCalled();
    expect(store.has(PENDING_SIGN_IN_KEY)).toBe(false);
  });

  it('starts Apple the same way', async () => {
    void WebOAuth.startWebSignIn('apple');
    await flush();
    expect(mockAuth.signInWithOAuth).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'apple' }),
    );
    expect(JSON.parse(store.get(PENDING_SIGN_IN_KEY) ?? '').provider).toBe('apple');
  });

  it('redirects once on a double click', async () => {
    void WebOAuth.startWebSignIn('google');
    const second = await WebOAuth.startWebSignIn('google');
    expect(second).toMatchObject({ ok: false, error: { code: 'auth_in_progress' } });
    await flush();
    expect(mockAuth.signInWithOAuth).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('allows a new start after coming back with the back button', async () => {
    const first = WebOAuth.startWebSignIn('google');
    await flush();
    restore?.();
    await first;
    void WebOAuth.startWebSignIn('apple');
    await flush();
    expect(navigate).toHaveBeenCalledTimes(2);
  });

  it('returns auth_not_configured without Supabase', async () => {
    mockConfigured = false;
    await expect(WebOAuth.startWebSignIn('google')).resolves.toMatchObject({
      ok: false,
      error: { code: 'auth_not_configured' },
    });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('maps Supabase errors and a missing URL, and can start again', async () => {
    mockAuth.signInWithOAuth.mockResolvedValueOnce({
      data: { provider: 'google', url: null },
      error: new AuthRetryableFetchError('offline', 0),
    });
    await expect(WebOAuth.startWebSignIn('google')).resolves.toMatchObject({
      error: { code: 'auth_network' },
    });
    mockAuth.signInWithOAuth.mockResolvedValueOnce({ data: { provider: 'google', url: null }, error: null });
    await expect(WebOAuth.startWebSignIn('google')).resolves.toMatchObject({
      error: { code: 'auth_unknown' },
    });
    mockAuth.signInWithOAuth.mockRejectedValueOnce(new Error('boom'));
    await expect(WebOAuth.startWebSignIn('google')).resolves.toMatchObject({
      error: { code: 'auth_unknown' },
    });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('returns auth_unknown when the navigation throws', async () => {
    navigate.mockImplementationOnce(() => {
      throw new Error('blocked');
    });
    await expect(WebOAuth.startWebSignIn('google')).resolves.toMatchObject({
      error: { code: 'auth_unknown' },
    });
    expect(store.has(PENDING_SIGN_IN_KEY)).toBe(false);
  });
});

describe('web-oauth.web: complete', () => {
  function remember(provider: 'google' | 'apple', flowId: string | null = 'flow-1') {
    store.set(PENDING_SIGN_IN_KEY, JSON.stringify({ provider, flowId }));
  }

  it('exchanges the code with the flow id and forgets the pending sign-in', async () => {
    remember('apple');
    const result = await WebOAuth.completeWebSignIn(`${ORIGIN}/auth-callback?code=c1`);
    expect(result).toEqual({ ok: true, value: { userId: 'uid-1', provider: 'apple' } });
    expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledWith('c1', { flowId: 'flow-1' });
    expect(store.has(PENDING_SIGN_IN_KEY)).toBe(false);
  });

  it('prefers the flow id of the callback URL', async () => {
    remember('google');
    await WebOAuth.completeWebSignIn(`${ORIGIN}/auth-callback?code=c1&sb_flow_id=flow-url`);
    expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledWith('c1', { flowId: 'flow-url' });
  });

  it('exchanges without a flow id when none is known', async () => {
    await WebOAuth.completeWebSignIn(`${ORIGIN}/auth-callback?code=c1`);
    expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledWith('c1', undefined);
  });

  it('exchanges the same URL only once', async () => {
    const url = `${ORIGIN}/auth-callback?code=c1`;
    const [a, b] = await Promise.all([WebOAuth.completeWebSignIn(url), WebOAuth.completeWebSignIn(url)]);
    expect(a).toBe(b);
    expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  });

  it('is cancelled silently when the provider reports access_denied', async () => {
    remember('google');
    const result = await WebOAuth.completeWebSignIn(
      `${ORIGIN}/auth-callback?error=access_denied&error_description=x`,
    );
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_cancelled', provider: 'google' } });
    expect(mockAuth.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(store.has(PENDING_SIGN_IN_KEY)).toBe(false);
  });

  it('is cancelled when the callback has neither code nor error', async () => {
    const result = await WebOAuth.completeWebSignIn(`${ORIGIN}/auth-callback`);
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_cancelled' } });
  });

  it('returns auth_unknown for other callback errors, keeping the provider', async () => {
    remember('apple');
    const result = await WebOAuth.completeWebSignIn(`${ORIGIN}/auth-callback?error=server_error`);
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_unknown', provider: 'apple' } });
  });

  it('returns auth_network with the provider when the exchange cannot reach Supabase', async () => {
    remember('apple');
    mockAuth.exchangeCodeForSession.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: new AuthRetryableFetchError('offline', 0),
    });
    const result = await WebOAuth.completeWebSignIn(`${ORIGIN}/auth-callback?code=c1`);
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_network', provider: 'apple' } });
    expect(store.has(PENDING_SIGN_IN_KEY)).toBe(true);
  });

  it('returns auth_unknown when Supabase rejects the code', async () => {
    remember('google');
    mockAuth.exchangeCodeForSession.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: new AuthApiError('invalid', 400, 'flow_state_not_found'),
    });
    const result = await WebOAuth.completeWebSignIn(`${ORIGIN}/auth-callback?code=old`);
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_unknown', provider: 'google' } });
  });

  it('signs in with the existing session when a reloaded callback reuses a spent code', async () => {
    mockAuth.exchangeCodeForSession.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: new AuthApiError('invalid', 400, 'flow_state_not_found'),
    });
    mockAuth.getSession.mockResolvedValueOnce({
      data: { session: { user: { id: 'uid-1' } } },
      error: null,
    });
    const result = await WebOAuth.completeWebSignIn(`${ORIGIN}/auth-callback?code=used`);
    expect(result).toEqual({ ok: true, value: { userId: 'uid-1', provider: null } });
  });

  it('never throws', async () => {
    mockAuth.exchangeCodeForSession.mockRejectedValueOnce(new Error('boom'));
    mockAuth.getSession.mockRejectedValueOnce(new Error('boom'));
    store.set(PENDING_SIGN_IN_KEY, '{not json');
    const result = await WebOAuth.completeWebSignIn(`${ORIGIN}/auth-callback?code=c1`);
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_unknown', provider: null } });
  });

  it('prefers the provider in the callback URL over sessionStorage', async () => {
    remember('google');
    mockAuth.exchangeCodeForSession.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: new AuthRetryableFetchError('offline', 0),
    });
    const result = await WebOAuth.completeWebSignIn(`${ORIGIN}/auth-callback?provider=apple&code=c1`);
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_network', provider: 'apple' } });
  });

  it('knows the provider from the URL without sessionStorage, ignoring unknown values', async () => {
    const failing = { data: { user: null, session: null }, error: new AuthApiError('x', 400, 'x') };
    mockAuth.exchangeCodeForSession.mockResolvedValueOnce(failing).mockResolvedValueOnce(failing);
    await expect(
      WebOAuth.completeWebSignIn(`${ORIGIN}/auth-callback?provider=apple&code=c1`),
    ).resolves.toMatchObject({ error: { provider: 'apple' } });
    await expect(
      WebOAuth.completeWebSignIn(`${ORIGIN}/auth-callback?provider=evil&code=c2`),
    ).resolves.toMatchObject({ error: { provider: null } });
  });

  it('returns auth_not_configured without Supabase', async () => {
    mockConfigured = false;
    const result = await WebOAuth.completeWebSignIn(`${ORIGIN}/auth-callback?code=c1`);
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_not_configured' } });
  });
});
