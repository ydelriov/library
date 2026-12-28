import { AuthApiError, AuthRetryableFetchError, FunctionsHttpError } from '@supabase/supabase-js';

import type * as AppleModule from '../apple';

let mockOS: string = 'ios';
jest.mock('react-native', () => ({
  Platform: {
    get OS() {
      return mockOS;
    },
  },
}));

const mockApple = {
  isAvailableAsync: jest.fn(),
  signInAsync: jest.fn(),
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
};
jest.mock('expo-apple-authentication', () => mockApple);

const RAW_NONCE = '01'.repeat(32);
const mockCrypto = {
  getRandomBytes: jest.fn(() => new Uint8Array(32).fill(1)),
  digestStringAsync: jest.fn(() => Promise.resolve('hashed-nonce')),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
};
jest.mock('expo-crypto', () => mockCrypto);

const mockWebBrowser = { openAuthSessionAsync: jest.fn() };
jest.mock('expo-web-browser', () => mockWebBrowser);

const mockAuth = {
  signInWithIdToken: jest.fn(),
  signInWithOAuth: jest.fn(),
  exchangeCodeForSession: jest.fn(),
};
const mockFunctions = { invoke: jest.fn() };
let mockConfigured = true;

jest.mock('../../supabase/client', () => ({
  getSupabase: () => (mockConfigured ? { auth: mockAuth, functions: mockFunctions } : null),
  isSupabaseConfigured: () => mockConfigured,
}));

const OAUTH_URL = 'https://abc.supabase.co/auth/v1/authorize?provider=apple';
const CALLBACK = 'library://auth-callback';

let signInWithApple: typeof AppleModule.signInWithApple;
let isAppleSignInAvailable: typeof AppleModule.isAppleSignInAvailable;
let sendAuthorizationCode: typeof AppleModule.sendAuthorizationCode;
let warn: jest.SpyInstance;

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh module instance per test
    ({ signInWithApple, isAppleSignInAvailable, sendAuthorizationCode } = require(
      '../apple',
    ) as typeof AppleModule);
  });
  jest.clearAllMocks();
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  mockOS = 'ios';
  mockConfigured = true;

  mockApple.isAvailableAsync.mockResolvedValue(true);
  mockApple.signInAsync.mockResolvedValue({
    user: 'apple-user',
    identityToken: 'apple-identity-token',
    authorizationCode: 'apple-auth-code',
    email: null,
    fullName: null,
    state: null,
    realUserStatus: 1,
  });
  mockAuth.signInWithIdToken.mockResolvedValue({
    data: { user: { id: 'uid-1' }, session: {} },
    error: null,
  });
  mockAuth.signInWithOAuth.mockResolvedValue({
    data: { provider: 'apple', url: OAUTH_URL, flowId: 'flow-from-call' },
    error: null,
  });
  mockWebBrowser.openAuthSessionAsync.mockResolvedValue({
    type: 'success',
    url: `${CALLBACK}?code=pkce-code&sb_flow_id=flow-from-url`,
  });
  mockAuth.exchangeCodeForSession.mockResolvedValue({
    data: { user: { id: 'uid-2' }, session: {} },
    error: null,
  });
  mockFunctions.invoke.mockResolvedValue({ data: null, error: null });
});

afterEach(() => {
  warn.mockRestore();
});

describe('isAppleSignInAvailable', () => {
  it('asks the system on iOS', async () => {
    mockApple.isAvailableAsync.mockResolvedValueOnce(false);
    expect(await isAppleSignInAvailable()).toBe(false);
    expect(await isAppleSignInAvailable()).toBe(true);
  });

  it('is false on iOS when the check throws', async () => {
    mockApple.isAvailableAsync.mockRejectedValueOnce(new Error('boom'));
    expect(await isAppleSignInAvailable()).toBe(false);
  });

  it('is always true on Android (web flow)', async () => {
    mockOS = 'android';
    expect(await isAppleSignInAvailable()).toBe(true);
    expect(mockApple.isAvailableAsync).not.toHaveBeenCalled();
  });

  it('is false on web', async () => {
    mockOS = 'web';
    expect(await isAppleSignInAvailable()).toBe(false);
  });
});

