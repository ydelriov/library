import {
  AuthRetryableFetchError,
  FunctionsFetchError,
  FunctionsHttpError,
} from '@supabase/supabase-js';

import type * as ConsentModule from '../consent';

const USER = '11111111-1111-1111-1111-111111111111';

// The Reader's local database (src/data/db/session-database), as a map uid → profile.
const mockLocal = new Map<string, unknown>();
const mockQuery = {
  result: { data: null, error: null, status: 200 } as { data: unknown; error: unknown; status: number },
  calls: [] as { table: string; column: string; value: string }[],
  filters: [] as [string, unknown][],
  throws: null as unknown,
};
const mockAuth = { getSession: jest.fn() };
const mockFunctions = { invoke: jest.fn() };
let mockConfigured = true;

jest.mock('../../supabase/client', () => ({
  getSupabase: () =>
    mockConfigured
      ? {
          auth: mockAuth,
          functions: mockFunctions,
          from: (table: string) => ({
            select: () => ({
              eq: (column: string, value: string) => {
                mockQuery.calls.push({ table, column, value });
                return {
                  is: (filterColumn: string, filterValue: unknown) => {
                    mockQuery.filters.push([filterColumn, filterValue]);
                    return {
                      abortSignal: () => ({
                        maybeSingle: () =>
                          mockQuery.throws
                            ? Promise.reject(mockQuery.throws)
                            : Promise.resolve(mockQuery.result),
                      }),
                    };
                  },
                };
              },
            }),
          }),
        }
      : null,
}));

jest.mock('../../db/session-database', () => ({
  readLocalProfile: async (userId: string) => mockLocal.get(userId) ?? null,
  storeProfile: async (profile: { id: string }) => {
    mockLocal.set(profile.id, profile);
  },
}));

const REMOTE_ROW = {
  id: USER,
  country: 'CO',
  created_at: '2026-12-29T10:00:00.000Z',
  client_updated_at: '2026-12-29T10:00:00.000Z',
  field_clock: {},
  server_seq: 1,
  deleted_at: null,
};

const LOCAL_PROFILE = {
  id: USER,
  country: 'CO',
  createdAt: '2026-12-29T10:00:00.000Z',
  clientUpdatedAt: '2026-12-29T10:00:00.000Z',
  fieldClock: {},
  serverSeq: 1,
  deletedAt: null,
};

