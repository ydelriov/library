// Chips de filtro: a radio group whose keys (web) move the choice with wrap-around, Home and End;
// one Tab stop (roving tabIndex); several lines from 130 % of the font size; the result announced.
import { act, useState } from 'react';
import { Platform, ScrollView } from 'react-native';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import { FilterChips, type FilterChipOption } from '../FilterChips';

const mockDimensions = { width: 390, height: 844, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockDimensions,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Value = 'all' | 'want' | 'read';
const OPTIONS: FilterChipOption<Value>[] = [
  { value: 'all', label: 'Todos', count: 3, accessibilityLabel: 'Todos, 3 Libros' },
  { value: 'want', label: 'Quiero', count: 2, accessibilityLabel: 'Quiero, 2 Libros' },
  { value: 'read', label: 'Leído', count: 1, accessibilityLabel: 'Leído, 1 Libro' },
];

let renderer: ReactTestRenderer | null = null;
const changes: Value[] = [];

function Chips({ options = OPTIONS }: { options?: FilterChipOption<Value>[] }) {
  const [value, setValue] = useState<Value>('all');
  return (
    <FilterChips
      label="Filtrar por Estado"
      options={options}
      value={value}
      onChange={(next) => {
        changes.push(next);
        setValue(next);
      }}
      result={(next) => `resultado ${next}`}
    />
  );
}

async function render(options?: FilterChipOption<Value>[]) {
  await act(async () => {
    renderer = create(<Chips options={options} />);
  });
}

function radios(): ReactTestInstance[] {
  return renderer!.root.findAll((node) => node.props.role === 'radio' && typeof node.props.onPress === 'function');
}

function checked(): string {
  return radios().find((node) => node.props['aria-checked'] === true)!.props.accessibilityLabel;
}

async function press(key: string) {
  const group = renderer!.root.findAll(
    (node) => typeof node.type === 'string' && node.props.role === 'radiogroup',
  )[0];
  await act(async () => group.props.onKeyDown({ key, preventDefault: () => {} }));
}

beforeEach(() => {
  changes.length = 0;
  mockDimensions.fontScale = 1;
  jest.replaceProperty(Platform, 'OS', 'web');
});

afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = null;
  jest.restoreAllMocks();
});

it('moves the choice with the arrows, wrapping around, and with Home and End', async () => {
  await render();
  expect(checked()).toBe('Todos, 3 Libros');
  await press('ArrowLeft');
  expect(checked()).toBe('Leído, 1 Libro');
  await press('ArrowRight');
  expect(checked()).toBe('Todos, 3 Libros');
  await press('ArrowDown');
  expect(checked()).toBe('Quiero, 2 Libros');
  await press('End');
  expect(checked()).toBe('Leído, 1 Libro');
  await press('Home');
  expect(checked()).toBe('Todos, 3 Libros');
  expect(changes).toEqual(['read', 'all', 'want', 'read', 'all']);
});

it('has one Tab stop: the chosen chip', async () => {
  await render();
  expect(radios().map((node) => node.props.tabIndex)).toEqual([0, -1, -1]);
  await press('ArrowRight');
  expect(radios().map((node) => node.props.tabIndex)).toEqual([-1, 0, -1]);
});

it('says the result after each pick, also the same one twice', async () => {
  await render();
  const said = () =>
    renderer!.root
      .findAll((node) => typeof node.type === 'string' && node.props.role === 'status')[0]
      .findAll((node) => typeof node.props.children === 'string')
      .map((node) => node.props.children);
  await press('ArrowRight');
  expect(said()).toContain('resultado want');
  const first = renderer!.root.findAll((node) => node.props.children === 'resultado want')[0];
  await press('ArrowLeft');
  await press('ArrowRight');
  // A new node each time, so the live region speaks again.
  expect(renderer!.root.findAll((node) => node.props.children === 'resultado want')[0]).not.toBe(first);
});

it('scrolls in one row up to 130 % of the font size and wraps from there', async () => {
  await render();
  expect(renderer!.root.findAllByType(ScrollView)).toHaveLength(1);
  await act(async () => renderer?.unmount());
  mockDimensions.fontScale = 1.3;
  await render();
  expect(renderer!.root.findAllByType(ScrollView)).toHaveLength(0);
  const group = renderer!.root.findAll((node) => typeof node.type === 'string' && node.props.role === 'radiogroup')[0];
  expect(JSON.stringify(group.props.style)).toContain('"flexWrap":"wrap"');
});

it('renders nothing without options', async () => {
  await render([]);
  expect(renderer!.toJSON()).toBeNull();
});