describe('signInWithApple on iOS', () => {
  it('sends the hashed nonce to Apple and the raw nonce to Supabase', async () => {
    const result = await signInWithApple();
    expect(result).toEqual({ ok: true, value: { userId: 'uid-1' } });
    expect(mockCrypto.digestStringAsync).toHaveBeenCalledWith('SHA-256', RAW_NONCE);
    expect(mockApple.signInAsync).toHaveBeenCalledWith({
      requestedScopes: [mockApple.AppleAuthenticationScope.EMAIL],
      nonce: 'hashed-nonce',
    });
    expect(mockAuth.signInWithIdToken).toHaveBeenCalledWith({
      provider: 'apple',
      token: 'apple-identity-token',
      nonce: RAW_NONCE,
    });
  });

  it('then sends the authorizationCode to apple-token-exchange', async () => {
    await signInWithApple();
    expect(mockFunctions.invoke).toHaveBeenCalledWith('apple-token-exchange', {
      body: { authorizationCode: 'apple-auth-code' },
    });
    // Only after the session exists.
    expect(mockAuth.signInWithIdToken.mock.invocationCallOrder[0]).toBeLessThan(
      mockFunctions.invoke.mock.invocationCallOrder[0],
    );
  });

  it('keeps the session when the exchange fails, and logs no PII', async () => {
    const response = new Response(null, { status: 502 });
    mockFunctions.invoke.mockResolvedValueOnce({
      data: null,
      error: new FunctionsHttpError(response),
    });
    const result = await signInWithApple();
    expect(result.ok).toBe(true);
    await flush();
    expect(warn).toHaveBeenCalledWith(
      '[auth] apple-token-exchange failed',
      expect.objectContaining({ status: 502 }),
    );
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).not.toContain('apple-auth-code');
    expect(logged).not.toContain('apple-identity-token');
    expect(logged).not.toContain('uid-1');
  });

  it('does not wait for the exchange', async () => {
    mockFunctions.invoke.mockReturnValueOnce(new Promise(() => {}));
    const result = await signInWithApple();
    expect(result.ok).toBe(true);
  });

  it('keeps the session when invoking the function throws', async () => {
    mockFunctions.invoke.mockRejectedValueOnce(new TypeError('Network request failed'));
    const result = await signInWithApple();
    expect(result.ok).toBe(true);
    await flush();
    expect(warn).toHaveBeenCalled();
  });

  it('skips the exchange when Apple returns no authorizationCode', async () => {
    mockApple.signInAsync.mockResolvedValueOnce({
      user: 'apple-user',
      identityToken: 'apple-identity-token',
      authorizationCode: null,
    });
    const result = await signInWithApple();
    expect(result.ok).toBe(true);
    expect(mockFunctions.invoke).not.toHaveBeenCalled();
  });

  it('returns auth_cancelled silently when the Reader closes the Apple sheet', async () => {
    mockApple.signInAsync.mockRejectedValueOnce(
      Object.assign(new Error('canceled'), { code: 'ERR_REQUEST_CANCELED' }),
    );
    const result = await signInWithApple();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_cancelled' } });
    expect(mockAuth.signInWithIdToken).not.toHaveBeenCalled();
    expect(mockFunctions.invoke).not.toHaveBeenCalled();
  });

  it('returns auth_unknown for other Apple failures', async () => {
    mockApple.signInAsync.mockRejectedValueOnce(
      Object.assign(new Error('failed'), { code: 'ERR_REQUEST_FAILED' }),
    );
    const result = await signInWithApple();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_unknown' } });
  });

  it('returns auth_unknown when Apple returns no identityToken', async () => {
    mockApple.signInAsync.mockResolvedValueOnce({ identityToken: null, authorizationCode: 'c' });
    const result = await signInWithApple();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_unknown' } });
    expect(mockAuth.signInWithIdToken).not.toHaveBeenCalled();
  });

  it('returns auth_network when Supabase cannot be reached', async () => {
    mockAuth.signInWithIdToken.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: new AuthRetryableFetchError('Failed to fetch', 0),
    });
    const result = await signInWithApple();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_network' } });
    expect(mockFunctions.invoke).not.toHaveBeenCalled();
  });

  it('returns auth_unknown when Supabase rejects the token', async () => {
    mockAuth.signInWithIdToken.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: new AuthApiError('bad nonce', 400, 'bad_jwt'),
    });
    const result = await signInWithApple();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_unknown' } });
  });

  it('makes a single call on a double tap', async () => {
    const [first, second] = await Promise.all([signInWithApple(), signInWithApple()]);
    expect(first.ok).toBe(true);
    expect(second).toMatchObject({ ok: false, error: { code: 'auth_in_progress' } });
    expect(mockApple.signInAsync).toHaveBeenCalledTimes(1);
    expect((await signInWithApple()).ok).toBe(true);
  });

  it('returns auth_not_configured without calling Apple when Supabase is missing', async () => {
    mockConfigured = false;
    const result = await signInWithApple();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_not_configured' } });
    expect(mockApple.signInAsync).not.toHaveBeenCalled();
  });
});

