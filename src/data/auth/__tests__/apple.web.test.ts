import type * as NativeApple from '../apple';
import * as WebApple from '../apple.web';

let mockConfigured = true;
const mockGetSupabase = jest.fn();

jest.mock('../../supabase/client', () => ({
  getSupabase: () => mockGetSupabase(),
  isSupabaseConfigured: () => mockConfigured,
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

  it('is never available on the web yet', async () => {
    await expect(WebApple.isAppleSignInAvailable()).resolves.toBe(false);
  });

  it('is configured when Supabase is', () => {
    expect(WebApple.isAppleSignInConfigured()).toBe(true);
    mockConfigured = false;
    expect(WebApple.isAppleSignInConfigured()).toBe(false);
  });

  it('returns auth_not_configured without touching Supabase', async () => {
    const result = await WebApple.signInWithApple();
    expect(result).toMatchObject({ ok: false, error: { code: 'auth_not_configured' } });
    expect(mockGetSupabase).not.toHaveBeenCalled();
  });
});
