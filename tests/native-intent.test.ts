import { redirectSystemPath } from '../app/+native-intent';

describe('redirectSystemPath', () => {
  it.each([
    'library://auth-callback?code=abc&sb_flow_id=xyz',
    'library://auth-callback#error=access_denied',
    'library://auth-callback',
    '/auth-callback?code=abc',
    'auth-callback?code=abc',
  ])('sends the Apple callback %s to the root', (path) => {
    expect(redirectSystemPath({ path, initial: false })).toBe('/');
  });

  it.each(['/', '/sign-in', 'library://sign-in', '/auth-callbacks'])('leaves %s alone', (path) => {
    expect(redirectSystemPath({ path, initial: true })).toBe(path);
  });
});
