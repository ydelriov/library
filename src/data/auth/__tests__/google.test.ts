import path from 'node:path';

import { statusCodes } from '@react-native-google-signin/google-signin';
import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';

import type * as GoogleModule from '../google';

// The package's jest setup replaces this native module with jest.fn() mocks. It is not in the
// package's exports map, so it is required by path.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { NativeModule } = require(
  path.join(
    path.dirname(require.resolve('@react-native-google-signin/google-signin/package.json')),
    'lib/module/spec/NativeGoogleSignin',
  ),
) as { NativeModule: Record<string, jest.Mock> };

const mockAuth = {
  signInWithIdToken: jest.fn(),
  signOut: jest.fn(),
};
let mockConfigured = true;

const mockCloseSessionDatabase = jest.fn(async () => {});

jest.mock('../../db/session-database', () => ({
  closeSessionDatabase: () => mockCloseSessionDatabase(),
}));

jest.mock('../../supabase/client', () => ({
  getSupabase: () => (mockConfigured ? { auth: mockAuth } : null),
  isSupabaseConfigured: () => mockConfigured,
}));

const ENV = {
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: 'web-client.apps.googleusercontent.com',
  EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: 'ios-client.apps.googleusercontent.com',
};

// Fresh module instance per test, so its configured/in-flight state never leaks between tests.
let signInWithGoogle: typeof GoogleModule.signInWithGoogle;
let signOut: typeof GoogleModule.signOut;

beforeEach(() => {
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh module instance per test
    ({ signInWithGoogle, signOut } = require('../google') as typeof GoogleModule);
  });
  Object.assign(process.env, ENV);
  mockConfigured = true;
  jest.clearAllMocks();
  mockAuth.signInWithIdToken.mockResolvedValue({
    data: { user: { id: 'uid-1' }, session: {} },
    error: null,
  });
  mockAuth.signOut.mockResolvedValue({ error: null });
});

describe('isGoogleSignInSupported', () => {
  it('is supported on iOS and Android', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- same module as the other tests
    const { isGoogleSignInSupported } = require('../google') as typeof GoogleModule;
    expect(isGoogleSignInSupported()).toBe(true);
  });
});

describe('signInWithGoogle', () => {
  it('exchanges the Google idToken for a Supabase session', async () => {
    const result = await signInWithGoogle();
    expect(result).toEqual({ ok: true, value: { userId: 'uid-1' } });
    expect(NativeModule.configure).toHaveBeenCalledWith(
      expect.objectContaining({ webClientId: ENV.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID }),
    );
    expect(mockAuth.signInWithIdToken).toHaveBeenCalledWith({
      provider: 'google',
      token: 'mockIdToken',
    });
  });

  it('returns auth_cancelled when the Reader closes the Google sheet', async () => {
    NativeModule.signIn.mockRejectedValueOnce(
      Object.assign(new Error('cancelled'), { code: statusCodes.SIGN_IN_CANCELLED }),
    );
    const result = await signInWithGoogle();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_cancelled' } });
    expect(mockAuth.signInWithIdToken).not.toHaveBeenCalled();
  });

  it('returns auth_network when Google fails offline', async () => {
    NativeModule.signIn.mockRejectedValueOnce(
      Object.assign(new Error('offline'), { code: '-1009' }),
    );
    const result = await signInWithGoogle();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_network' } });
  });

  it('returns auth_network when Supabase cannot be reached', async () => {
    mockAuth.signInWithIdToken.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: new AuthRetryableFetchError('Failed to fetch', 0),
    });
    const result = await signInWithGoogle();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_network' } });
  });

  it('returns auth_unknown when Supabase rejects the token', async () => {
    mockAuth.signInWithIdToken.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: new AuthApiError('bad token', 400, 'bad_jwt'),
    });
    const result = await signInWithGoogle();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_unknown' } });
  });

  it('makes a single call on a double tap', async () => {
    const [first, second] = await Promise.all([signInWithGoogle(), signInWithGoogle()]);
    expect(first.ok).toBe(true);
    expect(second).toMatchObject({ ok: false, error: { code: 'auth_in_progress' } });
    expect(NativeModule.signIn).toHaveBeenCalledTimes(1);
    // The guard is released afterwards.
    expect((await signInWithGoogle()).ok).toBe(true);
  });

  it('maps IN_PROGRESS from the native module to auth_in_progress', async () => {
    NativeModule.signIn.mockRejectedValueOnce(
      Object.assign(new Error('busy'), { code: statusCodes.IN_PROGRESS }),
    );
    const result = await signInWithGoogle();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_in_progress' } });
  });

  it('returns auth_play_services when Google Play Services are missing', async () => {
    NativeModule.signIn.mockRejectedValueOnce(
      Object.assign(new Error('no play services'), {
        code: statusCodes.PLAY_SERVICES_NOT_AVAILABLE,
      }),
    );
    const result = await signInWithGoogle();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_play_services' } });
  });

  it('returns auth_not_configured without calling Google when variables are missing', async () => {
    delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
    const result = await signInWithGoogle();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_not_configured' } });
    expect(NativeModule.signIn).not.toHaveBeenCalled();
  });

  it('returns auth_not_configured when Supabase is not configured', async () => {
    mockConfigured = false;
    const result = await signInWithGoogle();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_not_configured' } });
    expect(NativeModule.signIn).not.toHaveBeenCalled();
  });
});

describe('signOut', () => {
  it('signs out of Supabase (this device) and Google', async () => {
    await signInWithGoogle();
    const result = await signOut();
    expect(result).toEqual({ ok: true, value: undefined });
    expect(mockAuth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(NativeModule.signOut).toHaveBeenCalled();
    // The Reader's local database is closed before the session goes.
    expect(mockCloseSessionDatabase).toHaveBeenCalledTimes(1);
    expect(mockCloseSessionDatabase.mock.invocationCallOrder[0]).toBeLessThan(
      mockAuth.signOut.mock.invocationCallOrder[0],
    );
  });

  it('still succeeds when the server cannot be reached', async () => {
    mockAuth.signOut.mockResolvedValueOnce({
      error: new AuthRetryableFetchError('Failed to fetch', 0),
    });
    const result = await signOut();
    expect(result.ok).toBe(true);
    expect(NativeModule.signOut).toHaveBeenCalledTimes(1);
  });

  it('signs out of Google after a cold start (no sign-in in this process)', async () => {
    const result = await signOut();
    expect(result.ok).toBe(true);
    expect(NativeModule.configure).toHaveBeenCalledWith(
      expect.objectContaining({ webClientId: ENV.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID }),
    );
    expect(NativeModule.signOut).toHaveBeenCalledTimes(1);
  });

  it('skips Google when it is not configured', async () => {
    delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
    const result = await signOut();
    expect(result.ok).toBe(true);
    expect(mockAuth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(NativeModule.signOut).not.toHaveBeenCalled();
  });

  it('ignores a Google sign-out failure', async () => {
    NativeModule.signOut.mockRejectedValueOnce(new Error('google down'));
    const result = await signOut();
    expect(result.ok).toBe(true);
    expect(NativeModule.signOut).toHaveBeenCalledTimes(1);
  });

  it('returns auth_unknown when removing the local session throws', async () => {
    mockAuth.signOut.mockRejectedValueOnce(new Error('keychain locked'));
    const result = await signOut();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_unknown' } });
    expect(NativeModule.signOut).toHaveBeenCalledTimes(1);
  });
});
