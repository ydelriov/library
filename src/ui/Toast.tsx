import { useEffect, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from './icons/Icon';
import { useWideLayout } from './layout';
import { Text } from './Text';
import { useTheme } from './theme';
import { rounded, spacing } from './tokens';

export interface ToastMessage {
  id: number;
  /** The whole sentence, as read by screen readers («Guardado en Tengo.»). */
  text: string;
  /** Part of `text` drawn in 700 («Tengo»). */
  emphasis?: string;
}

/** A Toast without an action stays this long (EXPERIENCE.md § Toast). */
export const TOAST_DURATION_MS = 4000;

let current: ToastMessage | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function publish(next: ToastMessage | null): void {
  current = next;
  for (const listener of [...listeners]) listener();
}

/**
 * Shows a Toast (one at a time: a new one replaces the one on screen). It outlives the screen that
 * asked for it, so Agregar can close and the origin tab shows it.
 */
export function showToast(text: string, emphasis?: string): void {
  publish({ id: nextId++, text, emphasis });
}

/** Hides the Toast on screen (or only `id`, if it is still that one). */
export function hideToast(id?: number): void {
  if (current && (id === undefined || current.id === id)) publish(null);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getCurrent = () => current;

/** The Toast on screen, or null. */
export function useCurrentToast(): ToastMessage | null {
  return useSyncExternalStore(subscribe, getCurrent, getCurrent);
}

/** Space the bottom bar takes below 1024 px (bar + raised Agregar), so the Toast sits above it. */
const TAB_BAR_ROOM = 104;

function parts(message: ToastMessage): [string, string, string] {
  const at = message.emphasis ? message.text.indexOf(message.emphasis) : -1;
  if (!message.emphasis || at === -1) return [message.text, '', ''];
  return [message.text.slice(0, at), message.emphasis, message.text.slice(at + message.emphasis.length)];
}

/**
 * Toast (`toast`, DESIGN.md / EXPERIENCE.md): inverted pill (`toast-bg` / `toast-text`, icon in
 * `toast-icon`), at the bottom above the bar, announced as a status (`role="status"`, polite)
 * without moving the focus. Without an action it hides after 4 s. Mount it once, over the app.
 * The live region is always there, so the message is announced when it appears.
 */
export function ToastHost() {
  const { colors, elevation } = useTheme();
  const message = useCurrentToast();
  const insets = useSafeAreaInsets();
  const wide = useWideLayout();

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => hideToast(message.id), TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [message]);

  const [before, strong, after] = message ? parts(message) : ['', '', ''];
  return (
    <View
      pointerEvents="box-none"
      style={[styles.host, { bottom: (wide ? spacing['6'] : TAB_BAR_ROOM) + insets.bottom }]}
    >
      <View role="status" aria-live="polite" accessibilityLiveRegion="polite" style={styles.region}>
        {message ? (
          <View
            testID="toast"
            style={[styles.toast, { backgroundColor: colors.toastBg, boxShadow: elevation.lifted }]}
          >
            <Icon name="check" color={colors.toastIcon} size={20} />
            <Text variant="meta" style={[styles.text, { color: colors.toastText }]}>
              {before}
              {strong ? (
                <Text variant="meta-strong" style={{ color: colors.toastText }}>
                  {strong}
                </Text>
              ) : null}
              {after}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: spacing['screen-margin'],
    right: spacing['screen-margin'],
    alignItems: 'center',
  },
  region: { maxWidth: '100%' },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['2'],
    paddingVertical: spacing['3'],
    paddingHorizontal: spacing['5'],
    // A pill on one line; grows in height with 24 corners when the text wraps.
    borderRadius: rounded.card,
    maxWidth: spacing['column-content-max'],
  },
  text: { flexShrink: 1 },
});
