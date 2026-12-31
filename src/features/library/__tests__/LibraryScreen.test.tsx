// Biblioteca with the data hooks simulated: the first download (Historia 2.5) pending or failed,
// with an empty or a partial list.
import '@/i18n';

import { act } from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import type { LibraryEntry } from '@/domain/user-book';

import { LibraryScreen } from '../LibraryScreen';

const mockRetry = jest.fn();
const mockState: {
  library: { status: 'ready'; value: LibraryEntry[] };
  pull: { state: 'pending' } | { state: 'done' } | { state: 'failed'; code: string };
  sync: { pending: number; dead: number; appOutdated: boolean; sessionExpired: boolean };
} = {
  library: { status: 'ready', value: [] },
  pull: { state: 'pending' },
  sync: { pending: 0, dead: 0, appOutdated: false, sessionExpired: false },
};

jest.mock('@/data/hooks/use-library', () => ({
  useLibrary: () => ({ ...mockState.library, reload: () => {} }),
}));

jest.mock('@/data/hooks/use-sync-status', () => ({
  useSyncStatus: () => mockState.sync,
  useSignInAgain: () => async () => {},
  useInitialPull: () => ({ ...mockState.pull, retry: mockRetry }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const ENTRY: LibraryEntry = {
  userBook: {
    id: 'ub-1',
    userId: 'u',
    bookId: 'b-1',
    status: 'own',
    createdAt: '2026-12-30T10:00:00.000Z',
    clientUpdatedAt: '2026-12-30T10:00:00.000Z',
    fieldClock: {},
    serverSeq: 1,
    deletedAt: null,
  },
  title: 'Delirio',
  authors: ['Laura Restrepo'],
  publishedYear: 2004,
  coverUrl: null,
  language: 'es',
};

let renderer: ReactTestRenderer | null = null;

async function render() {
  await act(async () => {
    renderer = create(
      <SafeAreaProvider initialMetrics={METRICS}>
        <LibraryScreen onAdd={() => {}} />
      </SafeAreaProvider>,
    );
  });
}

function texts(): string[] {
  return renderer!.root.findAllByType(Text).map((node) => String(node.props.children));
}

function pressable(label: string): ReactTestInstance | undefined {
  return renderer!.root.findAll(
    (node) => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function',
  )[0];
}

const has = (part: string) => texts().some((text) => text.includes(part));

beforeEach(() => {
  mockState.library = { status: 'ready', value: [] };
  mockState.pull = { state: 'pending' };
  mockState.sync = { pending: 0, dead: 0, appOutdated: false, sessionExpired: false };
  mockRetry.mockClear();
});

afterEach(async () => {
  await act(async () => renderer?.unmount());
});

describe('LibraryScreen and the first download', () => {
  it('shows «Trayendo tu Biblioteca…» instead of a false empty state while it is pending', async () => {
    await render();
    expect(has('Trayendo tu Biblioteca…')).toBe(true);
    expect(has('Tu Biblioteca está vacía.')).toBe(false);
  });

  it('shows the Libros already there with «Trayendo…» above them (partial list)', async () => {
    mockState.library = { status: 'ready', value: [ENTRY] };
    await render();
    expect(has('Trayendo tu Biblioteca…')).toBe(true);
    expect(has('Delirio')).toBe(true);
  });

  it('says why it failed, offers Reintentar and keeps «Agregar» when empty', async () => {
    mockState.pull = { state: 'failed', code: 'sync_network' };
    await render();
    expect(has('No pudimos traer tu Biblioteca. Revisa tu conexión e inténtalo de nuevo.')).toBe(true);
    expect(has('Tu Biblioteca está vacía.')).toBe(true);
    expect(pressable('Agregar un libro')).toBeDefined();
    await act(async () => pressable('Reintentar')!.props.onPress());
    expect(mockRetry).toHaveBeenCalledTimes(1);
  });

  it('keeps the list with the failure notice when some Libros are there', async () => {
    mockState.library = { status: 'ready', value: [ENTRY] };
    mockState.pull = { state: 'failed', code: 'sync_unknown' };
    await render();
    expect(has('No pudimos traer tu Biblioteca. Inténtalo de nuevo.')).toBe(true);
    expect(has('Delirio')).toBe(true);
  });

  it('with an expired session says the Biblioteca could not be brought, without Reintentar', async () => {
    mockState.pull = { state: 'failed', code: 'sync_unknown' };
    mockState.sync = { ...mockState.sync, sessionExpired: true };
    await render();
    expect(has('No pudimos traer tu Biblioteca. Tu sesión venció: vuelve a entrar para traerla.')).toBe(true);
    expect(pressable('Volver a entrar')).toBeDefined();
    expect(pressable('Reintentar')).toBeUndefined();
  });

  it('shows the plain empty state once the first download is done', async () => {
    mockState.pull = { state: 'done' };
    await render();
    expect(has('Tu Biblioteca está vacía.')).toBe(true);
    expect(has('Trayendo')).toBe(false);
  });
});
