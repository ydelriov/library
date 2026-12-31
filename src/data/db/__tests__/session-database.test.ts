import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { Profile } from '@/domain/profile';

import type * as SessionDatabaseModule from '../session-database';
import { openNodeDatabase, type NodeTestDatabase } from './node-database';

const A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

const mockOpen = {
  dir: '',
  behavior: 'local' as 'local' | 'unsupported' | 'locked' | 'throws',
  opened: [] as { userId: string; db: NodeTestDatabase }[],
  released: 0,
};

jest.mock('../open-database', () => ({
  releaseTabLock: () => {
    mockOpen.released += 1;
  },
  deleteReaderDatabase: async (userId: string) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- inside a jest.mock factory
    const { databaseFileName } = require('../database') as typeof import('../database');
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- inside a jest.mock factory
    const nodePath = require('node:path') as typeof import('node:path');
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- inside a jest.mock factory
    const nodeFs = require('node:fs') as typeof import('node:fs');
    nodeFs.rmSync(nodePath.join(mockOpen.dir, databaseFileName(userId)), { force: true });
  },
  openReaderDatabase: async (userId: string) => {
    if (mockOpen.behavior === 'throws') throw new Error('disk I/O error');
    if (mockOpen.behavior !== 'local') return { kind: mockOpen.behavior };
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- inside a jest.mock factory
    const { databaseFileName } = require('../database') as typeof import('../database');
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- inside a jest.mock factory
    const { openNodeDatabase: open } = require('./node-database') as typeof import('./node-database');
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- inside a jest.mock factory
    const nodePath = require('node:path') as typeof import('node:path');
    const db = open(nodePath.join(mockOpen.dir, databaseFileName(userId)));
    mockOpen.opened.push({ userId, db });
    return { kind: 'local', db };
  },
}));

const mockRemote = { rows: new Map<string, unknown>(), offline: false, reads: 0 };

jest.mock('../../supabase/client', () => ({
  getSupabase: () => ({
    from: () => ({
      select: () => ({
        eq: (_column: string, id: string) => ({
          is: () => ({
            abortSignal: () => ({
              maybeSingle: async () => {
                mockRemote.reads += 1;
                if (mockRemote.offline) {
                  return { data: null, error: { message: 'Failed to fetch' }, status: 0 };
                }
                return { data: mockRemote.rows.get(id) ?? null, error: null, status: 200 };
              },
            }),
          }),
        }),
      }),
    }),
  }),
}));

function profile(id: string, country: Profile['country']): Profile {
  return {
    id,
    country,
    createdAt: '2026-12-29T10:00:00.000Z',
    clientUpdatedAt: '2026-12-29T10:00:00.000Z',
    fieldClock: {},
    serverSeq: 1,
    deletedAt: null,
  };
}

function remoteRow(value: Profile) {
  return {
    id: value.id,
    country: value.country,
    created_at: value.createdAt,
    client_updated_at: value.clientUpdatedAt,
    field_clock: value.fieldClock,
    server_seq: value.serverSeq,
    deleted_at: value.deletedAt,
  };
}

let sessionDatabase: typeof SessionDatabaseModule;
let warn: jest.SpyInstance;

beforeEach(() => {
  mockOpen.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'library-session-db-'));
  mockOpen.behavior = 'local';
  mockOpen.opened = [];
  mockOpen.released = 0;
  mockRemote.rows.clear();
  mockRemote.offline = false;
  mockRemote.reads = 0;
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh module state per test
    sessionDatabase = require('../session-database') as typeof SessionDatabaseModule;
  });
});

afterEach(async () => {
  await sessionDatabase.closeSessionDatabase();
  warn.mockRestore();
  fs.rmSync(mockOpen.dir, { recursive: true, force: true });
});

