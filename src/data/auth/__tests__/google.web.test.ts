import type * as NativeGoogle from '../google';
import * as WebGoogle from '../google.web';

const mockAuth = { signOut: jest.fn(), signInWithIdToken: jest.fn() };
let mockConfigured = true;

jest.mock('../../supabase/client', () => ({
  getSupabase: () => (mockConfigured ? { auth: mockAuth } : null),
  isSupabaseConfigured: () => mockConfigured,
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

  it('is not supported on the web yet', () => {
    expect(WebGoogle.isGoogleSignInSupported()).toBe(false);
  });

  it('is configured when Supabase is', () => {
    expect(WebGoogle.isGoogleSignInConfigured()).toBe(true);
    mockConfigured = false;
    expect(WebGoogle.isGoogleSignInConfigured()).toBe(false);
  });

  it('never signs in nor calls Supabase', async () => {
    const result = await WebGoogle.signInWithGoogle();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_not_configured' } });
    expect(mockAuth.signInWithIdToken).not.toHaveBeenCalled();
  });

  it('signs out of Supabase locally', async () => {
    await expect(WebGoogle.signOut()).resolves.toEqual({ ok: true, value: undefined });
    expect(mockAuth.signOut).toHaveBeenCalledWith({ scope: 'local' });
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
