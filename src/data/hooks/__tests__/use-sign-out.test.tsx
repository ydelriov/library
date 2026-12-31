// useSignOut: the UI sees idle → uploading → confirm → signing-out → idle from the shared flow.
import { act, useEffect } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import { ok } from '@/domain/result';

import { createSignOutFlow } from '../../auth/sign-out-flow';
import { useSignOut, type SignOutControls } from '../use-sign-out';
import { useSignInAgain } from '../use-sync-status';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

function flowWith(pending: number) {
  const world = { pending, signedOut: false, deleted: false, flushes: 0, release: () => {} };
  const flow = createSignOutFlow({
    getDatabaseState: () =>
      world.signedOut
        ? { userId: null, mode: 'closed', onlineReason: null }
        : { userId: USER, mode: 'local', onlineReason: null },
    readOutboxCounts: async () => ok({ pending: world.pending, dead: 0 }),
    readStoredUserId: async () => (world.signedOut ? null : USER),
    // The upload waits until the test lets it go, and uploads nothing (offline in fact).
    flush: () =>
      new Promise<void>((resolve) => {
        world.flushes += 1;
        world.release = resolve;
      }),
    openDatabase: async () => {},
    isOnline: () => true,
    onConnectivityChange: () => () => {},
    isSessionExpired: () => false,
    signOut: async () => {
      world.signedOut = true;
      return ok(undefined);
    },
    deleteSessionDatabase: async () => {
      world.deleted = true;
    },
    forgetInitialPull: () => {},
    setSessionExpired: () => {},
    track: () => {},
  });
  return { flow, world };
}

let renderer: ReactTestRenderer | null = null;
let controls: SignOutControls | null = null;

function Probe({ flow }: { flow: ReturnType<typeof createSignOutFlow> }) {
  const value = useSignOut(flow);
  useEffect(() => {
    controls = value;
  });
  return null;
}

afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = null;
  controls = null;
});

it('shows uploading, then the Hoja with the count, and signs out on confirm', async () => {
  const { flow, world } = flowWith(3);
  await act(async () => {
    renderer = create(<Probe flow={flow} />);
  });
  expect(controls!.state).toEqual({ phase: 'idle' });

  let started: Promise<unknown> = Promise.resolve();
  await act(async () => {
    started = controls!.start();
  });
  expect(controls!.state).toEqual({ phase: 'uploading' });

  await act(async () => {
    world.release();
    await started;
  });
  expect(controls!.state).toEqual({
    phase: 'confirm',
    counts: { pending: 3, dead: 0 },
    reason: 'upload_failed',
    canRetry: true,
    busy: null,
  });

  await act(async () => {
    await controls!.confirm();
  });
  expect(controls!.state).toEqual({ phase: 'idle' });
  expect(world.signedOut).toBe(true);
  expect(world.deleted).toBe(true);
});

it('Cancelar goes back to idle without signing out', async () => {
  const { flow, world } = flowWith(1);
  await act(async () => {
    renderer = create(<Probe flow={flow} />);
  });
  let started: Promise<unknown> = Promise.resolve();
  await act(async () => {
    started = controls!.start();
  });
  await act(async () => {
    world.release();
    await started;
  });
  expect(controls!.state.phase).toBe('confirm');
  await act(async () => controls!.cancel());
  expect(controls!.state).toEqual({ phase: 'idle' });
  expect(world.signedOut).toBe(false);
  expect(world.deleted).toBe(false);
});

it('«Volver a entrar» with a pending change, online and a session the flags still trust: no upload, the Hoja asks', async () => {
  const { flow, world } = flowWith(1);
  let signInAgain: (() => Promise<void>) | null = null;
  function AgainProbe() {
    const value = useSignInAgain(flow);
    useEffect(() => {
      signInAgain = value;
    });
    return null;
  }
  await act(async () => {
    renderer = create(<AgainProbe />);
  });
  await act(async () => {
    await signInAgain!();
  });
  expect(world.flushes).toBe(0);
  expect(flow.getState()).toMatchObject({ phase: 'confirm', reason: 'session_expired', counts: { pending: 1, dead: 0 } });
  expect(world.signedOut).toBe(false);
  flow.cancelSignOut();
});
