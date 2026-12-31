// The app-wide wiring of the upload engine: its triggers (database opened, app back to the
// foreground), the app_config check, and account_deleted (delete the local database, sign out).
import { AppState } from 'react-native';

import { openNodeDatabase, type NodeTestDatabase } from '../../db/__tests__/node-database';
import { migrate } from '../../db/migrate';
import { enqueueWrite } from '../../db/write-queue';
import { getSyncFlags, reportAccountDeleted, resetSyncFlags } from '../status';

const mockCalls: string[] = [];
const mockConfig: { min: number | null; checks: number } = { min: null, checks: 0 };
const mockDb: {
  state: { userId: string | null; mode: string; onlineReason: null };
  target: { db: NodeTestDatabase; userId: string } | null;
  listeners: Set<() => void>;
  deleteFails: boolean;
} = { state: { userId: null, mode: 'closed', onlineReason: null }, target: null, listeners: new Set(), deleteFails: false };
const mockPush: { offline: boolean; batches: unknown[][] } = { offline: false, batches: [] };

jest.mock('../../auth/google', () => ({
  signOut: async () => {
    mockCalls.push('signOut');
    return { ok: true, value: undefined };
  },
}));

jest.mock('../../db/session-database', () => ({
  deleteSessionDatabase: async (userId: string) => {
    mockCalls.push(`delete:${userId}`);
    if (mockDb.deleteFails) throw new Error('disk');
  },
  getDatabaseState: () => mockDb.state,
  getSyncTarget: () => mockDb.target,
  subscribeDatabaseState: (listener: () => void) => {
    mockDb.listeners.add(listener);
    return () => mockDb.listeners.delete(listener);
  },
}));

jest.mock('../app-config', () => ({
  isAppOutdated: async () => {
    mockConfig.checks += 1;
    return mockConfig.min === null ? null : 1 < mockConfig.min;
  },
}));

jest.mock('../push', () => ({
  pushBatch: async (entries: { seq: number }[]) => {
    if (mockPush.offline) return { ok: false, error: { code: 'sync_network' } };
    mockPush.batches.push(entries);
    return { ok: true, value: { kind: 'results', results: entries.map((entry) => ({ seq: entry.seq, status: 'applied' })) } };
  },
}));

const mockPull: {
  cursor: number | null;
  /** The `lists` cursor on the device; undefined: the same as `cursor`. */
  listsCursor: number | null | undefined;
  fails: boolean;
  listsFails: string | null;
  calls: number;
  listCalls: number;
} = {
  cursor: null,
  listsCursor: undefined,
  fails: false,
  listsFails: null,
  calls: 0,
  listCalls: 0,
};

jest.mock('../pull', () => ({
  pullUserBooks: async (options: { onCursorRead?: (cursor: number | null) => void }) => {
    mockPull.calls += 1;
    options.onCursorRead?.(mockPull.cursor);
    return mockPull.fails
      ? { ok: false, error: { code: 'sync_network' } }
      : { ok: true, value: { pulled: 0, skipped: 0 } };
  },
  // Historia 3.2: the Listas come down after the Biblioteca.
  pullLists: async () => {
    mockPull.listCalls += 1;
    return mockPull.listsFails
      ? { ok: false, error: { code: mockPull.listsFails } }
      : { ok: true, value: { pulled: 0, skipped: 0 } };
  },
  LISTS_CURSOR: 'lists',
  readCursor: async () => (mockPull.listsCursor === undefined ? mockPull.cursor : mockPull.listsCursor),
}));

// eslint-disable-next-line import/first -- after the mocks
import { retrySync, startSync } from '../runtime';

const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

async function settle(ms = 0) {
  for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, ms / 5));
}

function openDatabase(db: NodeTestDatabase, userId = USER) {
  mockDb.state = { userId, mode: 'local', onlineReason: null };
  mockDb.target = { db, userId };
  for (const listener of [...mockDb.listeners]) listener();
}

async function pendingDatabase(): Promise<NodeTestDatabase> {
  const db = openNodeDatabase();
  await migrate(db);
  await enqueueWrite(db, (tx) =>
    tx.writeRow({
      table: 'user_books',
      id: 'row-1',
      op: 'upsert',
      insert: { user_id: USER, book_id: 'book-1', created_at: tx.now },
      changes: { status: 'own' },
    }),
  );
  return db;
}

async function migratedDatabase(): Promise<NodeTestDatabase> {
  const db = openNodeDatabase();
  await migrate(db);
  return db;
}

async function outbox(db: NodeTestDatabase): Promise<number> {
  return (await db.getAllAsync('SELECT seq FROM outbox', [])).length;
}

let appStateListener: ((state: string) => void) | null;

