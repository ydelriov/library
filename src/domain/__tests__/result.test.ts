import { appError, err, isAppErrorCode, ok, type Result } from '../result';

describe('Result', () => {
  it('ok wraps a value', () => {
    const result: Result<number> = ok(3);
    expect(result).toEqual({ ok: true, value: 3 });
  });

  it('err wraps an AppError', () => {
    const result: Result<number> = err(appError('auth_network'));
    expect(result).toEqual({ ok: false, error: { code: 'auth_network' } });
  });

  it('appError keeps the cause only when given', () => {
    const cause = new Error('boom');
    expect(appError('auth_unknown', cause)).toEqual({ code: 'auth_unknown', cause });
    expect(appError('auth_cancelled')).not.toHaveProperty('cause');
  });

  it('narrows on ok', () => {
    const result: Result<string> = Math.random() > 2 ? ok('x') : err(appError('auth_cancelled'));
    if (result.ok) {
      throw new Error('unexpected');
    }
    expect(result.error.code).toBe('auth_cancelled');
  });

  it('recognizes only known error codes', () => {
    expect(isAppErrorCode('auth_network')).toBe(true);
    expect(isAppErrorCode('auth_nope')).toBe(false);
    expect(isAppErrorCode('toString')).toBe(false);
    expect(isAppErrorCode(undefined)).toBe(false);
    expect(isAppErrorCode(['auth_network'])).toBe(false);
  });
});
