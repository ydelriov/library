// Mis Listas (Historia 3.2) with the data hooks simulated: create (empty and duplicated names
// refused in the field), rename and delete from the Menú «…» (delete asks first and says the
// Libros stay), online only without connection, and a Lista the server refused for its name.
import '@/i18n';

import { act } from 'react';
import { Text, TextInput } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import { appError, err, ok } from '@/domain/result';
import { hideToast, ToastHost } from '@/ui/Toast';

import { MyListsScreen } from '../MyListsScreen';

const mockCreate = jest.fn();
const mockRename = jest.fn();
const mockDelete = jest.fn();
type Item = { list: { id: string; name: string }; nameConflict: boolean; refused: string | null };
const mockReload = jest.fn();
const mockState: {
  lists:
    | { status: 'ready'; value: { items: Item[]; downloaded: boolean } }
    | { status: 'unavailable' }
    | { status: 'error'; code: string };
  database: { userId: string; mode: 'local' | 'online' };
  online: boolean;
  pull: { state: 'done' } | { state: 'pending' } | { state: 'failed'; code: string };
} = {
  lists: { status: 'ready', value: { items: [], downloaded: true } },
  database: { userId: 'u', mode: 'local' },
  online: true,
  pull: { state: 'done' },
};

jest.mock('@/data/hooks/use-lists', () => ({
  useLists: () => ({ ...mockState.lists, reload: mockReload }),
  useCreateList: () => mockCreate,
  useRenameList: () => mockRename,
  useDeleteList: () => mockDelete,
}));
jest.mock('@/data/hooks/use-database-mode', () => ({ useDatabaseState: () => mockState.database }));
jest.mock('@/data/hooks/use-connectivity', () => ({ useOnline: () => mockState.online }));
jest.mock('@/data/hooks/use-sync-status', () => ({ useInitialPull: () => ({ ...mockState.pull, retry: () => {} }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

let renderer: ReactTestRenderer | null = null;
const mockBack = jest.fn();

function tree(startCreating = false) {
  return (
    <SafeAreaProvider initialMetrics={METRICS}>
      <MyListsScreen onBack={mockBack} createRequest={startCreating ? '1' : null} />
      <ToastHost closeLabel="Cerrar" />
    </SafeAreaProvider>
  );
}

async function render(startCreating = false) {
  await act(async () => {
    renderer = create(tree(startCreating));
  });
}

function texts(): string[] {
  return renderer!.root.findAllByType(Text).map((node) => String(node.props.children));
}
const has = (part: string) => texts().some((text) => text.includes(part));
/** The Toast's sentence, whose name is drawn apart in 700. */
const toast = (start: string, name: string) => has(`${start},[object Object],.`) && has(name);

function pressable(label: string): ReactTestInstance | undefined {
  return renderer!.root.findAll(
    (node) => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function',
  )[0];
}

async function press(label: string) {
  const node = pressable(label);
  if (!node) throw new Error(`no ${label}`);
  await act(async () => node.props.onPress({}));
}

function nameField(): ReactTestInstance | undefined {
  return renderer!.root.findAllByType(TextInput).find((node) => node.props.accessibilityLabel === 'Nombre');
}

async function type(text: string) {
  await act(async () => nameField()!.props.onChangeText(text));
}

const lists = (...names: string[]) => ({
  status: 'ready' as const,
  value: {
    items: names.map((name, index) => ({ list: { id: `l-${index}`, name }, nameConflict: false, refused: null })),
    downloaded: true,
  },
});

beforeEach(() => {
  mockCreate.mockReset();
  mockRename.mockReset();
  mockDelete.mockReset();
  mockBack.mockReset();
  mockState.lists = { status: 'ready', value: { items: [], downloaded: true } };
  mockState.database = { userId: 'u', mode: 'local' };
  mockState.online = true;
  mockState.pull = { state: 'done' };
  mockReload.mockReset();
});

afterEach(async () => {
  await act(async () => {
    hideToast();
    renderer?.unmount();
  });
});

describe('MyListsScreen', () => {
  it('without Listas explains them and offers «Crear una Lista»', async () => {
    await render();
    expect(has('Mis Listas')).toBe(true);
    expect(has('Aún no tienes Listas.')).toBe(true);
    expect(pressable('Crear una Lista')).toBeDefined();
    await press('Volver');
    expect(mockBack).toHaveBeenCalled();
  });

  it('creates a Lista: the Hoja asks for the name, «Guardar» saves it and a Toast says so', async () => {
    mockCreate.mockResolvedValue(ok({ id: 'l-new', name: 'Para regalar' }));
    await render();
    await press('Crear una Lista');
    expect(nameField()).toBeDefined();
    await type('  Para   regalar ');
    await press('Guardar');
    expect(mockCreate).toHaveBeenCalledWith('Para regalar');
    expect(nameField()).toBeUndefined();
    expect(toast('Se creó la Lista ', 'Para regalar')).toBe(true);
  });

  it('opens «Crear una Lista» at once when asked (the Biblioteca’s row)', async () => {
    await render(true);
    expect(nameField()).toBeDefined();
  });

  it('refuses an empty name under the field, without writing', async () => {
    await render(true);
    await type('   ');
    await press('Guardar');
    expect(has('Escribe un nombre para la Lista.')).toBe(true);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('refuses a name another Lista has (without case nor accents): «Ya tienes una Lista con ese nombre.»', async () => {
    mockState.lists = lists('Para Regalar');
    await render(true);
    await type('pará regalar');
    await press('Guardar');
    expect(has('Ya tienes una Lista con ese nombre.')).toBe(true);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('says a duplicate the repository found under the field too', async () => {
    mockCreate.mockResolvedValue(err(appError('list_name_duplicate')));
    await render(true);
    await type('Club');
    await press('Guardar');
    expect(has('Ya tienes una Lista con ese nombre.')).toBe(true);
    expect(nameField()).toBeDefined();
  });

  it('lists the Listas, each with its Menú «…»: «Renombrar» saves the new name', async () => {
    mockState.lists = lists('Club de lectura', 'Para regalar');
    mockRename.mockResolvedValue(ok({ listId: 'l-1', change: 'renamed' }));
    await render();
    expect(has('Club de lectura')).toBe(true);
    expect(has('Para regalar')).toBe(true);
    await press('Más opciones de la Lista Para regalar');
    await press('Renombrar');
    expect(nameField()!.props.value).toBe('Para regalar');
    await type('Regalos');
    await press('Guardar');
    expect(mockRename).toHaveBeenCalledWith('l-1', 'Regalos');
    expect(toast('Ahora la Lista se llama ', 'Regalos')).toBe(true);
  });

  it('«Borrar» asks first, saying the Libros stay; «Cancelar» changes nothing', async () => {
    mockState.lists = lists('Para regalar');
    mockDelete.mockResolvedValue(ok({ listId: 'l-0', change: 'deleted' }));
    await render();
    await press('Más opciones de la Lista Para regalar');
    await press('Borrar');
    expect(has('Se borrará la Lista "Para regalar". Tus Libros siguen en tu Biblioteca.')).toBe(true);
    await press('Cancelar');
    expect(mockDelete).not.toHaveBeenCalled();
    expect(has('Se borrará la Lista')).toBe(false);
    await press('Más opciones de la Lista Para regalar');
    await press('Borrar');
    await press('Borrar Lista');
    expect(mockDelete).toHaveBeenCalledWith('l-0');
    expect(toast('Se borró la Lista ', 'Para regalar')).toBe(true);
  });

  it('keeps the Hoja open with «Reintentar» when a write fails', async () => {
    mockState.lists = lists('Para regalar');
    mockDelete.mockResolvedValueOnce(err(appError('db_write_failed')));
    mockDelete.mockResolvedValueOnce(ok({ listId: 'l-0', change: 'deleted' }));
    await render();
    await press('Más opciones de la Lista Para regalar');
    await press('Borrar');
    await press('Borrar Lista');
    expect(pressable('Reintentar')).toBeDefined();
    await press('Reintentar');
    expect(mockDelete).toHaveBeenCalledTimes(2);
    expect(toast('Se borró la Lista ', 'Para regalar')).toBe(true);
  });

  it('online only without connection: the actions are disabled with their reason', async () => {
    mockState.lists = lists('Para regalar');
    mockState.database = { userId: 'u', mode: 'online' };
    mockState.online = false;
    await render();
    expect(has('Sin conexión')).toBe(true);
    expect(pressable('Crear una Lista')!.props.accessibilityState).toMatchObject({ disabled: true });
    await press('Crear una Lista');
    expect(nameField()).toBeUndefined();
  });

  it('marks a Lista the server refused for its name, so the Reader renames it', async () => {
    mockState.lists = {
      status: 'ready',
      value: { items: [{ list: { id: 'l-0', name: 'Club' }, nameConflict: true, refused: null }], downloaded: true },
    };
    await render();
    expect(has('Ya tienes otra Lista con este nombre en otro dispositivo.')).toBe(true);
  });

  it('marks a Lista refused for another reason with its own message', async () => {
    mockState.lists = {
      status: 'ready',
      value: { items: [{ list: { id: 'l-0', name: 'Club' }, nameConflict: false, refused: 'invalid_value' }], downloaded: true },
    };
    await render();
    expect(has('No pudimos guardar esta Lista en tu cuenta.')).toBe(true);
  });

  it('waits (loading, not «Aún no tienes Listas») until this device downloaded its Listas', async () => {
    mockState.lists = { status: 'ready', value: { items: [], downloaded: false } };
    mockState.pull = { state: 'pending' };
    await render();
    expect(has('Aún no tienes Listas.')).toBe(false);
    expect(has('Cargando tus Listas…')).toBe(true);
    // The first download could not end: the empty state, so a Lista can still be created.
    mockState.pull = { state: 'failed', code: 'sync_network' };
    await act(async () => renderer!.update(tree()));
    expect(has('Aún no tienes Listas.')).toBe(true);
  });

  it('says why when the Listas cannot be read: unavailable, or an error with «Reintentar»', async () => {
    mockState.lists = { status: 'unavailable' };
    await render();
    expect(has('Aún no tienes Listas.')).toBe(false);
    await act(async () => renderer!.unmount());
    mockState.lists = { status: 'error', code: 'sync_network' };
    await render();
    await press('Reintentar');
    expect(mockReload).toHaveBeenCalled();
  });

  it('retries a rename that failed, and keeps the Hoja open while it is on its way', async () => {
    mockState.lists = lists('Para regalar');
    let finish: (value: unknown) => void = () => {};
    mockRename.mockResolvedValueOnce(err(appError('sync_network')));
    mockRename.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    await render();
    await press('Más opciones de la Lista Para regalar');
    await press('Renombrar');
    await type('Regalos');
    await press('Guardar');
    expect(pressable('Reintentar')).toBeDefined();
    await press('Reintentar');
    expect(mockRename).toHaveBeenCalledTimes(2);
    // «Cerrar» while saving does nothing.
    await press('Cerrar');
    expect(nameField()).toBeDefined();
    await act(async () => finish(ok({ listId: 'l-0', change: 'renamed' })));
    expect(nameField()).toBeUndefined();
  });

  it('checks the name on leaving the field and says the limit when too long', async () => {
    await render(true);
    await type('x'.repeat(61));
    await act(async () => nameField()!.props.onBlur?.());
    expect(has('Escribe máximo 60 caracteres.')).toBe(true);
    await type('Bien');
    await act(async () => nameField()!.props.onBlur?.());
    expect(has('Escribe máximo 60 caracteres.')).toBe(false);
  });

  it('says the real problem when the repository answers list_name_invalid', async () => {
    mockCreate.mockResolvedValue(err(appError('list_name_invalid')));
    await render(true);
    await type('Club');
    await press('Guardar');
    // «Club» is fine here: the field says the server's refusal.
    expect(has('Revisa el nombre de la Lista.')).toBe(true);
    // A name too long for this phone says its limit.
    await type('x'.repeat(61));
    mockCreate.mockResolvedValue(err(appError('list_name_invalid')));
    await act(async () => nameField()!.props.onSubmitEditing?.());
    expect(has('Escribe máximo 60 caracteres.')).toBe(true);
  });

  it('a write that throws is a failure, and the next write works', async () => {
    mockCreate.mockRejectedValueOnce(new Error('boom'));
    mockCreate.mockResolvedValueOnce(ok({ id: 'l-new', name: 'Club' }));
    await render(true);
    await type('Club');
    await press('Guardar');
    expect(pressable('Reintentar')).toBeDefined();
    await press('Reintentar');
    expect(mockCreate).toHaveBeenCalledTimes(2);
    expect(nameField()).toBeUndefined();
  });
});
