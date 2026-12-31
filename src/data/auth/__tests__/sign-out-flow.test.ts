// The sign-out flow (Historia 2.6): upload first, ask when something would be lost, sign out and
// only then delete the Reader's local database; one run at a time.
import { appError, err, ok, type Result } from '@/domain/result';

import type { OutboxCounts } from '../../db/outbox';
import type { DatabaseState } from '../../db/session-database';
import { createSignOutFlow, type SignOutDependencies } from '../sign-out-flow';

const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const OTHER = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

interface World {
  calls: string[];
  state: DatabaseState;
  counts: OutboxCounts;
  countsFail: boolean;
  stored: string | null;
  storedThrowsAfterSignOut: boolean;
  online: boolean;
  expired: boolean;
  /** What a flush uploads: how many pending changes reach the server. */
  uploads: number;
  /** The flush waits until `release()`. */
  flushHangs: boolean;
  release: () => void;
  signOutKeepsSession: boolean;
  signOutResult: Result<void>;
  tracked: [string, unknown][];
  connectivity: ((online: boolean) => void) | null;
}

function setup(overrides: Partial<SignOutDependencies> = {}) {
  const world: World = {
    calls: [],
    state: { userId: USER, mode: 'local', onlineReason: null },
    counts: { pending: 0, dead: 0 },
    countsFail: false,
    stored: USER,
    storedThrowsAfterSignOut: false,
    online: true,
    expired: false,
    uploads: Infinity,
    flushHangs: false,
    release: () => {},
    signOutKeepsSession: false,
    signOutResult: ok(undefined),
    tracked: [],
    connectivity: null,
  };
  let signedOut = false;
  const upload = () => {
    const sent = Math.min(world.uploads, world.counts.pending);
    world.counts = { ...world.counts, pending: world.counts.pending - sent };
  };
  const flow = createSignOutFlow({
    getDatabaseState: () => world.state,
    openDatabase: async (userId) => {
      world.calls.push(`open:${userId}`);
      world.state = { userId, mode: 'local', onlineReason: null };
    },
    readOutboxCounts: async (userId) => {
      world.calls.push(`count:${userId}`);
      if (world.state.mode === 'locked' || world.state.userId !== userId) return null;
      if (world.state.mode === 'online') return ok({ pending: 0, dead: 0 });
      if (world.countsFail) return err(appError('db_unavailable'));
      return ok({ ...world.counts });
    },
    readStoredUserId: async () => {
      if (signedOut && world.storedThrowsAfterSignOut) throw new Error('storage');
      return world.stored;
    },
    flush: async () => {
      world.calls.push('flush');
      if (world.flushHangs) {
        await new Promise<void>((resolve) => {
          world.release = resolve;
        });
      }
      upload();
    },
    isOnline: () => world.online,
    onConnectivityChange: (listener) => {
      world.connectivity = listener;
      return () => {
        if (world.connectivity === listener) world.connectivity = null;
      };
    },
    isSessionExpired: () => world.expired,
    signOut: async () => {
      world.calls.push('signOut');
      signedOut = true;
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
  const failures: number[] = [];
  flow.onFailure(() => failures.push(1));
  return { flow, world, phases, failures };
}

const deleted = (world: World) => world.calls.some((call) => call.startsWith('delete:'));

describe('sign-out flow', () => {
  it('without pending changes signs out, then deletes the database and forgets the engine state', async () => {
    const { flow, world, phases } = setup();
    await expect(flow.startSignOut()).resolves.toBe('signed-out');
    expect(world.calls).toEqual([`count:${USER}`, 'signOut', `delete:${USER}`, `forget:${USER}`, 'expired:false']);
    expect(phases).toEqual(['preparing', 'signing-out', 'idle']);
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
    expect(flow.getState()).toEqual({
      phase: 'confirm',
      counts: { pending: 2, dead: 1 },
      reason: 'upload_failed',
      canRetry: true,
      busy: null,
    });
    flow.cancelSignOut();
    expect(flow.getState()).toEqual({ phase: 'idle' });
    expect(world.calls).not.toContain('signOut');
    expect(deleted(world)).toBe(false);
    expect(world.stored).toBe(USER);
    expect(world.connectivity).toBeNull();
  });

  it('offline does not try to upload: asks, and confirming records the loss with fresh counts and deletes', async () => {
    const { flow, world } = setup();
    world.online = false;
    world.counts = { pending: 3, dead: 0 };
    await expect(flow.startSignOut()).resolves.toBe('confirm');
    expect(world.calls).not.toContain('flush');
    expect(flow.getState()).toMatchObject({ phase: 'confirm', counts: { pending: 3, dead: 0 }, reason: 'offline' });
    // Another change was written while the Hoja asked.
    world.counts = { pending: 4, dead: 0 };
    const confirming = flow.confirmSignOut();
    expect(flow.getState()).toMatchObject({ phase: 'confirm', busy: 'signing-out' });
    await expect(confirming).resolves.toBe('signed-out');
    expect(world.tracked).toEqual([['sign_out_with_pending', { pending: 4, dead: 0 }]]);
    expect(world.calls.slice(-4)).toEqual(['signOut', `delete:${USER}`, `forget:${USER}`, 'expired:false']);
    expect(flow.getState()).toEqual({ phase: 'idle' });
  });

  it('confirming after everything went up meanwhile signs out without recording a loss', async () => {
    const { flow, world } = setup();
    world.online = false;
    world.counts = { pending: 1, dead: 0 };
    await flow.startSignOut();
    world.counts = { pending: 0, dead: 0 };
    await expect(flow.confirmSignOut()).resolves.toBe('signed-out');
    expect(world.tracked).toEqual([]);
  });

  it('confirming fails when another Reader is signed in meanwhile', async () => {
    const { flow, world, failures } = setup();
    world.online = false;
    world.counts = { pending: 1, dead: 0 };
    await flow.startSignOut();
    world.state = { userId: OTHER, mode: 'local', onlineReason: null };
    await expect(flow.confirmSignOut()).resolves.toBe('failed');
    expect(world.calls).not.toContain('signOut');
    expect(failures).toHaveLength(1);
    expect(flow.getState()).toEqual({ phase: 'idle' });
  });

  it('with an expired session («Volver a entrar») goes straight to the Hoja, without retry', async () => {
    const { flow, world } = setup();
    world.expired = true;
    world.counts = { pending: 1, dead: 0 };
    await expect(flow.startSignOut()).resolves.toBe('confirm');
    expect(world.calls).not.toContain('flush');
    expect(flow.getState()).toMatchObject({ reason: 'session_expired', canRetry: false });
    flow.cancelSignOut();

    const again = setup();
    again.world.counts = { pending: 1, dead: 0 };
    await expect(again.flow.startSignOut({ skipUpload: true })).resolves.toBe('confirm');
    expect(again.world.calls).not.toContain('flush');
    expect(again.flow.getState()).toMatchObject({ reason: 'session_expired' });
  });

  it('an upload that takes too long asks; confirming waits for it and counts again before deleting', async () => {
    const { flow, world } = setup();
    world.counts = { pending: 2, dead: 0 };
    world.flushHangs = true;
    await expect(flow.startSignOut()).resolves.toBe('confirm');
    expect(flow.getState()).toMatchObject({ counts: { pending: 2, dead: 0 }, reason: 'upload_failed' });
    const confirming = flow.confirmSignOut();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(world.calls).not.toContain('signOut');
    world.release();
    await expect(confirming).resolves.toBe('signed-out');
    // It went up in the end: nothing was lost.
    expect(world.tracked).toEqual([]);
    expect(world.calls).toContain(`delete:${USER}`);
  });

  it('an upload that never ends is waited for at most settleTimeoutMs, then it counts again and signs out', async () => {
    const { flow, world } = setup({ settleTimeoutMs: 20 });
    world.counts = { pending: 2, dead: 0 };
    world.flushHangs = true;
    await expect(flow.startSignOut()).resolves.toBe('confirm');
    await expect(flow.confirmSignOut()).resolves.toBe('signed-out');
    expect(world.tracked).toEqual([['sign_out_with_pending', { pending: 2, dead: 0 }]]);
    expect(world.calls).toContain(`delete:${USER}`);
    expect(flow.getState()).toEqual({ phase: 'idle' });
  });

  it('refused changes alone (outbox_dead) ask too, and confirming records them', async () => {
    const { flow, world } = setup();
    world.counts = { pending: 0, dead: 2 };
    await expect(flow.startSignOut()).resolves.toBe('confirm');
    expect(world.calls).not.toContain('flush');
    await expect(flow.confirmSignOut()).resolves.toBe('signed-out');
    expect(world.tracked).toEqual([['sign_out_with_pending', { pending: 0, dead: 2 }]]);
    expect(deleted(world)).toBe(true);
  });

  it('runs once: a second tap while running, or while the Hoja asks, does nothing', async () => {
    const { flow, world } = setup();
    world.counts = { pending: 1, dead: 0 };
    world.online = false;
    const first = flow.startSignOut();
    await expect(flow.startSignOut()).resolves.toBe('busy');
    await expect(first).resolves.toBe('confirm');
    await expect(flow.startSignOut()).resolves.toBe('busy');
    const confirming = flow.confirmSignOut();
    await expect(flow.confirmSignOut()).resolves.toBe('busy');
    flow.cancelSignOut();
    await expect(confirming).resolves.toBe('signed-out');
    expect(world.calls.filter((call) => call === 'signOut')).toHaveLength(1);
  });

  it('in online mode signs out at once and deletes nothing', async () => {
    const { flow, world } = setup();
    world.state = { userId: USER, mode: 'online', onlineReason: 'unsupported_browser' };
    await expect(flow.startSignOut()).resolves.toBe('signed-out');
    expect(world.calls).toEqual([`count:${USER}`, 'signOut', `forget:${USER}`, 'expired:false']);
  });

  it('in a locked tab asks (count unknown) and then signs out, leaving the database to the other tab', async () => {
    const { flow, world } = setup();
    world.state = { userId: USER, mode: 'locked', onlineReason: null };
    await expect(flow.startSignOut()).resolves.toBe('confirm');
    expect(flow.getState()).toEqual({ phase: 'confirm', counts: null, reason: 'other_tab', canRetry: false, busy: null });
    await expect(flow.confirmSignOut()).resolves.toBe('signed-out');
    expect(world.calls).toContain('signOut');
    expect(deleted(world)).toBe(false);
    expect(world.tracked).toEqual([]);
  });

  it('never deletes a database it could not count', async () => {
    const { flow, world } = setup();
    world.countsFail = true;
    await expect(flow.startSignOut()).resolves.toBe('signed-out');
    expect(deleted(world)).toBe(false);
  });

  it('a network failure on the server side still signs out and deletes (the local session is gone)', async () => {
    const { flow, world } = setup();
    world.signOutResult = err(appError('auth_unknown'));
    await expect(flow.startSignOut()).resolves.toBe('signed-out');
    expect(world.calls).toContain(`delete:${USER}`);
  });

  it('keeps the database and reports a failure when the session could not be removed', async () => {
    const { flow, world, failures } = setup();
    world.signOutKeepsSession = true;
    await expect(flow.startSignOut()).resolves.toBe('failed');
    expect(deleted(world)).toBe(false);
    expect(failures).toHaveLength(1);
    expect(flow.getState()).toEqual({ phase: 'idle' });
  });

  it('keeps the database and fails when the stored session cannot be checked after signing out', async () => {
    const { flow, world, failures } = setup();
    world.storedThrowsAfterSignOut = true;
    await expect(flow.startSignOut()).resolves.toBe('failed');
    expect(deleted(world)).toBe(false);
    expect(failures).toHaveLength(1);
    expect(flow.getState()).toEqual({ phase: 'idle' });
  });

  it('a failing delete, analytics or engine reset never leaves the flow stuck', async () => {
    const boom = () => {
      throw new Error('boom');
    };
    const { flow, world } = setup({
      deleteSessionDatabase: async () => boom(),
      track: boom as unknown as SignOutDependencies['track'],
      forgetInitialPull: boom,
      setSessionExpired: boom,
    });
    world.online = false;
    world.counts = { pending: 1, dead: 0 };
    await expect(flow.startSignOut()).resolves.toBe('confirm');
    await expect(flow.confirmSignOut()).resolves.toBe('signed-out');
    expect(flow.getState()).toEqual({ phase: 'idle' });
    expect(world.calls).toContain('signOut');
  });

  it('after a cold start opens the stored Reader’s database to count it, and deletes it', async () => {
    const { flow, world } = setup();
    world.state = { userId: null, mode: 'closed', onlineReason: null };
    world.stored = USER;
    world.counts = { pending: 0, dead: 0 };
    await expect(flow.prepareSignOut()).resolves.toEqual({
      userId: USER,
      counts: { pending: 0, dead: 0 },
      deletable: true,
      otherTab: false,
    });
    expect(world.calls).toEqual([`open:${USER}`, `count:${USER}`]);
    await expect(flow.startSignOut()).resolves.toBe('signed-out');
    expect(world.calls).toContain(`delete:${USER}`);
  });

  it('while the Hoja asks, the network coming back uploads again and signs out when nothing is left', async () => {
    const { flow, world } = setup();
    world.online = false;
    world.counts = { pending: 2, dead: 0 };
    await expect(flow.startSignOut()).resolves.toBe('confirm');
    expect(world.connectivity).not.toBeNull();
    world.online = true;
    world.connectivity!(true);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(world.calls).toContain('flush');
    expect(world.calls).toContain(`delete:${USER}`);
    expect(world.tracked).toEqual([]);
    expect(flow.getState()).toEqual({ phase: 'idle' });
  });

  it('«Reintentar subir» that still leaves changes asks again with what is left', async () => {
    const { flow, world } = setup();
    world.counts = { pending: 3, dead: 0 };
    world.uploads = 1;
    await expect(flow.startSignOut()).resolves.toBe('confirm');
    await expect(flow.retryUpload()).resolves.toBe('confirm');
    expect(flow.getState()).toMatchObject({ phase: 'confirm', counts: { pending: 1, dead: 0 }, busy: null });
    expect(world.calls).not.toContain('signOut');
  });

  it('account_deleted deletes then signs out, closing a Hoja that only asks', async () => {
    const { flow, world } = setup();
    world.online = false;
    world.counts = { pending: 1, dead: 0 };
    await flow.startSignOut();
    await flow.accountDeleted(USER);
    expect(world.calls.slice(-3)).toEqual([`forget:${USER}`, `delete:${USER}`, 'signOut']);
    expect(flow.getState()).toEqual({ phase: 'idle' });
  });

  it('account_deleted during the upload of a sign-out ends it without asking', async () => {
    const { flow, world } = setup();
    world.counts = { pending: 2, dead: 0 };
    world.uploads = 0;
    world.flushHangs = true;
    const started = flow.startSignOut();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await flow.accountDeleted(USER);
    world.release();
    await expect(started).resolves.toBe('signed-out');
    expect(world.calls.filter((call) => call === 'signOut')).toHaveLength(1);
    expect(world.calls).toContain(`delete:${USER}`);
  });
});
