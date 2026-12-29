import { readStoredUserId } from '../session';

const mockData = new Map<string, string>();

jest.mock('../../supabase/client', () => {
  const { createSecureStorage } = jest.requireActual('../../supabase/secure-storage');
  return {
    SESSION_STORAGE_KEY: 'sb-library-auth',
    sessionStorage: createSecureStorage({
      getItemAsync: async (key: string) => mockData.get(key) ?? null,
      setItemAsync: async (key: string, value: string) => {
        mockData.set(key, value);
      },
      deleteItemAsync: async (key: string) => {
        mockData.delete(key);
      },
    }),
  };
});

const KEY = 'sb-library-auth';

beforeEach(() => mockData.clear());

describe('readStoredUserId', () => {
  it('returns the user id of a stored session with a refresh token', async () => {
    mockData.set(KEY, JSON.stringify({ refresh_token: 'rt', user: { id: 'uid-1' } }));
    expect(await readStoredUserId()).toBe('uid-1');
  });

  it('reads a session stored in chunks', async () => {
    const { sessionStorage } = jest.requireMock('../../supabase/client');
    await sessionStorage.setItem(
      KEY,
      JSON.stringify({ refresh_token: 'rt', user: { id: 'uid-2', pad: 'x'.repeat(5000) } }),
    );
    expect(await readStoredUserId()).toBe('uid-2');
  });

  it('returns null without a stored entry', async () => {
    expect(await readStoredUserId()).toBeNull();
  });

  it('returns null without a refresh token', async () => {
    mockData.set(KEY, JSON.stringify({ user: { id: 'uid-1' } }));
    expect(await readStoredUserId()).toBeNull();
  });

  it('returns null with an empty refresh token', async () => {
    mockData.set(KEY, JSON.stringify({ refresh_token: '', user: { id: 'uid-1' } }));
    expect(await readStoredUserId()).toBeNull();
  });

  it('returns null for malformed JSON', async () => {
    mockData.set(KEY, '{not json');
    expect(await readStoredUserId()).toBeNull();
  });
});