beforeEach(() => {
  mockCalls.length = 0;
  mockConfig.min = null;
  mockConfig.checks = 0;
  mockDb.state = { userId: null, mode: 'closed', onlineReason: null };
  mockDb.target = null;
  mockDb.deleteFails = false;
  mockPush.offline = false;
  mockPush.batches = [];
  Object.assign(mockPull, { cursor: null, listsCursor: undefined, fails: false, listsFails: null, calls: 0, listCalls: 0 });
  resetSyncFlags();
  appStateListener = null;
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_event: string, listener: (state: string) => void) => {
    appStateListener = listener;
    return { remove: () => {} };
  }) as never);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('startSync', () => {
  it('uploads the pending outbox when a Reader’s database opens', async () => {
    const stop = startSync();
    try {
      const db = await pendingDatabase();
      openDatabase(db);
      await settle(600);
      expect(mockPush.batches).toHaveLength(1);
      expect(await outbox(db)).toBe(0);
    } finally {
      stop();
    }
  });

  it('retries at once when the app comes back to the foreground (reset), not after the wait', async () => {
    const stop = startSync();
    try {
      mockPush.offline = true;
      const db = await pendingDatabase();
      openDatabase(db);
      await settle(600);
      expect(await outbox(db)).toBe(1);
      mockPush.offline = false;
      appStateListener?.('active');
      // Well before the 2 s wait after the failure.
      await settle(700);
      expect(await outbox(db)).toBe(0);
    } finally {
      stop();
    }
  });

  it('checks app_config once per Reader and launch', async () => {
    mockConfig.min = 1;
    const stop = startSync();
    try {
      openDatabase(openNodeDatabase());
      openDatabase(openNodeDatabase());
      await settle();
      expect(mockConfig.checks).toBe(1);
      openDatabase(openNodeDatabase(), 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
      await settle();
      expect(mockConfig.checks).toBe(2);
      expect(getSyncFlags().appOutdated).toBe(false);
    } finally {
      stop();
    }
  });

  it('marks the app outdated when app_config asks for a newer version', async () => {
    mockConfig.min = 2;
    const stop = startSync();
    try {
      openDatabase(openNodeDatabase());
      await settle();
      expect(getSyncFlags().appOutdated).toBe(true);
    } finally {
      stop();
    }
  });

  it('deletes the local database and then signs out when the account was deleted, once', async () => {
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

  it('signs out even when deleting the local database fails', async () => {
    mockDb.deleteFails = true;
    const stop = startSync();
    try {
      reportAccountDeleted('u-1');
      await settle();
      expect(mockCalls).toEqual(['delete:u-1', 'signOut']);
    } finally {
      stop();
    }
  });

  describe('first download (Historia 2.5)', () => {
    it('is done once a download ends', async () => {
      const stop = startSync();
      try {
        openDatabase(await migratedDatabase());
        await settle(600);
        expect(getSyncFlags().initialPull[USER]).toEqual({ status: 'done' });
        // The Listas came down too (Historia 3.2).
        expect(mockPull.listCalls).toBeGreaterThan(0);
      } finally {
        stop();
      }
    });

    it('stays done when the device downloaded before (cursor 0) even if this download fails', async () => {
      mockPull.cursor = 0;
      mockPull.fails = true;
      const stop = startSync();
      try {
        openDatabase(await migratedDatabase());
        await settle(600);
        expect(mockPull.calls).toBeGreaterThan(0);
        expect(getSyncFlags().initialPull[USER]).toEqual({ status: 'done' });
      } finally {
        stop();
      }
    });

    it('fails with its code on a new device whose download fails, and Reintentar clears it', async () => {
      mockPull.fails = true;
      const stop = startSync();
      try {
        openDatabase(await migratedDatabase());
        await settle(600);
        expect(getSyncFlags().initialPull[USER]).toEqual({ status: 'failed', code: 'sync_network' });
        mockPull.fails = false;
        retrySync(USER);
        expect(getSyncFlags().initialPull[USER]).toBeUndefined();
        await settle(600);
        expect(getSyncFlags().initialPull[USER]).toEqual({ status: 'done' });
      } finally {
        stop();
      }
    });

    it('fails with the code of the Listas’ download when only that fails (Historia 3.2)', async () => {
      mockPull.listsFails = 'db_unavailable';
      const stop = startSync();
      try {
        openDatabase(await migratedDatabase());
        await settle(600);
        expect(getSyncFlags().initialPull[USER]).toEqual({ status: 'failed', code: 'db_unavailable' });
      } finally {
        stop();
      }
    });

    it('downloads the Listas even when the Biblioteca’s download fails', async () => {
      mockPull.fails = true;
      const stop = startSync();
      try {
        openDatabase(await migratedDatabase());
        await settle(600);
        expect(mockPull.listCalls).toBeGreaterThan(0);
        expect(getSyncFlags().initialPull[USER]).toEqual({ status: 'failed', code: 'sync_network' });
      } finally {
        stop();
      }
    });

    it('is not done early when only the Biblioteca was downloaded before (no lists cursor yet)', async () => {
      mockPull.cursor = 0;
      mockPull.listsCursor = null;
      mockPull.listsFails = 'sync_network';
      const stop = startSync();
      try {
        openDatabase(await migratedDatabase());
        await settle(600);
        expect(getSyncFlags().initialPull[USER]).toEqual({ status: 'failed', code: 'sync_network' });
      } finally {
        stop();
      }
    });

    it('fails when the upload fails before the download could run', async () => {
      mockPush.offline = true;
      const stop = startSync();
      try {
        openDatabase(await pendingDatabase());
        await settle(600);
        expect(mockPull.calls).toBe(0);
        expect(getSyncFlags().initialPull[USER]).toEqual({ status: 'failed', code: 'sync_network' });
      } finally {
        stop();
      }
    });

    it('is forgotten when the Reader’s local database is deleted', async () => {
      const stop = startSync();
      try {
        openDatabase(await migratedDatabase());
        await settle(600);
        expect(getSyncFlags().initialPull[USER]).toEqual({ status: 'done' });
        reportAccountDeleted(USER);
        await settle();
        expect(getSyncFlags().initialPull[USER]).toBeUndefined();
      } finally {
        stop();
      }
    });
  });
});