describe('session database', () => {
  it('creates library-<uid>.db on first open and migrates it', async () => {
    const state = await sessionDatabase.openSessionDatabase(A);
    expect(state).toEqual({ userId: A, mode: 'local', onlineReason: null });
    expect(fs.existsSync(path.join(mockOpen.dir, `library-${A}.db`))).toBe(true);
    const version = mockOpen.opened[0].db.raw.prepare('PRAGMA user_version').get() as { user_version: number };
    expect(version.user_version).toBeGreaterThan(0);
  });

  it('lets a queued write finish before closing at sign-out', async () => {
    await sessionDatabase.openSessionDatabase(A);
    const library = await sessionDatabase.getLibraryRepository(A);
    expect(library).not.toBeNull();
    const saving = library!.saveBook(
      {
        id: '41149475-6937-55d4-8678-44aaea2d66b2',
        isbn13: '9789584271136',
        title: 'Lo que no tiene nombre',
        subtitle: null,
        authors: ['Piedad Bonnett'],
        publisher: null,
        publishedYear: null,
        pageCount: null,
        coverUrl: null,
        language: null,
      },
      'own',
    );
    const closing = sessionDatabase.closeSessionDatabase();
    expect(await saving).toMatchObject({ ok: true, value: { change: 'created' } });
    await closing;
    expect(mockOpen.opened[0].db.closed).toBe(true);
    expect(await sessionDatabase.getLibraryRepository(A)).toBeNull();

    // Kept in the file: the next open finds it.
    await sessionDatabase.openSessionDatabase(A);
    const reopened = await sessionDatabase.getLibraryRepository(A);
    expect(await reopened!.listLibrary()).toMatchObject({ ok: true, value: [{ title: 'Lo que no tiene nombre' }] });
  });

  it('opens once for concurrent calls of the same Reader', async () => {
    const [first, second] = await Promise.all([
      sessionDatabase.openSessionDatabase(A),
      sessionDatabase.openSessionDatabase(A),
    ]);
    expect(first).toBe(second);
    expect(mockOpen.opened).toHaveLength(1);
  });

  it('keeps the profile brought from Supabase and reads it offline after reopening', async () => {
    mockRemote.rows.set(A, remoteRow(profile(A, 'MX')));
    await sessionDatabase.openSessionDatabase(A);
    expect(await sessionDatabase.loadProfile(A)).toEqual({ ok: true, value: profile(A, 'MX') });
    expect(mockRemote.reads).toBe(1);

    await sessionDatabase.closeSessionDatabase();
    mockRemote.offline = true;
    await sessionDatabase.openSessionDatabase(A);
    expect(await sessionDatabase.readLocalProfile(A)).toEqual(profile(A, 'MX'));
    expect(await sessionDatabase.loadProfile(A)).toEqual({ ok: true, value: profile(A, 'MX') });
    expect(mockRemote.reads).toBe(1);
  });

  it('closes Reader A’s database before opening B’s; B only sees B', async () => {
    mockRemote.rows.set(A, remoteRow(profile(A, 'MX')));
    mockRemote.rows.set(B, remoteRow(profile(B, 'PE')));
    await sessionDatabase.openSessionDatabase(A);
    await sessionDatabase.loadProfile(A);

    // Signed out, then B signs in.
    await sessionDatabase.closeSessionDatabase();
    expect(mockOpen.opened[0].db.closed).toBe(true);
    expect(sessionDatabase.getDatabaseState().mode).toBe('closed');
    expect(mockOpen.released).toBe(1);
    await sessionDatabase.openSessionDatabase(B);

    expect(await sessionDatabase.readLocalProfile(B)).toBeNull();
    expect(await sessionDatabase.loadProfile(B)).toEqual({ ok: true, value: profile(B, 'PE') });
    expect(mockOpen.opened.map((entry) => entry.userId)).toEqual([A, B]);
    expect(mockOpen.opened[1].db.raw.prepare('SELECT id FROM profiles').all()).toEqual([{ id: B }]);
  });

  it('switches Reader without an explicit close', async () => {
    await sessionDatabase.openSessionDatabase(A);
    await sessionDatabase.openSessionDatabase(B);
    expect(mockOpen.opened[0].db.closed).toBe(true);
    expect(sessionDatabase.getDatabaseState()).toMatchObject({ userId: B, mode: 'local' });
  });

  it('runs online in browsers without isolation', async () => {
    mockOpen.behavior = 'unsupported';
    expect(await sessionDatabase.openSessionDatabase(A)).toEqual({
      userId: A,
      mode: 'online',
      onlineReason: 'unsupported_browser',
    });
    mockRemote.rows.set(A, remoteRow(profile(A, 'CL')));
    expect(await sessionDatabase.openSessionDatabase(A)).toMatchObject({ mode: 'online' });
    expect(mockRemote.reads).toBe(0);
    expect(await sessionDatabase.loadProfile(A)).toEqual({ ok: true, value: profile(A, 'CL') });
    expect(await sessionDatabase.readLocalProfile(A)).toBeNull();
  });

  it('reports a second tab as locked', async () => {
    mockOpen.behavior = 'locked';
    expect(await sessionDatabase.openSessionDatabase(A)).toMatchObject({ mode: 'locked' });
  });

  it('stays online when the database cannot be opened, and logs without PII', async () => {
    mockOpen.behavior = 'throws';
    expect(await sessionDatabase.openSessionDatabase(A)).toEqual({
      userId: A,
      mode: 'online',
      onlineReason: 'db_unavailable',
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(A);
    expect(JSON.stringify(warn.mock.calls)).toContain('db_unavailable');
  });

  it('stays online when the migration fails', async () => {
    // A file from a newer app version.
    const file = path.join(mockOpen.dir, `library-${A}.db`);
    const newer = openNodeDatabase(file);
    await newer.execAsync('PRAGMA user_version = 999');
    await newer.closeAsync();
    expect(await sessionDatabase.openSessionDatabase(A)).toMatchObject({
      mode: 'online',
      onlineReason: 'db_unavailable',
    });
    expect(mockOpen.opened[0].db.closed).toBe(true);
  });

  it('tells subscribers when the state changes', async () => {
    const subscriber = jest.fn();
    const off = sessionDatabase.subscribeDatabaseState(subscriber);
    await sessionDatabase.openSessionDatabase(A);
    expect(subscriber).toHaveBeenCalled();
    off();
  });

  it('never reopens a signed-out Reader’s database for late work', async () => {
    await sessionDatabase.openSessionDatabase(A);
    await sessionDatabase.closeSessionDatabase();
    // Still running after sign-out: acceptConsent's background store, a Perfil read, a recheck.
    await sessionDatabase.storeProfile(profile(A, 'MX'));
    expect(await sessionDatabase.loadProfile(A)).toEqual({ ok: true, value: null });
    expect(await sessionDatabase.readLocalProfile(A)).toBeNull();
    expect(mockOpen.opened).toHaveLength(1);
    expect(sessionDatabase.getDatabaseState().mode).toBe('closed');
  });

  it('closes a database whose open was still running at sign-out', async () => {
    const opening = sessionDatabase.openSessionDatabase(A);
    const closing = sessionDatabase.closeSessionDatabase();
    await opening;
    await closing;
    expect(mockOpen.opened.every((entry) => entry.db.closed)).toBe(true);
    expect(sessionDatabase.getDatabaseState().mode).toBe('closed');
  });

  it('tries a failed open again and can return to local', async () => {
    mockOpen.behavior = 'throws';
    expect(await sessionDatabase.openSessionDatabase(A)).toMatchObject({ onlineReason: 'db_unavailable' });
    mockOpen.behavior = 'local';
    expect(await sessionDatabase.openSessionDatabase(A)).toMatchObject({ userId: A, mode: 'local' });
  });

  it('tries a locked tab again and can return to local', async () => {
    mockOpen.behavior = 'locked';
    expect(await sessionDatabase.openSessionDatabase(A)).toMatchObject({ mode: 'locked' });
    mockOpen.behavior = 'local';
    // A later read (recheck, Perfil) opens it once the other tab let go.
    mockRemote.rows.set(A, remoteRow(profile(A, 'MX')));
    expect(await sessionDatabase.loadProfile(A)).toEqual({ ok: true, value: profile(A, 'MX') });
    expect(sessionDatabase.getDatabaseState()).toMatchObject({ userId: A, mode: 'local' });
  });

  it('gives the upload engine the open database of the signed-in Reader, and counts the outbox', async () => {
    expect(sessionDatabase.getSyncTarget()).toBeNull();
    await sessionDatabase.openSessionDatabase(A);
    const target = sessionDatabase.getSyncTarget();
    expect(target).toMatchObject({ userId: A });
    expect(target?.db).toBe(mockOpen.opened[0].db);
    expect(await sessionDatabase.readOutboxCounts(A)).toEqual({ ok: true, value: { pending: 0, dead: 0 } });
    const library = await sessionDatabase.getLibraryRepository(A);
    await library!.saveBook(
      {
        id: '41149475-6937-55d4-8678-44aaea2d66b2',
        isbn13: '9789584271136',
        title: 'Lo que no tiene nombre',
        subtitle: null,
        authors: ['Piedad Bonnett'],
        publisher: null,
        publishedYear: 2013,
        pageCount: null,
        coverUrl: null,
        language: 'es',
      },
      'own',
    );
    expect(await sessionDatabase.readOutboxCounts(A)).toEqual({ ok: true, value: { pending: 1, dead: 0 } });
    expect(await sessionDatabase.readOutboxCounts(B)).toBeNull();
    await sessionDatabase.closeSessionDatabase();
    expect(sessionDatabase.getSyncTarget()).toBeNull();
  });

  it('deletes the Reader’s database file when their account was deleted', async () => {
    await sessionDatabase.openSessionDatabase(A);
    const file = path.join(mockOpen.dir, `library-${A}.db`);
    expect(fs.existsSync(file)).toBe(true);
    await sessionDatabase.deleteSessionDatabase(A);
    expect(fs.existsSync(file)).toBe(false);
    expect(mockOpen.opened[0].db.closed).toBe(true);
    expect(sessionDatabase.getDatabaseState().mode).toBe('closed');
    expect(sessionDatabase.getSyncTarget()).toBeNull();
    expect(mockOpen.released).toBeGreaterThan(0);
  });

  it('deletes only the file of a Reader who is not the open one, and keeps the current database', async () => {
    await sessionDatabase.openSessionDatabase(A);
    await sessionDatabase.closeSessionDatabase();
    await sessionDatabase.openSessionDatabase(B);
    const fileA = path.join(mockOpen.dir, `library-${A}.db`);
    expect(fs.existsSync(fileA)).toBe(true);
    await sessionDatabase.deleteSessionDatabase(A);
    expect(fs.existsSync(fileA)).toBe(false);
    expect(sessionDatabase.getDatabaseState()).toMatchObject({ userId: B, mode: 'local' });
    expect(mockOpen.opened[1].db.closed).toBe(false);
    expect(sessionDatabase.getSyncTarget()).toMatchObject({ userId: B });
    expect(await sessionDatabase.getLibraryRepository(B)).not.toBeNull();
  });

  it('gives an online Biblioteca when the open throws and when the migration fails', async () => {
    mockOpen.behavior = 'throws';
    expect(await sessionDatabase.openSessionDatabase(A)).toMatchObject({ mode: 'online', onlineReason: 'db_unavailable' });
    expect(await sessionDatabase.getLibraryRepository(A)).not.toBeNull();
    await sessionDatabase.closeSessionDatabase();

    mockOpen.behavior = 'local';
    // A database written by a newer app: migrate() refuses it.
    const file = path.join(mockOpen.dir, `library-${B}.db`);
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- the node:sqlite adapter's own loader
    const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
    const raw = new DatabaseSync(file);
    raw.exec('PRAGMA user_version = 999');
    raw.close();
    expect(await sessionDatabase.openSessionDatabase(B)).toMatchObject({ mode: 'online', onlineReason: 'db_unavailable' });
    expect(await sessionDatabase.getLibraryRepository(B)).not.toBeNull();
  });

  it('gives an online Biblioteca in a browser without isolation, with no outbox to count', async () => {
    mockOpen.behavior = 'unsupported';
    await sessionDatabase.openSessionDatabase(A);
    expect(await sessionDatabase.getLibraryRepository(A)).not.toBeNull();
    expect(sessionDatabase.getSyncTarget()).toBeNull();
    expect(await sessionDatabase.readOutboxCounts(A)).toEqual({ ok: true, value: { pending: 0, dead: 0 } });
  });

  it('keeps a browser without isolation online without asking again', async () => {
    mockOpen.behavior = 'unsupported';
    await sessionDatabase.openSessionDatabase(A);
    mockOpen.behavior = 'local';
    expect(await sessionDatabase.openSessionDatabase(A)).toMatchObject({ mode: 'online' });
  });
});
