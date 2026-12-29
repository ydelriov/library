import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';

import {
  callbackParams,
  codeFromCallbackError,
  codeFromSupabaseError,
  readOAuthCallback,
} from '../oauth-callback';

describe('oauth-callback', () => {
  it('reads the query and the fragment', () => {
    const params = callbackParams('https://x.test/auth-callback?code=abc&sb_flow_id=f1#error=boom');
    expect(params.get('code')).toBe('abc');
    expect(params.get('sb_flow_id')).toBe('f1');
    expect(params.get('error')).toBe('boom');
  });

  it('decodes values and ignores malformed pairs', () => {
    const params = callbackParams('library://auth-callback?error_description=Hola+mundo%21&bad=%E0%A4%A');
    expect(params.get('error_description')).toBe('Hola mundo!');
    expect(params.has('bad')).toBe(false);
  });

  it('extracts code, error and flow id, treating empty values as missing', () => {
    expect(readOAuthCallback('https://x.test/auth-callback?code=c1&sb_flow_id=f1')).toEqual({
      code: 'c1',
      error: null,
      flowId: 'f1',
    });
    expect(readOAuthCallback('https://x.test/auth-callback?code=&error=&sb_flow_id=')).toEqual({
      code: null,
      error: null,
      flowId: null,
    });
    expect(readOAuthCallback('')).toEqual({ code: null, error: null, flowId: null });
  });

  it('treats backing out as cancelled and other callback errors as unknown', () => {
    expect(codeFromCallbackError('access_denied')).toBe('auth_cancelled');
    expect(codeFromCallbackError('user_cancelled_authorize')).toBe('auth_cancelled');
    expect(codeFromCallbackError('server_error')).toBe('auth_unknown');
  });

  it('maps only network failures to auth_network', () => {
    expect(codeFromSupabaseError(new AuthRetryableFetchError('offline', 0))).toBe('auth_network');
    expect(codeFromSupabaseError(new AuthApiError('bad code', 400, 'invalid_grant'))).toBe(
      'auth_unknown',
    );
    expect(codeFromSupabaseError(new Error('boom'))).toBe('auth_unknown');
  });
});
