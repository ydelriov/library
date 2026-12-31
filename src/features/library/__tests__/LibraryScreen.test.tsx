// Biblioteca with the data hooks simulated: the first download (Historia 2.5) pending or failed,
// with an empty or a partial list; the Chips de filtro and «Cambiar Estado» (Historia 2.7).
import '@/i18n';

import { act } from 'react';
import { AccessibilityInfo, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import type { ReadingStatus } from '@/domain/reading-status';
import { appError, err, ok } from '@/domain/result';
import type { LibraryEntry } from '@/domain/user-book';
import { hideToast, ToastHost } from '@/ui/Toast';

import { resetRememberedFilters } from '../library-filter';
import { LibraryScreen } from '../LibraryScreen';

const mockRetry = jest.fn();
const mockOpenBook = jest.fn();
const mockSetStatus = jest.fn();
const mockReadUserBook = jest.fn();
const mockState: {
  library: { status: 'ready'; value: LibraryEntry[] };
  pull: { state: 'pending' } | { state: 'done' } | { state: 'failed'; code: string };
  sync: { pending: number; dead: number; appOutdated: boolean; sessionExpired: boolean };
  database: { userId: string | null; mode: 'local' | 'online' };
  online: boolean;
  lists:
    | { status: 'ready'; value: { items: { list: { id: string; name: string }; nameConflict: boolean }[]; downloaded: boolean } }
    | { status: 'loading' };
} = {
  library: { status: 'ready', value: [] },
  pull: { state: 'pending' },
  sync: { pending: 0, dead: 0, appOutdated: false, sessionExpired: false },
  database: { userId: 'u', mode: 'local' },
  online: true,
  lists: { status: 'ready', value: { items: [], downloaded: true } },
};

jest.mock('@/data/hooks/use-user-book', () => ({
  useSetStatus: () => mockSetStatus,
  useReadUserBook: () => mockReadUserBook,
}));
jest.mock('@/data/hooks/use-database-mode', () => ({ useDatabaseState: () => mockState.database }));
jest.mock('@/data/hooks/use-connectivity', () => ({ useOnline: () => mockState.online }));

jest.mock('@/data/hooks/use-lists', () => ({
  useLists: () => ({ ...mockState.lists, reload: () => {} }),
}));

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
    loan: null,
  },
  title: 'Delirio',
  authors: ['Laura Restrepo'],
  publishedYear: 2004,
  coverUrl: null,
  language: 'es',
};

let renderer: ReactTestRenderer | null = null;

function tree() {
  return (
    <SafeAreaProvider initialMetrics={METRICS}>
      <LibraryScreen onAdd={() => {}} onOpen={mockOpenBook} />
      <ToastHost closeLabel="Cerrar" />
    </SafeAreaProvider>
  );
}

async function render() {
  await act(async () => {
    renderer = create(tree());
  });
}

/** Renders again with the current mock state (the hooks read it on render). */
async function rerender() {
  await act(async () => renderer!.update(tree()));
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
  mockState.database = { userId: 'u', mode: 'local' };
  mockState.online = true;
  mockState.lists = { status: 'ready', value: { items: [], downloaded: true } };
  mockRetry.mockClear();
  mockOpenBook.mockClear();
  mockSetStatus.mockReset();
  mockReadUserBook.mockReset();
  resetRememberedFilters();
});

