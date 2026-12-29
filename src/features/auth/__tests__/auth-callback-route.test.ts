import { callbackRoute } from '../auth-callback-route';

const okApple = { ok: true as const, provider: 'apple' as const };
const fail = (code: 'auth_network' | 'auth_unknown' | 'auth_cancelled' | 'auth_in_progress') => ({
  ok: false as const,
  code,
  provider: 'apple' as const,
});

describe('callbackRoute', () => {
  it('waits while the exchange runs', () => {
    expect(callbackRoute(null, 'signedOut', false)).toBeNull();
    expect(callbackRoute(null, 'signedIn', false)).toBeNull();
  });

  it('goes home once signed in', () => {
    expect(callbackRoute(okApple, 'signedIn', false)).toEqual({ pathname: '/' });
  });

  it('waits for the session after a successful exchange, then gives up after the timeout', () => {
    expect(callbackRoute(okApple, 'signedOut', false)).toBeNull();
    expect(callbackRoute(okApple, 'loading', false)).toBeNull();
    expect(callbackRoute(okApple, 'signedOut', true)).toEqual({
      pathname: '/sign-in',
      params: { error: 'auth_unknown', provider: 'apple' },
    });
  });

  it('goes home when signed in even if the exchange failed or never finished', () => {
    expect(callbackRoute(fail('auth_unknown'), 'signedIn', false)).toEqual({ pathname: '/' });
    expect(callbackRoute(null, 'signedIn', true)).toEqual({ pathname: '/' });
  });

  it('sends errors to sign-in with the code and provider', () => {
    expect(callbackRoute(fail('auth_network'), 'signedOut', false)).toEqual({
      pathname: '/sign-in',
      params: { error: 'auth_network', provider: 'apple' },
    });
    expect(
      callbackRoute({ ok: false, code: 'auth_unknown', provider: null }, 'signedOut', false),
    ).toEqual({ pathname: '/sign-in', params: { error: 'auth_unknown' } });
  });

  it('returns to sign-in silently when cancelled', () => {
    expect(callbackRoute(fail('auth_cancelled'), 'signedOut', false)).toEqual({ pathname: '/sign-in' });
    expect(callbackRoute(fail('auth_in_progress'), 'signedOut', false)).toEqual({
      pathname: '/sign-in',
    });
  });

  it('falls back to auth_unknown when nothing arrives before the timeout', () => {
    expect(callbackRoute(null, 'signedOut', true)).toEqual({
      pathname: '/sign-in',
      params: { error: 'auth_unknown' },
    });
  });
});
