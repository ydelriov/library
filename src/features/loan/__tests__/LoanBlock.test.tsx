// The Ficha's Prestado (Historia 3.1) with the data hooks simulated: the Fila Prestado only in
// Tengo, Leyendo and Leído, the Hoja «Prestado» (required name, date not after today, «Guardar»),
// «Ya me lo devolvieron» with «Deshacer», online only without connection, and failures.
import '@/i18n';

import { act } from 'react';
import { Text, TextInput } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import { localDate, type Loan } from '@/domain/loan';
import type { ReadingStatus } from '@/domain/reading-status';
import { appError, err, ok } from '@/domain/result';
import { hideToast, ToastHost } from '@/ui/Toast';

import { LoanBlock } from '../LoanBlock';

const mockSetLoan = jest.fn();
const mockClearLoan = jest.fn();
const mockReadUserBook = jest.fn();
const mockDatabase = { userId: 'u', mode: 'local' };

jest.mock('@/data/hooks/use-user-book', () => ({
  useSetLoan: () => mockSetLoan,
  useClearLoan: () => mockClearLoan,
  useReadUserBook: () => mockReadUserBook,
}));
jest.mock('@/data/hooks/use-database-mode', () => ({ useDatabaseState: () => mockDatabase }));
// The system's picker (iPhone in Jest): a stand-in that keeps its props, so a test can «pick».
const mockPicker: { props: { onValueChange?: (event: unknown, date?: unknown) => void } | null } = { props: null };
jest.mock('@expo/ui/community/datetime-picker', () => ({
  DateTimePicker: (props: { onValueChange?: (event: unknown, date?: unknown) => void }) => {
    mockPicker.props = props;
    return null;
  },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const BOOK = 'b-1';
const YEAR = new Date().getFullYear();
const ANA: Loan = { to: 'Ana', since: `${YEAR}-01-03` };

let renderer: ReactTestRenderer | null = null;

function tree(status: ReadingStatus, loan: Loan | null, offline = false) {
  return (
    <SafeAreaProvider initialMetrics={METRICS}>
      <LoanBlock bookId={BOOK} status={status} loan={loan} offline={offline} offlineId="off" toastScope="ficha" />
      <ToastHost closeLabel="Cerrar" />
    </SafeAreaProvider>
  );
}

async function render(status: ReadingStatus, loan: Loan | null, offline = false) {
  await act(async () => {
    renderer = create(tree(status, loan, offline));
  });
}

function texts(): string[] {
  return renderer!.root.findAllByType(Text).map((node) => String(node.props.children));
}
const has = (part: string) => texts().some((text) => text.includes(part));

function pressable(label: string): ReactTestInstance | undefined {
  return renderer!.root.findAll(
    (node) => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function',
  )[0];
}

function loanRow(): ReactTestInstance | undefined {
  return renderer!.root.findAll(
    (node) => node.props.testID === 'prestado-row' && typeof node.props.onPress === 'function',
  )[0];
}

function nameField(): ReactTestInstance {
  return renderer!.root.findAllByType(TextInput).find((node) => node.props.accessibilityLabel === '¿A quién?')!;
}

beforeEach(() => {
  mockSetLoan.mockReset();
  mockClearLoan.mockReset();
  mockReadUserBook.mockReset();
});

afterEach(async () => {
  await act(async () => {
    hideToast();
    renderer?.unmount();
  });
});

describe('LoanBlock', () => {
  it.each(['want', 'abandoned'] as const)('is not there in %s, even with a Prestado kept', async (status) => {
    await render(status, ANA);
    expect(loanRow()).toBeUndefined();
  });

  it('says «Prestado · No» (named «Prestado: no») without a Prestado', async () => {
    await render('read', null);
    expect(loanRow()!.props.accessibilityLabel).toBe('Prestado: no');
    expect(loanRow()!.props.accessibilityRole).toBe('button');
    expect(has('Prestado · No')).toBe(true);
  });

  it('says who and since when, with the year only when it is not this year', async () => {
    await render('own', ANA);
    expect(loanRow()!.props.accessibilityLabel).toBe('Prestado a Ana desde el 3 de enero');
    await act(async () => renderer!.update(tree('reading', { to: 'Ana María', since: '2025-12-24' })));
    expect(loanRow()!.props.accessibilityLabel).toBe('Prestado a Ana María desde el 24 de diciembre de 2025');
  });

  it('asks for the name, then saves the Prestado with today by default and closes', async () => {
    mockSetLoan.mockResolvedValue(ok({ userBookId: 'ub', change: 'loaned', previous: null }));
    await render('read', null);
    await act(async () => loanRow()!.props.onPress());
    expect(has('Prestado')).toBe(true);
    expect(pressable('Ya me lo devolvieron')).toBeUndefined();
    await act(async () => pressable('Guardar')!.props.onPress());
    expect(has('Escribe a quién se lo prestaste.')).toBe(true);
    expect(mockSetLoan).not.toHaveBeenCalled();

    await act(async () => nameField().props.onChangeText('  Ana '));
    await act(async () => nameField().props.onBlur());
    expect(has('Escribe a quién se lo prestaste.')).toBe(false);
    await act(async () => pressable('Guardar')!.props.onPress());
    expect(mockSetLoan).toHaveBeenCalledWith(BOOK, { to: 'Ana', since: localDate(new Date()) });
    // The Hoja closed.
    expect(pressable('Guardar')).toBeUndefined();
  });

  it('comes filled with the Prestado; «Ya me lo devolvieron» clears it with a Toast and «Deshacer»', async () => {
    mockClearLoan.mockResolvedValue(ok({ userBookId: 'ub', change: 'returned', previous: ANA }));
    mockSetLoan.mockResolvedValue(ok({ userBookId: 'ub', change: 'loaned', previous: null }));
    await render('read', ANA);
    await act(async () => loanRow()!.props.onPress());
    expect(nameField().props.value).toBe('Ana');
    await act(async () => pressable('Ya me lo devolvieron')!.props.onPress());
    expect(mockClearLoan).toHaveBeenCalledWith(BOOK);
    expect(pressable('Guardar')).toBeUndefined();
    expect(has('Se quitó el préstamo.')).toBe(true);

    // «Deshacer» reads the Libro first: still in Leído without a Prestado, so it gives it back.
    mockReadUserBook.mockResolvedValue(ok({ bookId: BOOK, status: 'read', loan: null }));
    await act(async () => pressable('Deshacer')!.props.onPress());
    expect(mockSetLoan).toHaveBeenCalledWith(BOOK, ANA);
  });

  it('«Deshacer» does nothing when the Libro changed meanwhile, and says so', async () => {
    mockClearLoan.mockResolvedValue(ok({ userBookId: 'ub', change: 'returned', previous: ANA }));
    await render('read', ANA);
    await act(async () => loanRow()!.props.onPress());
    await act(async () => pressable('Ya me lo devolvieron')!.props.onPress());
    mockReadUserBook.mockResolvedValue(ok({ bookId: BOOK, status: 'want', loan: null }));
    await act(async () => pressable('Deshacer')!.props.onPress());
    expect(mockSetLoan).not.toHaveBeenCalled();
    expect(has('Ese Libro cambió; no se deshizo.')).toBe(true);
  });

  it('a failed save keeps the Hoja open with the reason and «Reintentar», which saves again', async () => {
    mockSetLoan.mockResolvedValueOnce(err(appError('db_write_failed')));
    mockSetLoan.mockResolvedValue(ok({ userBookId: 'ub', change: 'loaned', previous: ANA }));
    await render('read', ANA);
    await act(async () => loanRow()!.props.onPress());
    await act(async () => nameField().props.onChangeText('Ana María'));
    await act(async () => pressable('Guardar')!.props.onPress());
    expect(has('No pudimos guardar el cambio en este dispositivo.')).toBe(true);
    await act(async () => pressable('Reintentar')!.props.onPress());
    expect(mockSetLoan).toHaveBeenCalledTimes(2);
    expect(mockSetLoan).toHaveBeenLastCalledWith(BOOK, { to: 'Ana María', since: ANA.since });
    expect(pressable('Guardar')).toBeUndefined();
  });

  it('the system picker (iPhone): a picked Date is saved as its local YYYY-MM-DD; no Date changes nothing', async () => {
    mockSetLoan.mockResolvedValue(ok({ userBookId: 'ub', change: 'loaned', previous: null }));
    await render('read', null);
    await act(async () => loanRow()!.props.onPress());
    // Late in the evening, local time: still the 2nd here.
    await act(async () => mockPicker.props!.onValueChange!({}, new Date(YEAR, 0, 2, 23, 30)));
    await act(async () => mockPicker.props!.onValueChange!({}, undefined));
    await act(async () => nameField().props.onChangeText('Ana'));
    await act(async () => pressable('Guardar')!.props.onPress());
    expect(mockSetLoan).toHaveBeenCalledWith(BOOK, { to: 'Ana', since: `${YEAR}-01-02` });
  });

  it('the name is cut by code points, never in the middle of an emoji, and too long says the limit', async () => {
    await render('read', null);
    await act(async () => loanRow()!.props.onPress());
    await act(async () => nameField().props.onChangeText('😀'.repeat(500)));
    expect([...nameField().props.value]).toHaveLength(400);
    expect(nameField().props.value.endsWith('😀')).toBe(true);
    await act(async () => pressable('Guardar')!.props.onPress());
    expect(has('Escribe máximo 100 caracteres.')).toBe(true);
  });

  it('closes the Hoja when the Estado leaves Tengo, Leyendo and Leído', async () => {
    await render('read', ANA);
    await act(async () => loanRow()!.props.onPress());
    expect(pressable('Guardar')).toBeDefined();
    await act(async () => renderer!.update(tree('want', null)));
    expect(pressable('Guardar')).toBeUndefined();
    await act(async () => renderer!.update(tree('read', null)));
    expect(pressable('Guardar')).toBeUndefined();
  });

  it('ignores a result that arrives after the Hoja closed, and opens again without the old failure', async () => {
    let finish: (value: unknown) => void = () => {};
    mockSetLoan.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await render('read', ANA);
    await act(async () => loanRow()!.props.onPress());
    await act(async () => pressable('Guardar')!.props.onPress());
    // «Cerrar» while it writes; the failure that comes later is not shown.
    await act(async () => pressable('Cerrar')!.props.onPress());
    await act(async () => finish(err(appError('db_write_failed'))));
    await act(async () => loanRow()!.props.onPress());
    expect(has('No pudimos guardar el cambio en este dispositivo.')).toBe(false);
    expect(pressable('Guardar')).toBeDefined();
  });

  it('a failed «Deshacer» says so under the row, with «Reintentar»', async () => {
    mockClearLoan.mockResolvedValue(ok({ userBookId: 'ub', change: 'returned', previous: ANA }));
    mockReadUserBook.mockResolvedValue(ok({ bookId: BOOK, status: 'read', loan: null }));
    mockSetLoan
      .mockResolvedValueOnce(err(appError('sync_network')))
      .mockResolvedValue(ok({ userBookId: 'ub', change: 'loaned', previous: null }));
    await render('read', ANA);
    await act(async () => loanRow()!.props.onPress());
    await act(async () => pressable('Ya me lo devolvieron')!.props.onPress());
    await act(async () => pressable('Deshacer')!.props.onPress());
    expect(has('No hay conexión.')).toBe(true);
    await act(async () => pressable('Reintentar')!.props.onPress());
    expect(mockSetLoan).toHaveBeenCalledTimes(2);
    expect(mockSetLoan).toHaveBeenLastCalledWith(BOOK, ANA);
    expect(has('No hay conexión.')).toBe(false);
  });

  it('online only without connection: the row is disabled and opens nothing', async () => {
    await render('read', ANA, true);
    expect(loanRow()!.props.accessibilityState).toEqual({ disabled: true });
    await act(async () => loanRow()!.props.onPress());
    expect(pressable('Guardar')).toBeUndefined();
  });
});
