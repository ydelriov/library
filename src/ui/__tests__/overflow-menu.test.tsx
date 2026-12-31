// Menú «…»: arrow keys in the anchored menu, `expanded` on the trigger while open, and the focus
// back on «…» when the menu closes without a choice (the phone's Hoja here).
import { act } from 'react';
import { AccessibilityInfo } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import { nextMenuIndex, OverflowMenu } from '../OverflowMenu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

describe('nextMenuIndex', () => {
  it('moves with the arrows and wraps', () => {
    expect(nextMenuIndex('ArrowDown', 0, 3)).toBe(1);
    expect(nextMenuIndex('ArrowDown', 2, 3)).toBe(0);
    expect(nextMenuIndex('ArrowUp', 0, 3)).toBe(2);
    expect(nextMenuIndex('ArrowUp', 2, 3)).toBe(1);
  });

  it('from no focused option goes to the first (down) or the last (up)', () => {
    expect(nextMenuIndex('ArrowDown', -1, 3)).toBe(0);
    expect(nextMenuIndex('ArrowUp', -1, 3)).toBe(2);
    expect(nextMenuIndex('ArrowUp', -1, 1)).toBe(0);
  });

  it('goes to the ends with Home and End, and ignores other keys', () => {
    expect(nextMenuIndex('Home', 2, 3)).toBe(0);
    expect(nextMenuIndex('End', 0, 3)).toBe(2);
    expect(nextMenuIndex('Enter', 0, 3)).toBeNull();
    expect(nextMenuIndex('ArrowDown', -1, 0)).toBeNull();
  });
});

describe('OverflowMenu', () => {
  let renderer: ReactTestRenderer | null = null;
  const onRemove = jest.fn();

  afterEach(async () => {
    await act(async () => renderer?.unmount());
    renderer = null;
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  function trigger(): ReactTestInstance {
    return renderer!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === 'Más opciones de Delirio' &&
        typeof node.props.accessibilityRole === 'string' &&
        typeof node.props.onPress === 'function',
    )[0];
  }

  it('says it is expanded while open and gives the focus back to «…» on closing', async () => {
    jest.useFakeTimers();
    const send = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {});
    await act(async () => {
      renderer = create(
        <SafeAreaProvider initialMetrics={METRICS}>
          <OverflowMenu
            label="Más opciones de Delirio"
            title="Delirio"
            closeLabel="Cerrar"
            items={[{ key: 'remove', label: 'Quitar de mi Biblioteca', destructive: true, onPress: onRemove }]}
          />
        </SafeAreaProvider>,
      );
    });
    expect(trigger().props.accessibilityState).toEqual({ expanded: false });
    expect(trigger().props['aria-expanded']).toBe(false);
    await act(async () => trigger().props.onPress());
    expect(trigger().props.accessibilityState).toEqual({ expanded: true });
    send.mockClear();
    const close = renderer!.root.findAll(
      (node) => node.props.accessibilityLabel === 'Cerrar' && typeof node.props.accessibilityRole === 'string',
    )[0];
    await act(async () => close.props.onPress());
    await act(async () => {
      jest.runOnlyPendingTimers();
    });
    expect(trigger().props.accessibilityState).toEqual({ expanded: false });
    expect(send).toHaveBeenCalledWith(expect.anything(), 'focus');
    const target = send.mock.calls.find(([, event]) => event === 'focus')![0] as unknown as {
      props: { accessibilityLabel?: string };
    };
    expect(target.props.accessibilityLabel).toBe('Más opciones de Delirio');
    expect(onRemove).not.toHaveBeenCalled();
  });
});
