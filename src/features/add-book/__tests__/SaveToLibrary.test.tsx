// SaveToLibrary with the data hooks simulated: what the Reader sees when saving fails, while the
// saved Estado loads, and when it cannot be read.
import '@/i18n';

import { act } from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import type { CatalogBook } from '@/domain/catalog';
import { appError, err, ok } from '@/domain/result';

import { SaveToLibrary } from '../SaveToLibrary';

const mockUserBook: { state: Record<string, unknown> } = { state: { status: 'ready', value: null } };
const mockSave = jest.fn();
const mockReload = jest.fn();
const mockShowToast = jest.fn();

jest.mock('@/data/hooks/use-user-book', () => ({
  useUserBook: () => ({ ...mockUserBook.state, reload: mockReload }),
  useSaveBook: () => mockSave,
}));

jest.mock('@/ui/Toast', () => ({ showToast: (...args: unknown[]) => mockShowToast(...args) }));

const mockNetwork = { mode: 'local' as 'local' | 'online', online: true };

jest.mock('@/data/hooks/use-database-mode', () => ({
  useDatabaseState: () => ({ userId: 'u', mode: mockNetwork.mode, onlineReason: null }),
}));

jest.mock('@/data/hooks/use-connectivity', () => ({ useOnline: () => mockNetwork.online }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

let renderer: ReactTestRenderer | null = null;
const onSaved = jest.fn();

async function render() {
  await act(async () => {
    renderer = create(
      <SafeAreaProvider initialMetrics={METRICS}>
        <SaveToLibrary book={BOOK} onSaved={onSaved} />
      </SafeAreaProvider>,
    );
  });
}

function pressable(label: string): ReactTestInstance {
  return renderer!.root.findAll(
    (node) => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function',
  )[0];
}

function texts(): string[] {
  return renderer!.root.findAllByType(Text).map((node) => String(node.props.children));
}

function checked(): string[] {
  return renderer!.root
    .findAll((node) => node.props.accessibilityRole === 'radio' && typeof node.props.onPress === 'function')
    .filter((node) => node.props.accessibilityState?.checked)
    .map((node) => node.props.accessibilityLabel);
}

beforeEach(() => {
  mockUserBook.state = { status: 'ready', value: null };
  mockNetwork.mode = 'local';
  mockNetwork.online = true;
  mockSave.mockReset();
  mockReload.mockReset();
  mockShowToast.mockReset();
  onSaved.mockReset();
});

afterEach(async () => {
  await act(async () => renderer?.unmount());
});

describe('SaveToLibrary', () => {
  it('shows the error and Reintentar when saving fails, without Toast and without closing', async () => {
    mockSave.mockResolvedValue(err(appError('db_write_failed')));
    await render();
    await act(async () => pressable('Guardar').props.onPress());
    expect(mockSave).toHaveBeenCalledWith(BOOK, 'want');
    expect(texts()).toContain('No pudimos guardar el cambio en este dispositivo. Inténtalo de nuevo.');
    expect(pressable('Reintentar')).toBeDefined();
    expect(mockShowToast).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('saves once on a double press, then shows the Toast and closes', async () => {
    let resolve: (value: unknown) => void = () => {};
    mockSave.mockReturnValue(new Promise((done) => (resolve = done)));
    await render();
    await act(async () => {
      pressable('Guardar').props.onPress();
      pressable('Guardar').props.onPress();
    });
    expect(mockSave).toHaveBeenCalledTimes(1);
    await act(async () => resolve(ok({ userBookId: 'x', change: 'created' })));
    expect(mockShowToast).toHaveBeenCalledWith('Guardado en Quiero.', 'Quiero');
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('says «Ya estaba en…» when the Estado did not change', async () => {
    mockUserBook.state = { status: 'ready', value: { status: 'own' } };
    mockSave.mockResolvedValue(ok({ userBookId: 'x', change: 'unchanged' }));
    await render();
    expect(checked()).toEqual(['Tengo']);
    await act(async () => pressable('Guardar').props.onPress());
    expect(mockShowToast).toHaveBeenCalledWith('Ya estaba en Tengo.', 'Tengo');
  });

  it('chooses nothing and does not save while the saved Estado loads', async () => {
    mockUserBook.state = { status: 'loading' };
    await render();
    expect(checked()).toEqual([]);
    expect(pressable('Guardar').props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => pressable('Guardar').props.onPress());
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('does not save when the saved Estado cannot be read, and Reintentar reads it again', async () => {
    mockUserBook.state = { status: 'error', code: 'db_unavailable' };
    await render();
    expect(pressable('Guardar').props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => pressable('Guardar').props.onPress());
    expect(mockSave).not.toHaveBeenCalled();
    await act(async () => pressable('Reintentar').props.onPress());
    expect(mockReload).toHaveBeenCalled();
  });

  it('online only and without connection: «Guardar» is disabled with «Sin conexión…» as its reason', async () => {
    mockNetwork.mode = 'online';
    mockNetwork.online = false;
    mockUserBook.state = { status: 'error', code: 'sync_network' };
    await render();
    const reason = 'Sin conexión: no puedes guardar cambios ahora.';
    expect(texts()).toContain(reason);
    // The read error is not shown twice: the offline notice says it all.
    expect(texts()).not.toContain('No hay conexión. Revisa tu internet e inténtalo de nuevo.');
    expect(pressable('Guardar').props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => pressable('Guardar').props.onPress());
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('online only with connection: saves through the server like on the phone', async () => {
    mockNetwork.mode = 'online';
    mockSave.mockResolvedValue(ok({ userBookId: 'x', change: 'created' }));
    await render();
    await act(async () => pressable('Guardar').props.onPress());
    expect(mockSave).toHaveBeenCalledWith(BOOK, 'want');
    expect(onSaved).toHaveBeenCalled();
  });

  it('changes nothing after unmount when a save answers late', async () => {
    let resolve: (value: unknown) => void = () => {};
    mockSave.mockReturnValue(new Promise((done) => (resolve = done)));
    await render();
    await act(async () => pressable('Guardar').props.onPress());
    await act(async () => renderer?.unmount());
    renderer = null;
    await act(async () => resolve(ok({ userBookId: 'x', change: 'created' })));
    expect(mockShowToast).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });
});