afterEach(async () => {
  await act(async () => {
    hideToast();
    renderer?.unmount();
  });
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

function entry(id: string, title: string, status: ReadingStatus, authors: string[] = ['Laura Restrepo']): LibraryEntry {
  return { ...ENTRY, userBook: { ...ENTRY.userBook, id: `ub-${id}`, bookId: `b-${id}`, status }, title, authors };
}

/** The radio chip whose accessible name starts with `name` («Quiero, 2 Libros»). */
function chip(name: string): ReactTestInstance | undefined {
  return renderer!.root.findAll(
    (node) =>
      node.props.accessibilityRole === 'radio' &&
      typeof node.props.onPress === 'function' &&
      typeof node.props.accessibilityLabel === 'string' &&
      node.props.accessibilityLabel.startsWith(name),
  )[0];
}

function rowLabels(): string[] {
  return renderer!.root
    .findAll(
      (node) =>
        typeof node.type === 'string' &&
        node.props.testID === 'book-row' &&
        typeof node.props.onAccessibilityAction === 'function',
    )
    .map((node) => node.props.accessibilityLabel as string);
}

function row(title: string): ReactTestInstance {
  return renderer!.root.findAll(
    (node) =>
      node.props.testID === 'book-row' &&
      typeof node.props.onAccessibilityAction === 'function' &&
      String(node.props.accessibilityLabel).startsWith(title),
  )[0];
}

async function openSheet(title: string) {
  const target = row(title);
  expect(target.props.accessibilityActions).toEqual([
    { name: 'activate' },
    { name: 'changeStatus', label: 'Cambiar Estado' },
  ]);
  await act(async () => target.props.onAccessibilityAction({ nativeEvent: { actionName: 'changeStatus' } }));
}

function statusButton(label: string): ReactTestInstance {
  return renderer!.root.findAll(
    (node) =>
      node.props.accessibilityRole === 'button' &&
      node.props.accessibilityLabel === label &&
      'aria-pressed' in node.props &&
      typeof node.props.onPress === 'function',
  )[0];
}

describe('LibraryScreen: Chips de filtro and «Cambiar Estado» (Historia 2.7)', () => {
  const LIBRARY = [
    entry('1', 'Delirio', 'want'),
    entry('2', 'La perra', 'read', ['Pilar Quintana']),
    entry('3', 'Mandíbula', 'want', []),
  ];

  beforeEach(() => {
    mockState.pull = { state: 'done' };
    mockState.library = { status: 'ready', value: LIBRARY };
  });

  it('shows «Todos» chosen and a chip per Estado with its count (0 too)', async () => {
    await render();
    expect(chip('Todos')!.props.accessibilityLabel).toBe('Todos, 3 Libros');
    expect(chip('Todos')!.props.accessibilityState).toEqual({ checked: true });
    expect(chip('Quiero')!.props.accessibilityLabel).toBe('Quiero, 2 Libros');
    expect(chip('Leído')!.props.accessibilityLabel).toBe('Leído, 1 Libro');
    expect(chip('Tengo')!.props.accessibilityLabel).toBe('Tengo, 0 Libros');
    expect(chip('Abandonado')!.props.accessibilityLabel).toBe('Abandonado, 0 Libros');
    // Historia 3.1: «Prestados» last, a chip like the others.
    expect(chip('Prestados')!.props.accessibilityLabel).toBe('Prestados, 0 Libros');
    expect(rowLabels()).toEqual([
      'Delirio, de Laura Restrepo, Estado: Quiero',
      'La perra, de Pilar Quintana, Estado: Leído',
      'Mandíbula, Estado: Quiero',
    ]);
  });

  it('filters, announces the result and remembers the chip when the screen comes back', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await render();
    await act(async () => chip('Quiero')!.props.onPress());
    expect(chip('Quiero')!.props.accessibilityState).toEqual({ checked: true });
    expect(rowLabels()).toHaveLength(2);
    expect(announce).toHaveBeenCalledWith('2 Libros en Quiero');
    announce.mockRestore();

    await act(async () => renderer?.unmount());
    await render();
    expect(chip('Quiero')!.props.accessibilityState).toEqual({ checked: true });
    expect(rowLabels()).toHaveLength(2);
  });

  it('a chip without Libros says so, keeps the chips, and «Ver todos» goes back to «Todos»', async () => {
    await render();
    await act(async () => chip('Abandonado')!.props.onPress());
    expect(has('No tienes Libros en Abandonado.')).toBe(true);
    expect(chip('Todos')).toBeDefined();
    await act(async () => pressable('Ver todos')!.props.onPress());
    expect(chip('Todos')!.props.accessibilityState).toEqual({ checked: true });
    expect(rowLabels()).toHaveLength(3);
  });

  it('changes the Estado from the Hoja, shows the Toast with «Deshacer», and undoes', async () => {
    mockSetStatus.mockResolvedValue(ok({ userBookId: 'ub-1', change: 'status' }));
    await render();
    await openSheet('Delirio');
    expect(statusButton('Quiero').props['aria-pressed']).toBe(true);
    await act(async () => statusButton('Leyendo').props.onPress());
    expect(mockSetStatus).toHaveBeenCalledWith('b-1', 'reading');
    // The Hoja closed.
    expect(renderer!.root.findAll((node) => 'aria-pressed' in node.props)).toHaveLength(0);
    expect(has('Guardado en ')).toBe(true);
    // The list reads the change.
    mockState.library = { status: 'ready', value: [entry('1', 'Delirio', 'reading'), ...LIBRARY.slice(1)] };
    await rerender();
    const undo = pressable('Deshacer');
    expect(undo).toBeDefined();
    await act(async () => undo!.props.onPress());
    expect(mockSetStatus).toHaveBeenLastCalledWith('b-1', 'want');
    expect(mockSetStatus).toHaveBeenCalledTimes(2);
  });

  it('«Deshacer» does nothing when the Libro changed meanwhile, and says so', async () => {
    mockSetStatus.mockResolvedValue(ok({ userBookId: 'ub-1', change: 'status' }));
    await render();
    await openSheet('Delirio');
    await act(async () => statusButton('Leyendo').props.onPress());
    // Another change (another phone) put it in Leído.
    mockState.library = { status: 'ready', value: [entry('1', 'Delirio', 'read'), ...LIBRARY.slice(1)] };
    await rerender();
    await act(async () => pressable('Deshacer')!.props.onPress());
    expect(mockSetStatus).toHaveBeenCalledTimes(1);
    expect(has('Ese Libro cambió; no se deshizo.')).toBe(true);
  });

  it('«Deshacer» after the screen is gone reads the Libro again, and undoes only if it did not change', async () => {
    mockSetStatus.mockResolvedValue(ok({ userBookId: 'ub-1', change: 'status' }));
    await render();
    await openSheet('Delirio');
    await act(async () => statusButton('Leyendo').props.onPress());
    // The screen goes (the Toast outlives it); another phone moved the Libro meanwhile.
    const toast = () => pressable('Deshacer');
    const undo = toast()!.props.onPress;
    await act(async () => renderer!.update(<SafeAreaProvider initialMetrics={METRICS}><ToastHost closeLabel="Cerrar" /></SafeAreaProvider>));
    mockReadUserBook.mockResolvedValueOnce(ok({ ...ENTRY.userBook, bookId: 'b-1', status: 'read' }));
    await act(async () => undo());
    expect(mockReadUserBook).toHaveBeenCalledWith('b-1');
    expect(mockSetStatus).toHaveBeenCalledTimes(1);
    expect(has('Ese Libro cambió; no se deshizo.')).toBe(true);
  });

  it('«Deshacer» after the screen is gone writes the previous Estado when the Libro did not change', async () => {
    mockSetStatus.mockResolvedValue(ok({ userBookId: 'ub-1', change: 'status' }));
    await render();
    await openSheet('Delirio');
    await act(async () => statusButton('Leyendo').props.onPress());
    const undo = pressable('Deshacer')!.props.onPress;
    await act(async () => renderer!.update(<SafeAreaProvider initialMetrics={METRICS}><ToastHost closeLabel="Cerrar" /></SafeAreaProvider>));
    mockReadUserBook.mockResolvedValueOnce(ok({ ...ENTRY.userBook, bookId: 'b-1', status: 'reading' }));
    await act(async () => undo());
    expect(mockSetStatus).toHaveBeenLastCalledWith('b-1', 'want');
  });

  it('«Prestados» lists the Libros Prestados with who has them and since when (Historia 3.1)', async () => {
    const thisYear = new Date().getFullYear();
    const loaned = (item: LibraryEntry, since: string) => ({ ...item, userBook: { ...item.userBook, loan: { to: 'Ana', since } } });
    mockState.library = {
      status: 'ready',
      value: [
        loaned(entry('1', 'Delirio', 'read'), `${thisYear}-01-03`),
        entry('2', 'La perra', 'read', ['Pilar Quintana']),
        // A Prestado kept in Quiero (another phone): never shown.
        loaned(entry('3', 'Mandíbula', 'want', []), `${thisYear}-01-03`),
        loaned(entry('4', 'Los ejércitos', 'own'), '2025-12-24'),
      ],
    };
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await render();
    expect(chip('Prestados')!.props.accessibilityLabel).toBe('Prestados, 2 Libros');
    // Outside «Prestados» the rows say nothing of it.
    expect(has('Prestado a Ana')).toBe(false);
    await act(async () => chip('Prestados')!.props.onPress());
    expect(announce).toHaveBeenCalledWith('2 Libros prestados');
    announce.mockRestore();
    expect(rowLabels()).toEqual([
      'Delirio, de Laura Restrepo, Estado: Leído, Prestado a Ana desde el 3 de enero',
      'Los ejércitos, de Laura Restrepo, Estado: Tengo, Prestado a Ana desde el 24 de diciembre de 2025',
    ]);
    expect(has('Prestado a Ana desde el 3 de enero')).toBe(true);
  });

  it('«Prestados» without Libros says so', async () => {
    await render();
    await act(async () => chip('Prestados')!.props.onPress());
    expect(has('No tienes Libros prestados.')).toBe(true);
  });

  it('moving a Libro Prestado to Quiero says the Prestado went, and «Deshacer» gives both back', async () => {
    const ana = { to: 'Ana', since: '2026-12-30' };
    mockSetStatus.mockResolvedValueOnce(ok({ userBookId: 'ub-1', change: 'status', clearedLoan: ana }));
    mockSetStatus.mockResolvedValue(ok({ userBookId: 'ub-1', change: 'status' }));
    mockState.library = {
      status: 'ready',
      value: [{ ...entry('1', 'Delirio', 'read'), userBook: { ...entry('1', 'Delirio', 'read').userBook, loan: ana } }],
    };
    await render();
    await openSheet('Delirio');
    await act(async () => statusButton('Quiero').props.onPress());
    expect(mockSetStatus).toHaveBeenCalledWith('b-1', 'want');
    expect(has('Guardado en ')).toBe(true);
    expect(texts().join('')).toContain('. Se quitó el préstamo.');
    mockState.library = { status: 'ready', value: [entry('1', 'Delirio', 'want')] };
    await rerender();
    expect(pressable('Deshacer')!.props.accessibilityHint).toBe(
      'Vuelve al Estado anterior y lo marca otra vez como Prestado',
    );
    await act(async () => pressable('Deshacer')!.props.onPress());
    expect(mockSetStatus).toHaveBeenLastCalledWith('b-1', 'read', { restoreLoan: ana });
  });

  it('a failed «Deshacer» of a removed Prestado: «Reintentar» writes the Estado and the Prestado again', async () => {
    const ana = { to: 'Ana', since: '2026-12-30' };
    mockSetStatus
      .mockResolvedValueOnce(ok({ userBookId: 'ub-1', change: 'status', clearedLoan: ana }))
      .mockResolvedValueOnce(err(appError('db_write_failed')))
      .mockResolvedValue(ok({ userBookId: 'ub-1', change: 'status' }));
    mockState.library = {
      status: 'ready',
      value: [{ ...entry('1', 'Delirio', 'read'), userBook: { ...entry('1', 'Delirio', 'read').userBook, loan: ana } }],
    };
    await render();
    await openSheet('Delirio');
    await act(async () => statusButton('Quiero').props.onPress());
    mockState.library = { status: 'ready', value: [entry('1', 'Delirio', 'want')] };
    await rerender();
    await act(async () => pressable('Deshacer')!.props.onPress());
    expect(has('No pudimos guardar el cambio en este dispositivo.')).toBe(true);
    await act(async () => pressable('Reintentar')!.props.onPress());
    expect(mockSetStatus).toHaveBeenCalledTimes(3);
    expect(mockSetStatus).toHaveBeenLastCalledWith('b-1', 'read', { restoreLoan: ana });
  });

  it('«Deshacer» does not give back a Prestado when another one arrived meanwhile', async () => {
    const ana = { to: 'Ana', since: '2026-12-30' };
    mockSetStatus.mockResolvedValue(ok({ userBookId: 'ub-1', change: 'status', clearedLoan: ana }));
    mockState.library = {
      status: 'ready',
      value: [{ ...entry('1', 'Delirio', 'read'), userBook: { ...entry('1', 'Delirio', 'read').userBook, loan: ana } }],
    };
    await render();
    await openSheet('Delirio');
    await act(async () => statusButton('Quiero').props.onPress());
    const undo = pressable('Deshacer')!.props.onPress;
    // The screen goes; the download brought another Prestado (Luis).
    await act(async () => renderer!.update(<SafeAreaProvider initialMetrics={METRICS}><ToastHost closeLabel="Cerrar" /></SafeAreaProvider>));
    mockReadUserBook.mockResolvedValueOnce(
      ok({ ...ENTRY.userBook, bookId: 'b-1', status: 'want', loan: { to: 'Luis', since: '2026-12-31' } }),
    );
    await act(async () => undo());
    expect(mockSetStatus).toHaveBeenCalledTimes(1);
    expect(has('Ese Libro cambió; no se deshizo.')).toBe(true);
  });

  it('an «unchanged» result shows no Toast', async () => {
    mockSetStatus.mockResolvedValue(ok({ userBookId: 'ub-1', change: 'unchanged' }));
    await render();
    await openSheet('Delirio');
    await act(async () => statusButton('Leído').props.onPress());
    expect(mockSetStatus).toHaveBeenCalledTimes(1);
    expect(has('Guardado en ')).toBe(false);
  });

  it('another Reader on the screen gets «Todos» (or their own chip), not the previous one’s', async () => {
    await render();
    await act(async () => chip('Quiero')!.props.onPress());
    mockState.database = { userId: 'v', mode: 'local' };
    await rerender();
    expect(chip('Todos')!.props.accessibilityState).toEqual({ checked: true });
    await act(async () => chip('Leído')!.props.onPress());
    mockState.database = { userId: 'u', mode: 'local' };
    await rerender();
    expect(chip('Quiero')!.props.accessibilityState).toEqual({ checked: true });
  });

  it('a row that is gone from the Biblioteca when chosen writes nothing', async () => {
    await render();
    await openSheet('Delirio');
    mockState.library = { status: 'ready', value: LIBRARY.slice(1) };
    await rerender();
    await act(async () => statusButton('Leído').props.onPress());
    expect(mockSetStatus).not.toHaveBeenCalled();
  });

  it('a failure that would fail again offers no «Reintentar»', async () => {
    mockSetStatus.mockResolvedValueOnce(err(appError('library_row_missing')));
    await render();
    await openSheet('Delirio');
    await act(async () => statusButton('Leído').props.onPress());
    expect(has('Este Libro ya no está en tu Biblioteca.')).toBe(true);
    expect(pressable('Reintentar')).toBeUndefined();
  });

  it('choosing the same Estado writes nothing', async () => {
    await render();
    await openSheet('Delirio');
    await act(async () => statusButton('Quiero').props.onPress());
    expect(mockSetStatus).not.toHaveBeenCalled();
  });

  it('a failed write shows the notice with «Reintentar», which writes again', async () => {
    mockSetStatus.mockResolvedValueOnce(err(appError('db_write_failed')));
    mockSetStatus.mockResolvedValueOnce(ok({ userBookId: 'ub-1', change: 'status' }));
    await render();
    await openSheet('Delirio');
    await act(async () => statusButton('Leído').props.onPress());
    expect(has('No pudimos guardar el cambio en este dispositivo. Inténtalo de nuevo.')).toBe(true);
    await act(async () => pressable('Reintentar')!.props.onPress());
    expect(mockSetStatus).toHaveBeenCalledTimes(2);
    expect(mockSetStatus).toHaveBeenLastCalledWith('b-1', 'read');
    expect(has('No pudimos guardar el cambio en este dispositivo.')).toBe(false);
  });

  it('online only without connection: says why and «Cambiar Estado» does nothing', async () => {
    mockState.database = { userId: 'u', mode: 'online' };
    mockState.online = false;
    await render();
    expect(has('Sin conexión: no puedes guardar cambios ahora.')).toBe(true);
    const swipeAction = renderer!.root.findAll(
      (node) => node.props.testID === 'book-row-swipe-action' && typeof node.props.onPress === 'function',
    )[0];
    expect(swipeAction.props.accessibilityState).toEqual({ disabled: true });
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await openSheet('Delirio');
    // The screen reader hears why.
    expect(announce).toHaveBeenCalledWith('Sin conexión: no puedes guardar cambios ahora.');
    announce.mockRestore();
    expect(renderer!.root.findAll((node) => 'aria-pressed' in node.props)).toHaveLength(0);
    expect(mockSetStatus).not.toHaveBeenCalled();
  });
});

describe('LibraryScreen: opening the Ficha (Historia 2.8)', () => {
  beforeEach(() => {
    mockState.pull = { state: 'done' };
    mockState.library = { status: 'ready', value: [entry('1', 'Delirio', 'want'), entry('2', 'La perra', 'read')] };
  });

  it('a tap on a row opens its Ficha, and so does the screen reader’s activation', async () => {
    await render();
    const open = renderer!.root.findAll(
      (node) => node.props.testID === 'book-row-open' && typeof node.props.onPress === 'function',
    );
    await act(async () => open[1].props.onPress());
    expect(mockOpenBook).toHaveBeenCalledWith('b-2');
    expect(row('Delirio').props.accessibilityRole).toBe('button');
    expect(row('Delirio').props.accessibilityHint).toBe('Abre la Ficha del libro');
    await act(async () => row('Delirio').props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }));
    expect(mockOpenBook).toHaveBeenLastCalledWith('b-1');
    // «Cambiar Estado» does not open it.
    await openSheet('Delirio');
    expect(mockOpenBook).toHaveBeenCalledTimes(2);
  });
});

