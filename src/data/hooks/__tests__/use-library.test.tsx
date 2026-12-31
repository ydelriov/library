// useLibrary, useUserBook and useSaveBook rendered with react-test-renderer over a real SQLite
// database (node:sqlite adapter), and in online mode (no local database: a fake Supabase server).
import { act, useEffect } from 'react';
import { Text } from 'react-native';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import type { CatalogBook } from '@/domain/catalog';

import * as sessionDatabase from '../../db/session-database';
import { createFakeRemote, type FakeRemote } from '../../repositories/__tests__/fake-remote';
import { useLibrary } from '../use-library';
import { useSaveBook, useUserBook } from '../use-user-book';

const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

const mockOpen: { kind: 'local' | 'unsupported' } = { kind: 'local' };

jest.mock('../../db/open-database', () => ({
  releaseTabLock: () => {},
  openReaderDatabase: async () => {
    if (mockOpen.kind === 'unsupported') return { kind: 'unsupported' };
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- inside a jest.mock factory
    const { openNodeDatabase } = require('../../db/__tests__/node-database') as typeof import('../../db/__tests__/node-database');
    return { kind: 'local', db: openNodeDatabase() };
  },
}));

const mockSupabase: { remote: FakeRemote | null } = { remote: null };

jest.mock('../../supabase/client', () => ({ getSupabase: () => mockSupabase.remote?.client ?? null }));

const BOOK: CatalogBook = {
  id: '41149475-6937-55d4-8678-44aaea2d66b2',
  isbn13: '9789584271136',
  title: 'Lo que no tiene nombre',
  subtitle: null,
  authors: ['Piedad Bonnett'],
  publisher: 'Alfaguara',
  publishedYear: 2013,
  pageCount: 136,
  coverUrl: null,
  language: 'es',
};

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let renderer: ReactTestRenderer | null;
const save: { current: ReturnType<typeof useSaveBook> | null } = { current: null };

function Probe() {
  const library = useLibrary();
  const userBook = useUserBook(BOOK.id);
  const saveBook = useSaveBook();
  useEffect(() => {
    save.current = saveBook;
  });
  const libraryText =
    library.status === 'ready'
      ? library.value.map((entry) => `${entry.title}:${entry.userBook.status}`).join(',') || 'empty'
      : library.status;
  const userBookText = userBook.status === 'ready' ? (userBook.value?.status ?? 'none') : userBook.status;
  return <Text>{`${libraryText}|${userBookText}`}</Text>;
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
  mockOpen.kind = 'local';
  renderer = null;
});

afterEach(async () => {
  await act(async () => renderer?.unmount());
  await sessionDatabase.closeSessionDatabase();
});

describe('useLibrary and useUserBook', () => {
  it('are loading without a Reader, then read the empty Biblioteca', async () => {
    await render();
    expect(shown()).toBe('loading|loading');
    await act(async () => {
      await sessionDatabase.openSessionDatabase(USER);
    });
    await waitForText('empty|none');
  });

  it('refresh by themselves when a Libro is saved and its Estado changes', async () => {
    await sessionDatabase.openSessionDatabase(USER);
    await render();
    await waitForText('empty|none');

    let result: Awaited<ReturnType<ReturnType<typeof useSaveBook>>> | undefined;
    await act(async () => {
      result = await save.current!(BOOK, 'own');
    });
    expect(result).toMatchObject({ ok: true, value: { change: 'created' } });
    await waitForText('Lo que no tiene nombre:own|own');

    await act(async () => {
      await save.current!(BOOK, 'read');
    });
    await waitForText('Lo que no tiene nombre:read|read');
  });

  it('read from the server in online mode, and refresh by themselves after saving through sync_push', async () => {
    mockOpen.kind = 'unsupported';
    const remote = createFakeRemote(USER);
    remote.books.set(BOOK.id, {
      id: BOOK.id,
      title: BOOK.title,
      published_year: 2013,
      cover_url: null,
      language: 'es',
      authors: ['Piedad Bonnett'],
    });
    mockSupabase.remote = remote;
    try {
      await sessionDatabase.openSessionDatabase(USER);
      await render();
      await waitForText('empty|none');
      let result: Awaited<ReturnType<ReturnType<typeof useSaveBook>>> | undefined;
      await act(async () => {
        result = await save.current!(BOOK, 'own');
      });
      expect(result).toMatchObject({ ok: true, value: { change: 'created' } });
      expect(remote.pushes).toHaveLength(1);
      await waitForText('Lo que no tiene nombre:own|own');
      // Without connection the reads fail (the screens offer «Reintentar»).
      remote.offline = true;
      await act(async () => {
        result = await save.current!(BOOK, 'read');
      });
      expect(result).toMatchObject({ ok: false, error: { code: 'sync_network' } });
    } finally {
      mockSupabase.remote = null;
    }
  });

  it('never show the Biblioteca of a Reader who signed out', async () => {
    await sessionDatabase.openSessionDatabase(USER);
    await render();
    await waitForText('empty|none');
    await act(async () => {
      await save.current!(BOOK, 'want');
    });
    await waitForText('Lo que no tiene nombre:want|want');
    await act(async () => {
      await sessionDatabase.closeSessionDatabase();
    });
    await waitForText('loading|loading');
  });
});
