// useLists and its writing hooks (Historia 3.2) rendered with react-test-renderer over a real
// SQLite database (node:sqlite adapter): without a Reader they say db_unavailable; with one they
// read the Listas and whether this device downloaded them.
import { act, useEffect } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import * as sessionDatabase from '../../db/session-database';
import { useCreateList, useDeleteList, useLists, useRenameList, type ListsState } from '../use-lists';

const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

jest.mock('../../db/open-database', () => ({
  releaseTabLock: () => {},
  openReaderDatabase: async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- inside a jest.mock factory
    const { openNodeDatabase } = require('../../db/__tests__/node-database') as typeof import('../../db/__tests__/node-database');
    return { kind: 'local', db: openNodeDatabase() };
  },
}));
jest.mock('../../supabase/client', () => ({ getSupabase: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const hooks: {
  lists: ListsState | null;
  create: ReturnType<typeof useCreateList> | null;
  rename: ReturnType<typeof useRenameList> | null;
  remove: ReturnType<typeof useDeleteList> | null;
} = { lists: null, create: null, rename: null, remove: null };

function Probe() {
  const lists = useLists();
  const createList = useCreateList();
  const rename = useRenameList();
  const remove = useDeleteList();
  useEffect(() => {
    hooks.lists = lists;
    hooks.create = createList;
    hooks.rename = rename;
    hooks.remove = remove;
  });
  return null;
}

let renderer: ReactTestRenderer | null = null;

async function render() {
  await act(async () => {
    renderer = create(<Probe />);
  });
}

async function settle() {
  for (let i = 0; i < 10; i += 1) await act(async () => new Promise((resolve) => setTimeout(resolve, 5)));
}

afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = null;
  await sessionDatabase.closeSessionDatabase();
});

it('says db_unavailable without a Reader, for every write', async () => {
  await render();
  expect(hooks.lists).toMatchObject({ status: 'loading' });
  for (const result of [await hooks.create!('Para regalar'), await hooks.rename!('l', 'X'), await hooks.remove!('l')]) {
    expect(result).toMatchObject({ ok: false, error: { code: 'db_unavailable' } });
  }
});

it('reads the Listas and whether they were downloaded on this device', async () => {
  await sessionDatabase.openSessionDatabase(USER);
  await render();
  await settle();
  expect(hooks.lists).toMatchObject({ status: 'ready', value: { items: [], downloaded: false } });
  await act(async () => {
    await hooks.create!('Para regalar');
  });
  await settle();
  expect(hooks.lists).toMatchObject({
    status: 'ready',
    value: { items: [{ list: { name: 'Para regalar' }, nameConflict: false, refused: null }], downloaded: false },
  });
});
