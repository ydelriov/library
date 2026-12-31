// The Escáner with its camera simulated (ScannerCamera is the only piece that touches expo-camera):
// a valid read, a code that is not an ISBN, a Libro already in the Biblioteca, not found (with the
// event), without connection and without the camera permission.
import '@/i18n';

import { act } from 'react';
import { Linking, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import type { CatalogBook } from '@/domain/catalog';
import { appError, err, ok } from '@/domain/result';

import { ScannerScreen } from '../ScannerScreen';

type CameraProps = {
  paused: boolean;
  torch: boolean;
  onScanned: (data: string) => void;
  onPermissionChange: (permission: 'checking' | 'granted' | 'denied') => void;
};

const mockCamera: { props: CameraProps | null } = { props: null };
const mockLookup = jest.fn();
const mockReadUserBook = jest.fn();
const mockTrack = jest.fn();
const mockShowToast = jest.fn();
const mockFeedback = jest.fn();
const mockSignInAgain = jest.fn();

jest.mock('../ScannerCamera', () => ({
  ScannerCamera: (props: CameraProps) => {
    mockCamera.props = props;
    return null;
  },
}));
jest.mock('../scan-feedback', () => ({ scanFeedback: () => mockFeedback() }));
jest.mock('@/data/catalog/catalog', () => ({ lookupIsbn: (...args: unknown[]) => mockLookup(...args) }));
jest.mock('@/data/hooks/use-user-book', () => ({ useReadUserBook: () => mockReadUserBook }));
jest.mock('@/data/analytics/events', () => ({ track: (...args: unknown[]) => mockTrack(...args) }));
jest.mock('@/data/hooks/use-sync-status', () => ({ useSignInAgain: () => mockSignInAgain }));
jest.mock('@/data/hooks/use-sign-out', () => ({ useSignOut: () => ({ state: { phase: 'idle' } }) }));
jest.mock('@/ui/Toast', () => ({ showToast: (...args: unknown[]) => mockShowToast(...args) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ISBN = '9789584271136';
const BOOK: CatalogBook = {
  id: '41149475-6937-55d4-8678-44aaea2d66b2',
  isbn13: ISBN,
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

const onClose = jest.fn();
const onTypeIsbn = jest.fn();
const onCreate = jest.fn();
const onOpenBook = jest.fn();
let renderer: ReactTestRenderer | null = null;

async function render(permission: 'checking' | 'granted' | 'denied' = 'granted') {
  await act(async () => {
    renderer = create(
      <SafeAreaProvider initialMetrics={METRICS}>
        <ScannerScreen
          onClose={onClose}
          onTypeIsbn={onTypeIsbn}
          onCreate={onCreate}
          onOpenBook={onOpenBook}
          renderBook={(book, onSaved) => (
            <Text accessibilityLabel="Guardar" onPress={onSaved}>{`Resultado: ${book.title}`}</Text>
          )}
        />
      </SafeAreaProvider>,
    );
  });
  await act(async () => mockCamera.props!.onPermissionChange(permission));
}

async function scan(data: string) {
  await act(async () => mockCamera.props!.onScanned(data));
}

function pressable(label: string): ReactTestInstance | undefined {
  return renderer!.root.findAll(
    (node) => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function',
  )[0];
}

function texts(): string[] {
  return renderer!.root.findAllByType(Text).map((node) => String(node.props.children));
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCamera.props = null;
  mockReadUserBook.mockResolvedValue(ok(null));
});

afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = null;
});

describe('ScannerScreen', () => {
  it('always offers «Cerrar», «Linterna» and «Escribir ISBN»', async () => {
    await render();
    expect(pressable('Cerrar')).toBeDefined();
    expect(pressable('Escribir ISBN')).toBeDefined();
    await act(async () => pressable('Linterna')!.props.onPress());
    expect(mockCamera.props!.torch).toBe(true);
    expect(pressable('Linterna')!.props.accessibilityState).toMatchObject({ selected: true });
    await act(async () => pressable('Escribir ISBN')!.props.onPress());
    expect(onTypeIsbn).toHaveBeenCalledTimes(1);
  });

  it('reads an ISBN: pauses the camera, looks it up, shows the Libro and goes on after closing', async () => {
    mockLookup.mockResolvedValue(ok({ book: BOOK, source: 'cache' }));
    await render();
    await scan(ISBN);
    expect(mockLookup).toHaveBeenCalledWith(ISBN);
    expect(mockFeedback).toHaveBeenCalledTimes(1);
    expect(mockReadUserBook).toHaveBeenCalledWith(BOOK.id);
    expect(mockCamera.props!.paused).toBe(true);
    expect(texts()).toContain('Encontramos este libro');
    expect(texts()).toContain(`Resultado: ${BOOK.title}`);
    // Announced to screen readers.
    expect(texts()).toContain(`Encontramos «${BOOK.title}».`);

    // One result at a time: more reads meanwhile do nothing.
    await scan('9791032305690');
    expect(mockLookup).toHaveBeenCalledTimes(1);

    // Saving (from the Hoja de Resultado) closes the Escáner.
    await act(async () => pressable('Guardar')!.props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('goes on scanning when the result closes, ignoring the same code a moment', async () => {
    mockLookup.mockResolvedValue(ok({ book: BOOK, source: 'cache' }));
    await render();
    await scan(ISBN);
    const closes = renderer!.root.findAll(
      (node) => node.props.accessibilityLabel === 'Cerrar' && typeof node.props.onPress === 'function',
    );
    // The last «Cerrar» is the Hoja's.
    await act(async () => closes[closes.length - 1].props.onPress());
    expect(mockCamera.props!.paused).toBe(false);
    await scan(ISBN);
    expect(mockLookup).toHaveBeenCalledTimes(1);
    await scan('9791032305690');
    expect(mockLookup).toHaveBeenCalledTimes(2);
  });

  it('ignores a code that is not an ISBN, says so and keeps scanning', async () => {
    await render();
    await scan('7702004003508');
    expect(mockLookup).not.toHaveBeenCalled();
    expect(texts()).toContain('Ese código no es un ISBN.');
    expect(mockCamera.props!.paused).toBe(false);
  });

  it('opens the Ficha with a Toast when the Libro is already in the Biblioteca', async () => {
    mockLookup.mockResolvedValue(ok({ book: BOOK, source: 'cache' }));
    mockReadUserBook.mockResolvedValue(ok({ bookId: BOOK.id, status: 'own' }));
    await render();
    await scan(ISBN);
    expect(mockShowToast).toHaveBeenCalledWith('Ya está en tu Biblioteca');
    expect(onOpenBook).toHaveBeenCalledWith(BOOK.id);
    expect(texts()).not.toContain(`Resultado: ${BOOK.title}`);
  });

  it('not found: offers «Crearlo a mano» with the ISBN and records scan_unresolved without it', async () => {
    mockLookup.mockResolvedValue(err(appError('catalog_not_found')));
    await render();
    await scan(ISBN);
    expect(texts()).toContain('No encontramos este ISBN');
    expect(mockTrack).toHaveBeenCalledWith('scan_unresolved', {});
    await act(async () => pressable('Crearlo a mano')!.props.onPress());
    expect(onCreate).toHaveBeenCalledWith(ISBN);
  });

  it('without connection: says so and offers «Crearlo a mano» with the ISBN read', async () => {
    mockLookup.mockResolvedValue(err(appError('catalog_network')));
    await render();
    await scan(ISBN);
    expect(texts()).toContain('Sin conexión');
    expect(mockTrack).not.toHaveBeenCalled();
    expect(pressable('Reintentar')).toBeDefined();
    await act(async () => pressable('Crearlo a mano')!.props.onPress());
    expect(onCreate).toHaveBeenCalledWith(ISBN);
  });

  it('without the camera permission: explains, «Abrir ajustes» and «Escribir ISBN»', async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    await render('denied');
    expect(texts()).toContain('Readi no puede usar la cámara');
    expect(pressable('Linterna')).toBeUndefined();
    await act(async () => pressable('Abrir ajustes')!.props.onPress());
    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(pressable('Escribir ISBN')).toBeDefined();
  });
});