describe('LibraryScreen: the «Mis Listas» row (Historia 3.2)', () => {
  const mockOpenLists = jest.fn();
  const mockCreateList = jest.fn();
  const lists = (...names: string[]) => ({
    status: 'ready' as const,
    value: {
      items: names.map((name, index) => ({ list: { id: `l-${index}`, name }, nameConflict: false })),
      downloaded: true,
    },
  });

  async function renderWithLists() {
    await act(async () => {
      renderer = create(
        <SafeAreaProvider initialMetrics={METRICS}>
          <LibraryScreen
            onAdd={() => {}}
            onOpen={mockOpenBook}
            onOpenLists={mockOpenLists}
            onCreateList={mockCreateList}
            listsHref="/listas"
          />
        </SafeAreaProvider>,
      );
    });
  }

  const listsRow = () =>
    renderer!.root.findAll(
      (node) => node.props.testID === 'lists-row' && node.props.onPress && node.props.accessibilityRole,
    )[0];

  beforeEach(() => {
    mockState.pull = { state: 'done' };
    mockState.library = { status: 'ready', value: [entry('1', 'Delirio', 'want')] };
    mockOpenLists.mockClear();
    mockCreateList.mockClear();
  });

  it('writes the names of the Listas and opens Mis Listas', async () => {
    mockState.lists = lists('Club de lectura', 'Para regalar');
    await renderWithLists();
    expect(has('Mis Listas')).toBe(true);
    expect(has('Club de lectura, Para regalar')).toBe(true);
    expect(listsRow().props.accessibilityLabel).toBe('Mis Listas, 2 Listas: Club de lectura, Para regalar');
    expect(listsRow().props.accessibilityRole).toBe('link');
    expect(listsRow().props.href).toBe('/listas');
    await act(async () => listsRow().props.onPress({}));
    expect(mockOpenLists).toHaveBeenCalledTimes(1);
  });

  it('waits for the first download of Listas instead of a false «Crear una Lista»', async () => {
    mockState.lists = { status: 'ready', value: { items: [], downloaded: false } };
    await renderWithLists();
    expect(listsRow().props.accessibilityLabel).toBe('Mis Listas: Trayendo tus Listas…');
    await act(async () => listsRow().props.onPress({}));
    expect(mockOpenLists).toHaveBeenCalled();
    expect(mockCreateList).not.toHaveBeenCalled();
  });

  it('a Lista refused for its name has its own notice, leading to Mis Listas', async () => {
    mockState.sync = { pending: 0, dead: 2, deadListNames: 1, appOutdated: false, sessionExpired: false } as never;
    await renderWithLists();
    expect(has('Una Lista no se pudo guardar con ese nombre. Cámbiale el nombre en Mis Listas.')).toBe(true);
    // The other refusal keeps the general notice.
    expect(has('Algunos cambios no se pudieron guardar en tu cuenta')).toBe(true);
    await act(async () => pressable('Abrir Mis Listas')!.props.onPress({}));
    expect(mockOpenLists).toHaveBeenCalled();
  });

  it('counts the Listas past the third', async () => {
    mockState.lists = lists('A', 'B', 'C', 'D', 'E');
    await renderWithLists();
    expect(has('A, B, C y 2 más')).toBe(true);
  });

  it('without Listas says «Crear una Lista», which opens Mis Listas with the Hoja', async () => {
    await renderWithLists();
    expect(listsRow().props.accessibilityLabel).toBe('Crear una Lista');
    await act(async () => listsRow().props.onPress({}));
    expect(mockCreateList).toHaveBeenCalledTimes(1);
    expect(mockOpenLists).not.toHaveBeenCalled();
  });

  it('is not shown while the Listas load, nor in an empty Biblioteca without Listas', async () => {
    mockState.lists = { status: 'loading' };
    await renderWithLists();
    expect(listsRow()).toBeUndefined();
    mockState.lists = { status: 'ready', value: { items: [], downloaded: true } };
    mockState.library = { status: 'ready', value: [] };
    await act(async () => renderer!.unmount());
    await renderWithLists();
    expect(listsRow()).toBeUndefined();
    expect(has('Tu Biblioteca está vacía.')).toBe(true);
    // With Listas, an empty Biblioteca still opens them.
    mockState.lists = lists('Para regalar');
    await act(async () => renderer!.unmount());
    await renderWithLists();
    expect(listsRow()).toBeDefined();
  });
});
