// useProfile rendered with react-test-renderer over a real SQLite database (node:sqlite adapter).
import { act, useEffect } from 'react';
import { Text } from 'react-native';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import type { Profile } from '@/domain/profile';

import * as sessionDatabase from '../../db/session-database';
import { useProfile } from '../use-profile';

const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

jest.mock('../../db/open-database', () => ({
  releaseTabLock: () => {},
  openReaderDatabase: async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- inside a jest.mock factory
    const { openNodeDatabase } = require('../../db/__tests__/node-database') as typeof import('../../db/__tests__/node-database');
    return { kind: 'local', db: openNodeDatabase() };
  },
}));

const mockRemote: { row: unknown } = { row: null };

jest.mock('../../supabase/client', () => ({
  getSupabase: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          is: () => ({
            abortSignal: () => ({
              maybeSingle: async () => ({ data: mockRemote.row, error: null, status: 200 }),
            }),
          }),
        }),
      }),
    }),
  }),
}));

function profile(country: Profile['country'], serverSeq: number): Profile {
  return {
    id: USER,
    country,
    createdAt: '2026-12-29T10:00:00.000Z',
    clientUpdatedAt: '2026-12-29T10:00:00.000Z',
    fieldClock: {},
    serverSeq,
    deletedAt: null,
  };
}

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let renderer: ReactTestRenderer | null;
// The hook's last answer, for calling `reload` from the test.
const latest: { current: ReturnType<typeof useProfile> | null } = { current: null };

function Probe() {
  const state = useProfile();
  useEffect(() => {
    latest.current = state;
  });
  return <Text>{state.status === 'ready' ? (state.profile?.country ?? 'none') : state.status}</Text>;
}

function shown(): string {
  return renderer?.root.findByType(Text).props.children as string;
}

async function render() {
  await act(async () => {
    renderer = create(<Probe />);
  });
}

async function waitForText(text: string) {
  for (let i = 0; i < 100; i += 1) {
    if (shown() === text) return;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
  throw new Error(`expected "${text}", got "${shown()}"`);
}

beforeEach(() => {
  mockRemote.row = null;
  renderer = null;
});

afterEach(async () => {
  await act(async () => renderer?.unmount());
  await sessionDatabase.closeSessionDatabase();
});

describe('useProfile', () => {
  it('shows the stored country and the new one after the profiles table changes', async () => {
    await sessionDatabase.openSessionDatabase(USER);
    // Bring the first profile in, as the onboarding check does.
    await sessionDatabase.storeProfile(profile('MX', 1));
    await render();
    await waitForText('MX');

    // A newer profile saved through the local repository: the bus makes the hook read again.
    await act(async () => {
      await sessionDatabase.storeProfile(profile('PE', 2));
    });
    await waitForText('PE');
  });

  it('is loading while no Reader is open, and recovers with reload', async () => {
    await render();
    expect(shown()).toBe('loading');

    await act(async () => {
      await sessionDatabase.openSessionDatabase(USER);
    });
    // No local row and none in Supabase yet.
    await waitForText('none');
    mockRemote.row = {
      id: USER,
      country: 'CL',
      created_at: '2026-12-29T10:00:00.000Z',
      client_updated_at: '2026-12-29T10:00:00.000Z',
      field_clock: {},
      server_seq: 1,
      deleted_at: null,
    };
    await act(async () => latest.current?.reload());
    await waitForText('CL');
  });
});
