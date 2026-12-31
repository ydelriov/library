// The sign-out flow (Historia 2.6): upload first, ask when something would be lost, sign out and
// only then delete the Reader's local database; one run at a time.
import { appError, err, ok, type Result } from '@/domain/result';

import type { OutboxCounts } from '../../db/outbox';
import type { DatabaseState } from '../../db/session-database';
import { createSignOutFlow, type SignOutDependencies } from '../sign-out-flow';

const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

interface World {
  calls: string[];
  state: DatabaseState;
  counts: OutboxCounts;
  countsFail: boolean;
  stored: string | null;
  online: boolean;
  expired: boolean;
  /** What a flush uploads: how many pending changes reach the server. */
  uploads: number;
  flushHangs: boolean;
  signOutKeepsSession: boolean;
  signOutResult: Result<void>;
  tracked: [string, unknown][];
}

function setup(overrides: Partial<SignOutDependencies> = {}) {
  const world: World = {
    calls: [],
    state: { userId: USER, mode: 'local', onlineReason: null },
    counts: { pending: 0, dead: 0 },
    countsFail: false,
    stored: USER,
    online: true,
    expired: false,
    uploads: Infinity,
    flushHangs: false,
    signOutKeepsSession: false,
    signOutResult: ok(undefined),
    tracked: [],
  };
  const flow = createSignOutFlow({
    getDatabaseState: () => world.state,
    readOutboxCounts: async (userId) => {
      world.calls.push(`count:${userId}`);
      if (world.state.mode === 'locked' || world.state.userId !== userId) return null;
      if (world.state.mode === 'online') return ok({ pending: 0, dead: 0 });
      if (world.countsFail) return err(appError('db_unavailable'));
      return ok({ ...world.counts });
    },
    readStoredUserId: async () => world.stored,
    flush: async () => {
      world.calls.push('flush');
      if (world.flushHangs) return new Promise<void>(() => {});
      const sent = Math.min(world.uploads, world.counts.pending);
      world.counts = { ...world.counts, pending: world.counts.pending - sent };
    },
    isOnline: () => world.online,
    isSessionExpired: () => world.expired,
    signOut: async () => {
      world.calls.push('signOut');
      if (!world.signOutKeepsSession) {
        world.stored = null;
        world.state = { userId: null, mode: 'closed', onlineReason: null };
      }
      return world.signOutResult;
    },
    deleteSessionDatabase: async (userId) => {
      world.calls.push(`delete:${userId}`);
    },
    forgetInitialPull: (userId) => world.calls.push(`forget:${userId}`),
    setSessionExpired: (expired) => world.calls.push(`expired:${expired}`),
    track: ((event: string, properties: unknown) => world.tracked.push([event, properties])) as SignOutDependencies['track'],
    uploadTimeoutMs: 20,
    ...overrides,
  });
  const phases: string[] = [];
  flow.subscribe(() => phases.push(flow.getState().phase));
  return { flow, world, phases };
}

