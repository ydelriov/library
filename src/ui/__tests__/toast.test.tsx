// The Toast store and ToastHost: hides after TOAST_DURATION_MS, one at a time, and a newer Toast is
// never hidden by the timer of the one it replaced.
import { act } from 'react';
import { AccessibilityInfo, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import { hideToast, showToast, TOAST_ACTION_DURATION_MS, TOAST_DURATION_MS, ToastHost } from '../Toast';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

let renderer: ReactTestRenderer | null = null;

function shownText(): string | null {
  const toast = renderer!.root.findAll((node) => node.props.testID === 'toast');
  if (toast.length === 0) return null;
  const texts = toast[0].findAllByType(Text);
  const flatten = (children: unknown): string =>
    Array.isArray(children) ? children.map(flatten).join('') : typeof children === 'string' ? children : '';
  return flatten(texts[0].props.children) || texts.map((text) => flatten(text.props.children)).join('');
}

beforeEach(async () => {
  jest.useFakeTimers();
  await act(async () => {
    renderer = create(
      <SafeAreaProvider initialMetrics={METRICS}>
        <ToastHost closeLabel="Cerrar" />
      </SafeAreaProvider>,
    );
  });
});

afterEach(async () => {
  await act(async () => {
    hideToast();
    renderer?.unmount();
  });
  jest.useRealTimers();
});

describe('ToastHost', () => {
  it('shows the message and hides it after TOAST_DURATION_MS', async () => {
    await act(async () => showToast('Guardado en Tengo.', 'Tengo'));
    expect(shownText()).toContain('Guardado en ');
    await act(async () => jest.advanceTimersByTime(TOAST_DURATION_MS - 1));
    expect(shownText()).not.toBeNull();
    await act(async () => jest.advanceTimersByTime(1));
    expect(shownText()).toBeNull();
  });

  it('never hides a newer Toast with the timer of the one it replaced', async () => {
    await act(async () => showToast('Primero.'));
    await act(async () => jest.advanceTimersByTime(TOAST_DURATION_MS - 1000));
    await act(async () => showToast('Segundo.'));
    await act(async () => jest.advanceTimersByTime(1500));
    expect(shownText()).toBe('Segundo.');
    await act(async () => jest.advanceTimersByTime(TOAST_DURATION_MS - 1500));
    expect(shownText()).toBeNull();
  });

  it('announces the message on the phone', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await act(async () => showToast('Guardado en Leído.', 'Leído'));
    expect(announce).toHaveBeenCalledWith('Guardado en Leído.');
    announce.mockRestore();
  });

  it('does not show a Toast older than its duration when the host mounts later', async () => {
    await act(async () => renderer?.unmount());
    showToast('Viejo.');
    jest.advanceTimersByTime(TOAST_DURATION_MS + 10);
    await act(async () => {
      renderer = create(
        <SafeAreaProvider initialMetrics={METRICS}>
          <ToastHost closeLabel="Cerrar" />
        </SafeAreaProvider>,
      );
    });
    await act(async () => jest.advanceTimersByTime(0));
    expect(shownText()).toBeNull();
  });

  describe('with «Deshacer»', () => {
    const undo = jest.fn();
    const action = { label: 'Deshacer', hint: 'Vuelve al Estado anterior', available: 'Deshacer disponible.', onPress: undo };

    function actionButton() {
      return renderer!.root.findAll(
        (node) => node.props.accessibilityLabel === 'Deshacer' && typeof node.props.onPress === 'function',
      )[0];
    }

    beforeEach(() => undo.mockClear());

    it('stays at least 10 s (longer than a Toast without action)', async () => {
      expect(TOAST_ACTION_DURATION_MS).toBeGreaterThanOrEqual(10_000);
      await act(async () => showToast('Guardado en Leyendo.', 'Leyendo', { action }));
      await act(async () => jest.advanceTimersByTime(TOAST_ACTION_DURATION_MS - 1));
      expect(shownText()).not.toBeNull();
      expect(actionButton()).toBeDefined();
      await act(async () => jest.advanceTimersByTime(1));
      expect(shownText()).toBeNull();
    });

    it('runs the action once and hides', async () => {
      await act(async () => showToast('Guardado en Leyendo.', 'Leyendo', { action }));
      await act(async () => actionButton().props.onPress());
      expect(undo).toHaveBeenCalledTimes(1);
      expect(shownText()).toBeNull();
    });

    it('says the action is available', async () => {
      const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
      await act(async () => showToast('Guardado en Leyendo.', 'Leyendo', { action }));
      expect(announce).toHaveBeenCalledWith('Guardado en Leyendo. Deshacer disponible.');
      announce.mockRestore();
    });

    it('with a screen reader on, does not hide by itself and offers «Cerrar»', async () => {
      await act(async () => renderer?.unmount());
      const reader = jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
      await act(async () => {
        renderer = create(
          <SafeAreaProvider initialMetrics={METRICS}>
            <ToastHost closeLabel="Cerrar" />
          </SafeAreaProvider>,
        );
      });
      await act(async () => showToast('Guardado en Leyendo.', 'Leyendo', { action }));
      await act(async () => jest.advanceTimersByTime(TOAST_ACTION_DURATION_MS * 3));
      expect(shownText()).not.toBeNull();
      const close = renderer!.root.findAll(
        (node) => node.props.accessibilityLabel === 'Cerrar' && typeof node.props.onPress === 'function',
      )[0];
      await act(async () => close.props.onPress());
      expect(shownText()).toBeNull();
      expect(undo).not.toHaveBeenCalled();
      reader.mockRestore();
    });
  });
});
