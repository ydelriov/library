import type * as ClientModule from '../client';

const VALID_URL = 'https://abcdefgh.supabase.co';
const PUBLISHABLE = 'sb_publishable_test123';

function configuredWith(url: string | undefined, key: string | undefined): boolean {
  if (url === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL;
  else process.env.EXPO_PUBLIC_SUPABASE_URL = url;
  if (key === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  else process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = key;

  let result = false;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh module instance per case
    const client = require('../client') as typeof ClientModule;
    result = client.isSupabaseConfigured();
    // When configured, building the client must not throw.
    if (result) expect(client.getSupabase()).not.toBeNull();
    else expect(client.getSupabase()).toBeNull();
  });
  return result;
}

describe('isSupabaseConfigured', () => {
  it('accepts a publishable key with a valid URL', () => {
    expect(configuredWith(VALID_URL, PUBLISHABLE)).toBe(true);
  });

  it('rejects a legacy anon/service_role JWT key', () => {
    expect(configuredWith(VALID_URL, 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.sig')).toBe(false);
  });

  it('rejects a secret key', () => {
    expect(configuredWith(VALID_URL, 'sb_secret_test123')).toBe(false);
  });

  it('rejects a missing key', () => {
    expect(configuredWith(VALID_URL, undefined)).toBe(false);
  });

  it('rejects a missing URL', () => {
    expect(configuredWith(undefined, PUBLISHABLE)).toBe(false);
  });

  it.each(['abcdefgh.supabase.co', 'htps://abcdefgh.supabase.co', 'https://', 'https://exa mple.co'])(
    'rejects the malformed URL %s',
    (url) => {
      expect(configuredWith(url, PUBLISHABLE)).toBe(false);
    },
  );
});

describe('getSupabase', () => {
  beforeEach(() => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = VALID_URL;
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = PUBLISHABLE;
  });

  afterEach(() => {
    jest.dontMock('@supabase/supabase-js');
  });

  it('creates the client with the PKCE flow (Android Apple sign-in)', () => {
    const createClient = jest.fn(() => ({
      auth: { startAutoRefresh: jest.fn(), stopAutoRefresh: jest.fn() },
    }));
    jest.isolateModules(() => {
      jest.doMock('@supabase/supabase-js', () => ({ createClient }));
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh module instance
      (require('../client') as typeof ClientModule).getSupabase();
    });
    expect(createClient).toHaveBeenCalledWith(
      VALID_URL,
      PUBLISHABLE,
      expect.objectContaining({ auth: expect.objectContaining({ flowType: 'pkce' }) }),
    );
  });

  it('installs the crypto polyfill when the runtime lacks it', () => {
    const g = globalThis as { crypto?: unknown };
    const saved = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true, writable: true });
    try {
      jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh module instance
        require('../client');
      });
      const crypto = g.crypto as Partial<Crypto> | undefined;
      expect(typeof crypto?.getRandomValues).toBe('function');
      expect(typeof crypto?.subtle?.digest).toBe('function');
    } finally {
      if (saved) Object.defineProperty(globalThis, 'crypto', saved);
      else delete g.crypto;
    }
  });
});