describe('signInWithApple on Android', () => {
  beforeEach(() => {
    mockOS = 'android';
  });

  it('opens Apple in the browser and exchanges the returned code', async () => {
    const result = await signInWithApple();
    expect(result).toEqual({ ok: true, value: { userId: 'uid-2' } });
    expect(mockAuth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'apple',
      options: { redirectTo: CALLBACK, skipBrowserRedirect: true },
    });
    expect(mockWebBrowser.openAuthSessionAsync).toHaveBeenCalledWith(OAUTH_URL, CALLBACK);
    expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledWith('pkce-code', {
      flowId: 'flow-from-url',
    });
    expect(mockApple.signInAsync).not.toHaveBeenCalled();
    // The authorizationCode exchange is iOS only.
    expect(mockFunctions.invoke).not.toHaveBeenCalled();
  });

  it('falls back to the flow id of the call when the callback has none', async () => {
    mockWebBrowser.openAuthSessionAsync.mockResolvedValueOnce({
      type: 'success',
      url: `${CALLBACK}?code=pkce-code`,
    });
    await signInWithApple();
    expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledWith('pkce-code', {
      flowId: 'flow-from-call',
    });
  });

  it.each(['cancel', 'dismiss'])('returns auth_cancelled when the browser ends with %s', async (type) => {
    mockWebBrowser.openAuthSessionAsync.mockResolvedValueOnce({ type });
    const result = await signInWithApple();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_cancelled' } });
    expect(mockAuth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('returns auth_cancelled when Apple reports access_denied', async () => {
    mockWebBrowser.openAuthSessionAsync.mockResolvedValueOnce({
      type: 'success',
      url: `${CALLBACK}#error=access_denied&error_description=user+cancelled`,
    });
    const result = await signInWithApple();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_cancelled' } });
  });

  it('returns auth_unknown for other callback errors or a missing code', async () => {
    mockWebBrowser.openAuthSessionAsync.mockResolvedValueOnce({
      type: 'success',
      url: `${CALLBACK}?error=server_error`,
    });
    expect(await signInWithApple()).toMatchObject({ ok: false, error: { code: 'auth_unknown' } });

    mockWebBrowser.openAuthSessionAsync.mockResolvedValueOnce({ type: 'success', url: CALLBACK });
    expect(await signInWithApple()).toMatchObject({ ok: false, error: { code: 'auth_unknown' } });
    expect(mockAuth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('returns auth_network when the code exchange cannot reach Supabase', async () => {
    mockAuth.exchangeCodeForSession.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: new AuthRetryableFetchError('Failed to fetch', 0),
    });
    const result = await signInWithApple();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_network' } });
  });

  it('returns auth_unknown when opening the browser throws', async () => {
    mockWebBrowser.openAuthSessionAsync.mockRejectedValueOnce(new Error('no browser'));
    const result = await signInWithApple();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_unknown' } });
  });
});

describe('sendAuthorizationCode', () => {
  it('resolves even when the function rejects', async () => {
    mockFunctions.invoke.mockRejectedValueOnce(new Error('down'));
    const supabase = { functions: mockFunctions } as unknown as Parameters<
      typeof sendAuthorizationCode
    >[0];
    await expect(sendAuthorizationCode(supabase, 'code')).resolves.toBeUndefined();
  });
});
