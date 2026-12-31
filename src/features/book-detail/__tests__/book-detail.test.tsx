// The blocks of the Ficha del libro (Historia 2.8): title as heading level 1, the Libro's data with
// missing lines left out and the ISBN with its hyphen, the Chip de Estado as a button, and the Menú
// «…» with «Quitar de mi Biblioteca» and its explicit confirmation.
import '@/i18n';

import type { ReactNode } from 'react';
import { act } from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import type { CatalogBook } from '@/domain/catalog';

import { BookFacts, BookTitle } from '../BookFacts';
import { BookMoreMenu } from '../BookMoreMenu';
import { BookStatusBlock } from '../BookStatusBlock';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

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

let renderer: ReactTestRenderer | null = null;

async function render(node: ReactNode) {
  await act(async () => {
    renderer = create(<SafeAreaProvider initialMetrics={METRICS}>{node}</SafeAreaProvider>);
  });
}

afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = null;
});

function texts(): string[] {
  return renderer!.root.findAllByType(Text).map((node) => String(node.props.children));
}

function pressable(label: string): ReactTestInstance | undefined {
  return renderer!.root.findAll(
    (node) =>
      node.props.accessibilityLabel === label &&
      typeof node.props.accessibilityRole === 'string' &&
      typeof node.props.onPress === 'function',
  )[0];
}

describe('BookTitle', () => {
  it('is the heading level 1 with the authors under it', async () => {
    await render(<BookTitle book={{ ...BOOK, subtitle: 'Una novela', authors: ['Piedad Bonnett', 'Otra'] }} />);
    const heading = renderer!.root.findAll((node) => node.props['aria-level'] === 1 && node.props.role === 'heading')[0];
    expect(heading.props.children).toBe('Lo que no tiene nombre');
    expect(heading.props.lang ?? heading.props.accessibilityLanguage).toBe('es');
    expect(texts()).toEqual(expect.arrayContaining(['Una novela', 'Piedad Bonnett, Otra']));
  });

  it('leaves out a missing subtitle and authors', async () => {
    await render(<BookTitle book={{ ...BOOK, authors: [] }} />);
    expect(texts()).toEqual(['Lo que no tiene nombre']);
  });
});

describe('BookFacts', () => {
  it('shows Editorial, Año, Páginas and the ISBN with its hyphen', async () => {
    await render(<BookFacts book={BOOK} />);
    expect(texts()).toEqual(['Editorial', 'Alfaguara', 'Año', '2013', 'Páginas', '136', 'ISBN', '978-9584271136']);
  });

  it('leaves out each missing line, and draws nothing without data', async () => {
    await render(<BookFacts book={{ ...BOOK, publisher: null, pageCount: null }} />);
    expect(texts()).toEqual(['Año', '2013', 'ISBN', '978-9584271136']);
    await act(async () => renderer?.unmount());
    await render(<BookFacts book={{ ...BOOK, publisher: null, publishedYear: null, pageCount: null, isbn13: null }} />);
    expect(texts()).toEqual([]);
  });
});

describe('BookStatusBlock', () => {
  it('is a button that says the Estado and opens the Selector', async () => {
    const onPress = jest.fn();
    await render(<BookStatusBlock status="read" label="Leído" onPress={onPress} />);
    const button = pressable('Estado: Leído. Cambiar Estado')!;
    expect(button.props.accessibilityRole).toBe('button');
    expect(texts()).toContain('Leído');
    await act(async () => button.props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('disabled (online only without connection) does nothing', async () => {
    const onPress = jest.fn();
    await render(<BookStatusBlock status="read" label="Leído" onPress={onPress} disabled describedBy="reason" />);
    const button = pressable('Estado: Leído. Cambiar Estado')!;
    expect(button.props.accessibilityState).toEqual({ disabled: true });
    await act(async () => button.props.onPress());
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('BookMoreMenu', () => {
  // The Hojas' titles (heading level 2), once each.
  const sheetTitles = () => [
    ...new Set(
      renderer!.root
        .findAll((node) => node.props['aria-level'] === 2 && node.props.role === 'heading')
        .map((node) => node.props.children as string),
    ),
  ];

  async function openMenu() {
    await act(async () => pressable('Más opciones de Lo que no tiene nombre')!.props.onPress());
  }

  it('opens a Hoja titled with the Libro, then asks with the consequence before removing', async () => {
    const onRemove = jest.fn(async () => {});
    await render(<BookMoreMenu title="Lo que no tiene nombre" language="es" onRemove={onRemove} />);
    expect(pressable('Quitar de mi Biblioteca')).toBeUndefined();
    await openMenu();
    expect(sheetTitles()).toContain('Lo que no tiene nombre');
    await act(async () => pressable('Quitar de mi Biblioteca')!.props.onPress());
    // The menu closed; the confirmation names the consequence.
    expect(sheetTitles()).toEqual(['¿Quitar este Libro?']);
    expect(texts()).toContain(
      'Se quitará "Lo que no tiene nombre" de tu Biblioteca. Puedes volver a agregarlo cuando quieras.',
    );
    expect(onRemove).not.toHaveBeenCalled();
    await act(async () => pressable('Quitar de mi Biblioteca')!.props.onPress());
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(sheetTitles()).toEqual([]);
  });

  it('while removing, the confirmation stays open with «Quitando…» on its button', async () => {
    let finish: () => void = () => {};
    const onRemove = jest.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    await render(<BookMoreMenu title="Lo que no tiene nombre" language={null} onRemove={onRemove} />);
    await openMenu();
    await act(async () => pressable('Quitar de mi Biblioteca')!.props.onPress());
    await act(async () => pressable('Quitar de mi Biblioteca')!.props.onPress());
    await act(async () =>
      renderer!.update(
        <SafeAreaProvider initialMetrics={METRICS}>
          <BookMoreMenu title="Lo que no tiene nombre" language={null} onRemove={onRemove} removing />
        </SafeAreaProvider>,
      ),
    );
    expect(sheetTitles()).toEqual(['¿Quitar este Libro?']);
    expect(texts()).toContain('Quitando…');
    expect(pressable('Quitar de mi Biblioteca')!.props.accessibilityState).toMatchObject({ busy: true });
    await act(async () => finish());
    expect(sheetTitles()).toEqual([]);
  });

  it('«Cancelar» changes nothing', async () => {
    const onRemove = jest.fn(async () => {});
    await render(<BookMoreMenu title="Lo que no tiene nombre" language={null} onRemove={onRemove} />);
    await openMenu();
    await act(async () => pressable('Quitar de mi Biblioteca')!.props.onPress());
    await act(async () => pressable('Cancelar')!.props.onPress());
    expect(onRemove).not.toHaveBeenCalled();
    expect(sheetTitles()).toEqual([]);
  });

  it('disabled (online only without connection): the option stays, says so and asks nothing', async () => {
    const onRemove = jest.fn(async () => {});
    await render(<BookMoreMenu title="Lo que no tiene nombre" language={null} onRemove={onRemove} removeDisabled />);
    await openMenu();
    const option = pressable('Quitar de mi Biblioteca')!;
    expect(option.props.accessibilityState).toEqual({ disabled: true });
    await act(async () => option.props.onPress());
    expect(sheetTitles()).toEqual(['Lo que no tiene nombre']);
    expect(onRemove).not.toHaveBeenCalled();
  });
});