/** Lets the fire-and-forget work after acceptConsent finish. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

let consent: typeof ConsentModule;

beforeEach(() => {
  mockLocal.clear();
  mockQuery.result = { data: null, error: null, status: 200 };
  mockQuery.calls = [];
  mockQuery.filters = [];
  mockQuery.throws = null;
  mockConfigured = true;
  mockAuth.getSession.mockReset();
  mockAuth.getSession.mockResolvedValue({ data: { session: { user: { id: USER } } }, error: null });
  mockFunctions.invoke.mockReset();
  mockFunctions.invoke.mockResolvedValue({ data: null, error: null });
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh module instance per test
    consent = require('../consent') as typeof ConsentModule;
  });
});

describe('fetchOnboardingStatus', () => {
  it('is required when the Reader has no profile', async () => {
    expect(await consent.fetchOnboardingStatus(USER)).toEqual({ ok: true, value: 'required' });
    expect(mockQuery.calls).toEqual([{ table: 'profiles', column: 'id', value: USER }]);
    // A soft-deleted profile does not count.
    expect(mockQuery.filters).toEqual([['deleted_at', null]]);
    expect(mockLocal.size).toBe(0);
  });

  it('is done when the profile exists, and keeps it in the local database', async () => {
    mockQuery.result = { data: REMOTE_ROW, error: null, status: 200 };
    expect(await consent.fetchOnboardingStatus(USER)).toEqual({ ok: true, value: 'done' });
    expect(mockLocal.get(USER)).toEqual(LOCAL_PROFILE);

    // Next start, offline: answered from the device without asking Supabase.
    mockQuery.result = {
      data: null,
      error: { message: 'TypeError: Network request failed', code: '' },
      status: 0,
    };
    mockQuery.calls = [];
    expect(await consent.fetchOnboardingStatus(USER)).toEqual({ ok: true, value: 'done' });
    expect(mockQuery.calls).toEqual([]);
  });

  it('is done when the own row exists but is not a profile this app can keep', async () => {
    mockQuery.result = { data: { ...REMOTE_ROW, country: 'ZZ' }, error: null, status: 200 };
    expect(await consent.fetchOnboardingStatus(USER)).toEqual({ ok: true, value: 'done' });
    expect(mockLocal.size).toBe(0);
  });

  it('does not reuse another Reader’s profile', async () => {
    mockQuery.result = { data: REMOTE_ROW, error: null, status: 200 };
    await consent.fetchOnboardingStatus(USER);
    mockQuery.result = { data: null, error: null, status: 200 };
    expect(await consent.fetchOnboardingStatus('other-user')).toEqual({ ok: true, value: 'required' });
  });

  it('reports consent_network offline without a local profile', async () => {
    mockQuery.result = { data: null, error: { message: 'Failed to fetch' }, status: 0 };
    expect(await consent.fetchOnboardingStatus(USER)).toMatchObject({
      ok: false,
      error: { code: 'consent_network' },
    });
  });

  it('reports consent_network when Supabase cannot be reached', async () => {
    mockQuery.result = { data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 };
    const result = await consent.fetchOnboardingStatus(USER);
    expect(result).toMatchObject({ ok: false, error: { code: 'consent_network' } });
  });

  it('reports consent_unknown for a server error', async () => {
    mockQuery.result = { data: null, error: { message: 'permission denied', code: '42501' }, status: 403 };
    const result = await consent.fetchOnboardingStatus(USER);
    expect(result).toMatchObject({ ok: false, error: { code: 'consent_unknown' } });
  });

  it('reports consent_unknown for a 5xx without a PostgREST code', async () => {
    mockQuery.result = { data: null, error: { message: 'Bad Gateway' }, status: 502 };
    const result = await consent.fetchOnboardingStatus(USER);
    expect(result).toMatchObject({ ok: false, error: { code: 'consent_unknown' } });
  });

  it('reports consent_network when the query throws a fetch TypeError', async () => {
    mockQuery.throws = new TypeError('Network request failed');
    const result = await consent.fetchOnboardingStatus(USER);
    expect(result).toMatchObject({ ok: false, error: { code: 'consent_network' } });
  });

  it('reports consent_unknown without configuration', async () => {
    mockConfigured = false;
    const result = await consent.fetchOnboardingStatus(USER);
    expect(result).toMatchObject({ ok: false, error: { code: 'consent_unknown' } });
  });
});

describe('acceptConsent', () => {
  it('sends the country and the current policy version, notifies and keeps the profile', async () => {
    const listener = jest.fn();
    consent.onOnboarded(listener);
    // accept_consent created the profile.
    mockQuery.result = { data: REMOTE_ROW, error: null, status: 200 };
    expect(await consent.acceptConsent('CO')).toEqual({ ok: true, value: undefined });
    expect(mockFunctions.invoke).toHaveBeenCalledWith('accept-consent', {
      body: { country: 'CO', policyVersion: '2026-12-borrador' },
    });
    expect(listener).toHaveBeenCalledWith(USER);
    await flush();
    expect(mockLocal.get(USER)).toEqual(LOCAL_PROFILE);
    // Kept: the next start does not need Supabase.
    mockQuery.result = { data: null, error: { message: 'offline', code: '' }, status: 0 };
    expect(await consent.fetchOnboardingStatus(USER)).toEqual({ ok: true, value: 'done' });
  });

  it('notifies even when the profile cannot be brought right away', async () => {
    const listener = jest.fn();
    consent.onOnboarded(listener);
    mockQuery.result = { data: null, error: { message: 'offline' }, status: 0 };
    expect(await consent.acceptConsent('CO')).toEqual({ ok: true, value: undefined });
    expect(listener).toHaveBeenCalledWith(USER);
    await flush();
    expect(mockLocal.size).toBe(0);
  });

  it('returns consent_network without a connection, and registers nothing locally', async () => {
    const listener = jest.fn();
    consent.onOnboarded(listener);
    mockFunctions.invoke.mockResolvedValue({
      data: null,
      error: new FunctionsFetchError(new TypeError('Failed to fetch')),
    });
    const result = await consent.acceptConsent('CO');
    expect(result).toMatchObject({ ok: false, error: { code: 'consent_network' } });
    expect(listener).not.toHaveBeenCalled();
    expect(mockLocal.size).toBe(0);
  });

  it('returns consent_network when invoke itself throws', async () => {
    mockFunctions.invoke.mockRejectedValue(new TypeError('Network request failed'));
    const result = await consent.acceptConsent('CO');
    expect(result).toMatchObject({ ok: false, error: { code: 'consent_network' } });
  });

  it('returns consent_network when the session cannot be refreshed offline', async () => {
    mockAuth.getSession.mockResolvedValue({
      data: { session: null },
      error: new AuthRetryableFetchError('Failed to fetch', 0),
    });
    const result = await consent.acceptConsent('CO');
    expect(result).toMatchObject({ ok: false, error: { code: 'consent_network' } });
    expect(mockFunctions.invoke).not.toHaveBeenCalled();
  });

  it('returns consent_network when getSession throws a network failure', async () => {
    mockAuth.getSession.mockRejectedValueOnce(new AuthRetryableFetchError('Failed to fetch', 0));
    expect(await consent.acceptConsent('CO')).toMatchObject({
      ok: false,
      error: { code: 'consent_network' },
    });
    mockAuth.getSession.mockRejectedValueOnce(new TypeError('Network request failed'));
    expect(await consent.acceptConsent('CO')).toMatchObject({
      ok: false,
      error: { code: 'consent_network' },
    });
    mockAuth.getSession.mockRejectedValueOnce(new Error('storage broken'));
    expect(await consent.acceptConsent('CO')).toMatchObject({
      ok: false,
      error: { code: 'consent_unknown' },
    });
    expect(mockFunctions.invoke).not.toHaveBeenCalled();
  });

  it('returns consent_unknown when the function answers with an error', async () => {
    mockFunctions.invoke.mockResolvedValue({
      data: null,
      error: new FunctionsHttpError(new Response('{"error":"save_failed"}', { status: 500 })),
    });
    const result = await consent.acceptConsent('CO');
    expect(result).toMatchObject({ ok: false, error: { code: 'consent_unknown' } });
    expect(mockLocal.size).toBe(0);
  });

  it('returns consent_unknown without a session', async () => {
    mockAuth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    const result = await consent.acceptConsent('CO');
    expect(result).toMatchObject({ ok: false, error: { code: 'consent_unknown' } });
    expect(mockFunctions.invoke).not.toHaveBeenCalled();
  });

  it('rejects an unlisted country without calling the function', async () => {
    const result = await consent.acceptConsent('XX' as never);
    expect(result).toMatchObject({ ok: false, error: { code: 'consent_unknown' } });
    expect(mockFunctions.invoke).not.toHaveBeenCalled();
  });

  it('stops notifying after unsubscribing', async () => {
    const listener = jest.fn();
    const unsubscribe = consent.onOnboarded(listener);
    unsubscribe();
    await consent.acceptConsent('MX');
    expect(listener).not.toHaveBeenCalled();
  });
});
