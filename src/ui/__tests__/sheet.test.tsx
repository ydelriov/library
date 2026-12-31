// The Hoja: focus goes to its title on opening; «Cerrar», the veil, Android's back (the Modal's
// onRequestClose) and VoiceOver's escape gesture close it. (Esc on the web: tests/web.)
import { act } from 'react';
import { AccessibilityInfo, Modal, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import { Sheet } from '../Sheet';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

let renderer: ReactTestRenderer | null = null;
const onClose = jest.fn();

beforeEach(async () => {
  jest.useFakeTimers();
  onClose.mockClear();
  jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {});
  await act(async () => {
    renderer = create(
      <SafeAreaProvider initialMetrics={METRICS}>
        <Sheet visible title="Cambios sin subir" closeLabel="Cerrar" onClose={onClose}>
          <Text>Contenido</Text>
        </Sheet>
      </SafeAreaProvider>,
    );
  });
});

afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = null;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('moves the screen reader to the title on opening', async () => {
  await act(async () => {
    jest.advanceTimersByTime(100);
  });
  expect(AccessibilityInfo.sendAccessibilityEvent).toHaveBeenCalledWith(expect.anything(), 'focus');
  const title = renderer!.root.findAll((node) => node.props.role === 'heading' && node.props.children === 'Cambios sin subir');
  expect(title.length).toBeGreaterThan(0);
});

it('closes with «Cerrar», the veil, Android back and the escape gesture', () => {
  renderer!.root.findByProps({ accessibilityLabel: 'Cerrar', accessibilityRole: 'button' }).props.onPress();
  renderer!.root.findByProps({ testID: 'sheet-scrim' }).props.onPress();
  renderer!.root.findByType(Modal).props.onRequestClose();
  renderer!.root.findAll((node) => typeof node.props.onAccessibilityEscape === 'function')[0].props.onAccessibilityEscape();
  expect(onClose).toHaveBeenCalledTimes(4);
});

it('is modal for screen readers', () => {
  expect(renderer!.root.findAll((node) => node.props.accessibilityViewIsModal === true).length).toBeGreaterThan(0);
});
