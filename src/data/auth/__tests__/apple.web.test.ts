import type * as NativeApple from '../apple';
import * as WebApple from '../apple.web';

let mockConfigured = true;
const mockGetSupabase = jest.fn();
const mockStartWebSignIn = jest.fn();

jest.mock('../../supabase/client', () => ({
  getSupabase: () => mockGetSupabase(),
  isSupabaseConfigured: () => mockConfigured,
}));

jest.mock('../web-oauth.web', () => ({
  startWebSignIn: (...args: unknown[]) => mockStartWebSignIn(...args),
}));

// The web variant must stay a drop-in replacement for what the features use (checked by tsc).
const sameInterface: Pick<
  typeof NativeApple,
  'isAppleSignInConfigured' | 'isAppleSignInAvailable' | 'signInWithApple'
> = WebApple;

beforeEach(() => {
  mockConfigured = true;
  jest.clearAllMocks();
});

describe('apple.web', () => {
  it('exports the functions the features use', () => {
    expect(Object.keys(sameInterface).sort()).toEqual(
      ['isAppleSignInAvailable', 'isAppleSignInConfigured', 'signInWithApple'].sort(),
    );
  });

  it('is available on the web when Supabase is configured', async () => {
    await expect(WebApple.isAppleSignInAvailable()).resolves.toBe(true);
    mockConfigured = false;
    await expect(WebApple.isAppleSignInAvailable()).resolves.toBe(false);
  });

  it('is configured when Supabase is', () => {
    expect(WebApple.isAppleSignInConfigured()).toBe(true);
    mockConfigured = false;
    expect(WebApple.isAppleSignInConfigured()).toBe(false);
  });

  it('starts the web OAuth redirect and never calls apple-token-exchange', async () => {
    mockStartWebSignIn.mockResolvedValueOnce({ ok: false, error: { code: 'auth_network' } });
    const result = await WebApple.signInWithApple();
    expect(mockStartWebSignIn).toHaveBeenCalledWith('apple');
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_network' } });
    // Supabase (and so its functions) is only reached through web-oauth.web.
    expect(mockGetSupabase).not.toHaveBeenCalled();
  });
});
