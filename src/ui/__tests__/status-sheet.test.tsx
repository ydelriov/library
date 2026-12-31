// The Hoja de Estado: a list of buttons (not radios), the current Estado pressed; choosing calls
// onSelect once; disabled (online only without connection) it says why and chooses nothing.
import { act } from 'react';
import { AccessibilityInfo } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import type { ReadingStatus } from '@/domain/reading-status';

import { StatusSheet } from '../StatusSheet';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const LABELS: Record<ReadingStatus, string> = {
  want: 'Quiero',
  own: 'Tengo',
  reading: 'Leyendo',
  read: 'Leído',
  abandoned: 'Abandonado',
};

let renderer: ReactTestRenderer | null = null;
const onSelect = jest.fn();
const onClose = jest.fn();

async function render(disabledReason: string | null = null) {
  await act(async () => {
    renderer = create(
      <SafeAreaProvider initialMetrics={METRICS}>
        <StatusSheet
          visible
          title="Cambiar Estado"
          bookTitle="Delirio"
          closeLabel="Cerrar"
          labels={LABELS}
          value="own"
          onSelect={onSelect}
          onClose={onClose}
          disabledReason={disabledReason}
        />
      </SafeAreaProvider>,
    );
  });
}

function option(label: string): ReactTestInstance {
  return renderer!.root.findAll(
    (node) => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function',
  )[0];
}

beforeEach(() => {
  jest.useFakeTimers();
  onSelect.mockClear();
  onClose.mockClear();
  jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {});
});

afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = null;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('shows the five Estados as buttons with the current one pressed', async () => {
  await render();
  for (const label of Object.values(LABELS)) {
    const button = option(label);
    expect(button.props.accessibilityRole).toBe('button');
    expect(button.props['aria-pressed']).toBe(label === 'Tengo');
    expect(button.props.accessibilityState.selected).toBe(label === 'Tengo');
  }
  expect(renderer!.root.findAll((node) => node.props.role === 'radio')).toHaveLength(0);
  expect(renderer!.root.findAll((node) => node.props.children === 'Delirio').length).toBeGreaterThan(0);
});

it('calls onSelect with the chosen Estado', async () => {
  await render();
  await act(async () => option('Leyendo').props.onPress());
  expect(onSelect).toHaveBeenCalledWith('reading');
});

it('disabled: shows the reason and chooses nothing', async () => {
  await render('Sin conexión: no puedes guardar cambios ahora.');
  expect(
    renderer!.root.findAll((node) => node.props.children === 'Sin conexión: no puedes guardar cambios ahora.').length,
  ).toBeGreaterThan(0);
  const button = option('Leído');
  expect(button.props.disabled).toBe(true);
  expect(button.props.accessibilityState.disabled).toBe(true);
});
