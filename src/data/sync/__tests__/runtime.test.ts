// The app-wide wiring of the upload engine: account_deleted deletes the local database and signs
// out; app_config can mark the app outdated.
import { reportAccountDeleted, getSyncFlags, resetSyncFlags } from '../status';

const mockCalls: string[] = [];
const mockConfig: { min: number | null } = { min: null };

jest.mock('../../auth/google', () => ({
  signOut: async () => {
    mockCalls.push('signOut');
    return { ok: true, value: undefined };
  },
}));

jest.mock('../../db/session-database', () => ({
  deleteSessionDatabase: async (userId: string) => {
    mockCalls.push(`delete:${userId}`);
  },
  getDatabaseState: () => ({ userId: 'u-1', mode: 'online', onlineReason: 'unsupported_browser' }),
  getSyncTarget: () => null,
  subscribeDatabaseState: () => () => {},
}));

jest.mock('../app-config', () => ({
  isAppOutdated: async () => (mockConfig.min === null ? null : 1 < mockConfig.min),
}));

// eslint-disable-next-line import/first -- after the mocks
import { startSync } from '../runtime';

async function settle() {
  for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  mockCalls.length = 0;
  mockConfig.min = null;
  resetSyncFlags();
});

describe('startSync', () => {
  it('deletes the local database and then signs out when the account was deleted', async () => {
    const stop = startSync();
    try {
      reportAccountDeleted('u-1');
      reportAccountDeleted('u-1');
      await settle();
      expect(mockCalls).toEqual(['delete:u-1', 'signOut']);
    } finally {
      stop();
    }
    reportAccountDeleted('u-1');
    await settle();
    expect(mockCalls).toEqual(['delete:u-1', 'signOut']);
  });

  it('marks the app outdated when app_config asks for a newer version', async () => {
    mockConfig.min = 2;
    const stop = startSync();
    try {
      await settle();
      expect(getSyncFlags().appOutdated).toBe(true);
    } finally {
      stop();
    }
  });

  it('leaves the app as it is when app_config cannot be read', async () => {
    const stop = startSync();
    try {
      await settle();
      expect(getSyncFlags().appOutdated).toBe(false);
    } finally {
      stop();
    }
  });
});
