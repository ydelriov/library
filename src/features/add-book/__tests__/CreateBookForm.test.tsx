// «Crear Libro» with the data hooks simulated: required fields and the ISBN checked on sending and
// on leaving the field, the Libro sent with its Estado and photo, and the reasons it cannot save.
import '@/i18n';

import { act } from 'react';
import { Text, TextInput } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import { appError, err, ok } from '@/domain/result';

import { CreateBookForm } from '../CreateBookForm';

const mockCreate = jest.fn();
const mockPick = jest.fn();
const mockShowToast = jest.fn();
const mockNetwork = { mode: 'local' as 'local' | 'online', online: true };

jest.mock('@/data/hooks/use-user-book', () => ({ useCreateBook: () => mockCreate }));
jest.mock('@/data/media/cover-photo', () => ({ pickCoverPhoto: (...args: unknown[]) => mockPick(...args) }));
jest.mock('@/ui/Toast', () => ({ showToast: (...args: unknown[]) => mockShowToast(...args) }));
jest.mock('@/data/hooks/use-database-mode', () => ({
  useDatabaseState: () => ({ userId: 'u', mode: mockNetwork.mode, onlineReason: null }),
}));
jest.mock('@/data/hooks/use-connectivity', () => ({ useOnline: () => mockNetwork.online }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

let renderer: ReactTestRenderer | null = null;
const onSaved = jest.fn();
const onBack = jest.fn();

beforeEach(() => {
  mockCreate.mockReset();
  mockPick.mockReset();
  mockShowToast.mockReset();
  onSaved.mockReset();
  mockNetwork.mode = 'local';
  mockNetwork.online = true;
});

afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
});

async function render(initialIsbn: string | null = null) {
  await act(async () => {
    renderer = create(
      <SafeAreaProvider initialMetrics={METRICS}>
        <CreateBookForm initialIsbn={initialIsbn} onSaved={onSaved} onBack={onBack} />
      </SafeAreaProvider>,
    );
  });
}

function input(label: string): ReactTestInstance {
  return renderer!.root.findAllByType(TextInput).find((node) => node.props.accessibilityLabel === label)!;
}

async function type(label: string, text: string) {
  await act(async () => input(label).props.onChangeText(text));
}

async function leave(label: string) {
  await act(async () => input(label).props.onBlur());
}

function pressable(label: string): ReactTestInstance {
  return renderer!.root.findAll(
    (node) => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function',
  )[0];
}

async function press(label: string) {
  await act(async () => pressable(label).props.onPress());
}

function texts(): string[] {
  return renderer!.root.findAllByType(Text).map((node) => String(node.props.children));
}

