// The Toast store and ToastHost: hides after TOAST_DURATION_MS, one at a time, and a newer Toast is
// never hidden by the timer of the one it replaced.
import { act } from 'react';
import { AccessibilityInfo, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import { hideToast, showToast, TOAST_DURATION_MS, ToastHost } from '../Toast';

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
        <ToastHost />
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
          <ToastHost />
        </SafeAreaProvider>,
      );
    });
    await act(async () => jest.advanceTimersByTime(0));
    expect(shownText()).toBeNull();
  });
});
