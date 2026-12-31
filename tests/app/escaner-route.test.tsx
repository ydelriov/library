// app/escaner.tsx with the router and the Escáner simulated: where each way out goes, that it
// leaves only once, and closing without history.
import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import EscanerScreen from '../../app/escaner';

type ScreenProps = {
  focused: boolean;
  onClose: () => void;
  onTypeIsbn: () => void;
  onSearch: () => void;
  onCreate: (isbn: string) => void;
  onOpenBook: (id: string) => void;
};

const mockRouter = { back: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), canGoBack: jest.fn(() => true) };
const mockScreen: { props: ScreenProps | null } = { props: null };

jest.mock('expo-router', () => ({ useRouter: () => mockRouter, useIsFocused: () => true }));
jest.mock('@/features/scanner/ScannerScreen', () => ({
  ScannerScreen: (props: ScreenProps) => {
    mockScreen.props = props;
    return null;
  },
}));
jest.mock('@/features/add-book/BookResult', () => ({ BookResult: () => null }));
jest.mock('@/features/add-book/SaveToLibrary', () => ({ SaveToLibrary: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let renderer: ReactTestRenderer | null = null;

async function render() {
  await act(async () => {
    renderer = create(<EscanerScreen />);
  });
  return mockScreen.props!;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRouter.canGoBack.mockReturnValue(true);
});

afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = null;
});

describe('app/escaner', () => {
  it('passes whether it is focused', async () => {
    expect((await render()).focused).toBe(true);
  });

  it('«Escribir ISBN» takes its place with Agregar in ISBN mode (the ISBN keyboard)', async () => {
    (await render()).onTypeIsbn();
    expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: '/agregar', params: { modo: 'isbn' } });
  });

  it('«Buscar» takes its place with the Buscador of Agregar', async () => {
    (await render()).onSearch();
    expect(mockRouter.replace).toHaveBeenCalledWith('/agregar');
  });

  it('«Crearlo a mano» opens «Crear Libro» with the ISBN', async () => {
    (await render()).onCreate('9789584271136');
    expect(mockRouter.replace).toHaveBeenCalledWith({
      pathname: '/agregar',
      params: { crear: '1', isbn: '9789584271136' },
    });
  });

  it('a Libro already in the Biblioteca dismisses it to its Ficha in the tabs underneath', async () => {
    (await render()).onOpenBook('41149475-6937-55d4-8678-44aaea2d66b2');
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(mockRouter.dismissTo).toHaveBeenCalledWith({
      pathname: '/libro/[id]',
      params: { id: '41149475-6937-55d4-8678-44aaea2d66b2' },
    });
  });

  it('«Buscar» also leaves only once', async () => {
    const props = await render();
    props.onSearch();
    props.onSearch();
    props.onTypeIsbn();
    props.onClose();
    expect(mockRouter.replace).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).toHaveBeenCalledWith('/agregar');
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('opening the Ficha also leaves only once', async () => {
    const props = await render();
    props.onOpenBook('x');
    props.onOpenBook('x');
    props.onClose();
    expect(mockRouter.dismissTo).toHaveBeenCalledTimes(1);
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('leaves only once, whichever way', async () => {
    const props = await render();
    props.onClose();
    props.onClose();
    props.onTypeIsbn();
    props.onSearch();
    props.onOpenBook('x');
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });

  it('without history, closing goes to Leyendo', async () => {
    mockRouter.canGoBack.mockReturnValue(false);
    (await render()).onClose();
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });
});