describe('CreateBookForm', () => {
  it('comes with the ISBN that was not found', async () => {
    await render('9786287641013');
    expect(input('ISBN').props.value).toBe('9786287641013');
  });

  it('says which required fields are missing on sending, and saves nothing', async () => {
    await render();
    await press('Guardar');
    expect(texts()).toEqual(expect.arrayContaining(['Escribe el título del libro.', 'Escribe el autor del libro.']));
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('checks the ISBN on leaving the field, not on every key, and the error goes while correcting', async () => {
    await render();
    await type('ISBN', '978-628-xxx');
    expect(texts()).not.toContain('Este ISBN no es válido. Revisa que tenga 10 o 13 dígitos, como aparece en la contraportada.');
    await leave('ISBN');
    expect(texts()).toContain('Este ISBN no es válido. Revisa que tenga 10 o 13 dígitos, como aparece en la contraportada.');
    await type('ISBN', '978-628-7641-01-3');
    expect(texts()).not.toContain('Este ISBN no es válido. Revisa que tenga 10 o 13 dígitos, como aparece en la contraportada.');
  });

  it('creates the Libro with its Estado and photo, shows the Toast and closes', async () => {
    mockPick.mockResolvedValue(ok('data:image/jpeg;base64,/9j/'));
    mockCreate.mockResolvedValue(ok({ userBookId: 'r', change: 'created', bookId: 'b', coverFailed: false }));
    await render('978-628-7641-01-3');
    await type('Título (obligatorio)', '  Cartas a un joven ');
    await type('Autores (obligatorio)', 'Ana Pérez');
    await type('Páginas', '210');
    await press('Elegir foto');
    expect(mockPick).toHaveBeenCalledWith('library');
    await press('Tengo');
    await press('Guardar');
    expect(mockCreate).toHaveBeenCalledWith(
      {
        title: 'Cartas a un joven',
        authors: ['Ana Pérez'],
        publisher: null,
        isbn13: '9786287641013',
        pageCount: 210,
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      },
      'own',
      'data:image/jpeg;base64,/9j/',
    );
    expect(mockShowToast).toHaveBeenCalledWith('Guardado en Tengo.', 'Tengo');
    expect(onSaved).toHaveBeenCalled();
  });

  it('shows the error with Reintentar when saving fails, and keeps what was written', async () => {
    mockCreate.mockResolvedValueOnce(err(appError('sync_network'))).mockResolvedValueOnce(
      ok({ userBookId: 'r', change: 'created', bookId: 'b', coverFailed: false }),
    );
    mockNetwork.mode = 'online';
    await render();
    await type('Título (obligatorio)', 'Cartas');
    await type('Autores (obligatorio)', 'Ana');
    await press('Guardar');
    expect(texts()).toContain('No hay conexión. Revisa tu internet e inténtalo de nuevo.');
    expect(input('Título (obligatorio)').props.value).toBe('Cartas');
    await press('Reintentar');
    expect(onSaved).toHaveBeenCalled();
  });

  it('says when the photo was not uploaded (or not used), and the Libro is saved', async () => {
    mockPick.mockResolvedValue(ok('data:image/jpeg;base64,/9j/'));
    mockCreate.mockResolvedValue(ok({ userBookId: 'r', change: 'created', bookId: 'b', coverFailed: true }));
    await render();
    await type('Título (obligatorio)', 'Cartas');
    await type('Autores (obligatorio)', 'Ana');
    await press('Elegir foto');
    await press('Guardar');
    expect(mockShowToast).toHaveBeenCalledWith(
      'Guardado en Quiero, sin la foto de portada: no pudimos subirla o el libro ya tenía la suya.',
      'Quiero',
    );
    expect(onSaved).toHaveBeenCalled();
  });

  it('takes several authors in one field and shows them; a retry keeps the same id', async () => {
    mockCreate.mockResolvedValueOnce(err(appError('sync_network'))).mockResolvedValueOnce(
      ok({ userBookId: 'r', change: 'created', bookId: 'b', coverFailed: false }),
    );
    await render();
    await type('Título (obligatorio)', 'Cartas');
    await type('Autores (obligatorio)', 'Ana Pérez, Luis Gómez y Marta Ruiz');
    expect(texts()).toContain('Autores: Ana Pérez · Luis Gómez · Marta Ruiz');
    await press('Guardar');
    await press('Reintentar');
    expect(mockCreate.mock.calls[0][0].authors).toEqual(['Ana Pérez', 'Luis Gómez', 'Marta Ruiz']);
    expect(mockCreate.mock.calls[1][0].id).toBe(mockCreate.mock.calls[0][0].id);
  });

  it('Guardar waits while the photo is being prepared', async () => {
    let done: (value: unknown) => void = () => {};
    mockPick.mockReturnValue(new Promise((resolve) => (done = resolve)));
    await render();
    await type('Título (obligatorio)', 'Cartas');
    await type('Autores (obligatorio)', 'Ana');
    await press('Elegir foto');
    expect(pressable('Guardar').props.accessibilityState).toMatchObject({ disabled: true });
    await press('Guardar');
    expect(mockCreate).not.toHaveBeenCalled();
    await act(async () => done(ok(null)));
    expect(pressable('Guardar').props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('online only without connection: Guardar is disabled with its reason', async () => {
    mockNetwork.mode = 'online';
    mockNetwork.online = false;
    await render();
    expect(texts()).toContain('Sin conexión: no puedes guardar cambios ahora.');
    expect(pressable('Guardar').props.accessibilityState).toMatchObject({ disabled: true });
  });
});
