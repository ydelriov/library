import type * as NativeGoogle from '../google';
import * as WebGoogle from '../google.web';

const mockAuth = { signOut: jest.fn(), signInWithIdToken: jest.fn() };
const mockStartWebSignIn = jest.fn();
let mockConfigured = true;

const mockCloseSessionDatabase = jest.fn(async () => {});

jest.mock('../../db/session-database', () => ({
  closeSessionDatabase: () => mockCloseSessionDatabase(),
}));

jest.mock('../../supabase/client', () => ({
  getSupabase: () => (mockConfigured ? { auth: mockAuth } : null),
  isSupabaseConfigured: () => mockConfigured,
}));

jest.mock('../web-oauth.web', () => ({
  startWebSignIn: (...args: unknown[]) => mockStartWebSignIn(...args),
}));

// The web variant must stay a drop-in replacement for the native module (checked by tsc).
const sameInterface: Pick<
  typeof NativeGoogle,
  'isGoogleSignInConfigured' | 'isGoogleSignInSupported' | 'signInWithGoogle' | 'signOut'
> = WebGoogle;

beforeEach(() => {
  mockConfigured = true;
  jest.clearAllMocks();
  mockAuth.signOut.mockResolvedValue({ error: null });
});

describe('google.web', () => {
  it('exports the same functions as the native module', () => {
    expect(Object.keys(sameInterface).sort()).toEqual(
      ['isGoogleSignInConfigured', 'isGoogleSignInSupported', 'signInWithGoogle', 'signOut'].sort(),
    );
  });

  it('is supported on the web', () => {
    expect(WebGoogle.isGoogleSignInSupported()).toBe(true);
  });

  it('is configured when Supabase is', () => {
    expect(WebGoogle.isGoogleSignInConfigured()).toBe(true);
    mockConfigured = false;
    expect(WebGoogle.isGoogleSignInConfigured()).toBe(false);
  });

  it('starts the web OAuth redirect, never the native SDK flow', async () => {
    mockStartWebSignIn.mockResolvedValueOnce({ ok: false, error: { code: 'auth_cancelled' } });
    const result = await WebGoogle.signInWithGoogle();
    expect(mockStartWebSignIn).toHaveBeenCalledWith('google');
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_cancelled' } });
    expect(mockAuth.signInWithIdToken).not.toHaveBeenCalled();
  });

  it('signs out of Supabase locally', async () => {
    await expect(WebGoogle.signOut()).resolves.toEqual({ ok: true, value: undefined });
    expect(mockAuth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    // The Reader's local database is closed (and the tab lock freed) before the session goes.
    expect(mockCloseSessionDatabase).toHaveBeenCalledTimes(1);
    expect(mockCloseSessionDatabase.mock.invocationCallOrder[0]).toBeLessThan(
      mockAuth.signOut.mock.invocationCallOrder[0],
    );
  });

  it('reports auth_unknown when signing out throws', async () => {
    mockAuth.signOut.mockRejectedValueOnce(new Error('boom'));
    await expect(WebGoogle.signOut()).resolves.toMatchObject({
      ok: false,
      error: { code: 'auth_unknown' },
    });
  });

  it('signs out without Supabase configuration', async () => {
    mockConfigured = false;
    await expect(WebGoogle.signOut()).resolves.toEqual({ ok: true, value: undefined });
  });
});