describe('sign-out flow', () => {
  it('without pending changes signs out, then deletes the database and forgets the engine state', async () => {
    const { flow, world } = setup();
    await expect(flow.startSignOut()).resolves.toBe('signed-out');
    expect(world.calls).toEqual([`count:${USER}`, 'signOut', `delete:${USER}`, `forget:${USER}`, 'expired:false']);
    expect(flow.getState()).toEqual({ phase: 'idle' });
    expect(world.tracked).toEqual([]);
  });

  it('with pending changes and network uploads first («Subiendo…»), then signs out and deletes', async () => {
    const { flow, world, phases } = setup();
    world.counts = { pending: 3, dead: 0 };
    await expect(flow.startSignOut()).resolves.toBe('signed-out');
    expect(phases).toContain('uploading');
    expect(world.calls.indexOf('flush')).toBeLessThan(world.calls.indexOf('signOut'));
    expect(world.calls.indexOf('signOut')).toBeLessThan(world.calls.indexOf(`delete:${USER}`));
  });

  it('asks with what is left when the upload does not empty the outbox; Cancelar touches nothing', async () => {
    const { flow, world } = setup();
    world.counts = { pending: 3, dead: 1 };
    world.uploads = 1;
    await expect(flow.startSignOut()).resolves.toBe('confirm');
    expect(flow.getState()).toEqual({ phase: 'confirm', counts: { pending: 2, dead: 1 } });
    flow.cancelSignOut();
    expect(flow.getState()).toEqual({ phase: 'idle' });
    expect(world.calls).not.toContain('signOut');
    expect(world.calls.some((call) => call.startsWith('delete:'))).toBe(false);
    expect(world.stored).toBe(USER);
  });

  it('offline does not try to upload: asks, and confirming records the loss and deletes', async () => {
    const { flow, world } = setup();
    world.online = false;
    world.counts = { pending: 3, dead: 0 };
    await expect(flow.startSignOut()).resolves.toBe('confirm');
    expect(world.calls).not.toContain('flush');
    expect(flow.getState()).toEqual({ phase: 'confirm', counts: { pending: 3, dead: 0 } });
    await expect(flow.confirmSignOut()).resolves.toBe('signed-out');
    expect(world.tracked).toEqual([['sign_out_with_pending', { pending: 3, dead: 0 }]]);
    expect(world.calls.slice(-4)).toEqual(['signOut', `delete:${USER}`, `forget:${USER}`, 'expired:false']);
    expect(flow.getState()).toEqual({ phase: 'idle' });
  });

  it('with an expired session («Volver a entrar») goes straight to the Hoja', async () => {
    const { flow, world } = setup();
    world.expired = true;
    world.counts = { pending: 1, dead: 0 };
    await expect(flow.startSignOut()).resolves.toBe('confirm');
    expect(world.calls).not.toContain('flush');
    flow.cancelSignOut();

    const again = setup();
    again.world.counts = { pending: 1, dead: 0 };
    await expect(again.flow.startSignOut({ skipUpload: true })).resolves.toBe('confirm');
    expect(again.world.calls).not.toContain('flush');
  });

  it('an upload that takes too long ends in the Hoja after the timeout', async () => {
    const { flow, world } = setup();
    world.counts = { pending: 2, dead: 0 };
    world.flushHangs = true;
    await expect(flow.startSignOut()).resolves.toBe('confirm');
    expect(flow.getState()).toEqual({ phase: 'confirm', counts: { pending: 2, dead: 0 } });
  });

  it('refused changes alone (outbox_dead) do not ask', async () => {
    const { flow, world } = setup();
    world.counts = { pending: 0, dead: 2 };
    await expect(flow.startSignOut()).resolves.toBe('signed-out');
    expect(world.calls).toContain(`delete:${USER}`);
  });

  it('runs once: a second tap while running, or while the Hoja asks, does nothing', async () => {
    const { flow, world } = setup();
    world.counts = { pending: 1, dead: 0 };
    world.online = false;
    const first = flow.startSignOut();
    await expect(flow.startSignOut()).resolves.toBe('busy');
    await expect(first).resolves.toBe('confirm');
    await expect(flow.startSignOut()).resolves.toBe('busy');
    await expect(flow.confirmSignOut()).resolves.toBe('signed-out');
    await expect(flow.confirmSignOut()).resolves.toBe('busy');
    expect(world.calls.filter((call) => call === 'signOut')).toHaveLength(1);
  });

  it('in online mode signs out at once and deletes nothing', async () => {
    const { flow, world } = setup();
    world.state = { userId: USER, mode: 'online', onlineReason: 'unsupported_browser' };
    await expect(flow.startSignOut()).resolves.toBe('signed-out');
    expect(world.calls).toEqual([`count:${USER}`, 'signOut', `forget:${USER}`, 'expired:false']);
  });

  it('in a locked tab signs out but leaves the database to the tab that owns it', async () => {
    const { flow, world } = setup();
    world.state = { userId: USER, mode: 'locked', onlineReason: null };
    await expect(flow.startSignOut()).resolves.toBe('signed-out');
    expect(world.calls.some((call) => call.startsWith('delete:'))).toBe(false);
  });

  it('never deletes a database it could not count', async () => {
    const { flow, world } = setup();
    world.countsFail = true;
    await expect(flow.startSignOut()).resolves.toBe('signed-out');
    expect(world.calls.some((call) => call.startsWith('delete:'))).toBe(false);
  });

  it('a network failure on the server side still signs out and deletes (the local session is gone)', async () => {
    const { flow, world } = setup();
    world.signOutResult = err(appError('auth_unknown'));
    await expect(flow.startSignOut()).resolves.toBe('signed-out');
    expect(world.calls).toContain(`delete:${USER}`);
  });

  it('keeps the database when the session could not be removed', async () => {
    const { flow, world } = setup();
    world.signOutKeepsSession = true;
    await expect(flow.startSignOut()).resolves.toBe('failed');
    expect(world.calls.some((call) => call.startsWith('delete:'))).toBe(false);
    expect(flow.getState()).toEqual({ phase: 'idle' });
  });

  it('after a cold start without an open database uses the stored session to count', async () => {
    const { flow, world } = setup();
    world.state = { userId: null, mode: 'closed', onlineReason: null };
    world.stored = null;
    await expect(flow.startSignOut()).resolves.toBe('signed-out');
    expect(world.calls).toEqual(['signOut', 'expired:false']);
  });
});
