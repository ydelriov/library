import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { visuallyHidden } from './accessibility';
import { Icon } from './icons/Icon';
import { useWideLayout } from './layout';
import { Text } from './Text';
import { focusStyles, useTheme, type FocusableState } from './theme';
import { rounded, spacing } from './tokens';

/** The Toast's action («Deshacer»): drawn as underlined 700 text with a 48 touch area. */
export interface ToastAction {
  label: string;
  hint?: string;
  /** Said after the message, so the action is known without reaching it («Deshacer disponible.»). */
  available: string;
  onPress: () => void;
}

export interface ToastMessage {
  id: number;
  /** The whole sentence, as read by screen readers («Guardado en Tengo.»). */
  text: string;
  /** Part of `text` drawn in 700 («Tengo»). */
  emphasis?: string;
  /** When it was shown (ms): a Toast mounted later than its duration is not shown. */
  shownAt: number;
  action?: ToastAction;
  /**
   * The screen that showed it (see useToastScope): Ctrl/Cmd+Z runs the action only while that
   * screen is mounted.
   */
  scope?: string;
}

/** A Toast without an action stays this long (EXPERIENCE.md § Toast). */
export const TOAST_DURATION_MS = 4000;

/** A Toast with an action («Deshacer») stays at least this long (EXPERIENCE.md § Toast). */
export const TOAST_ACTION_DURATION_MS = 10_000;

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
export function showToast(
  text: string,
  emphasis?: string,
  options: { action?: ToastAction; scope?: string } = {},
): number {
  const id = nextId++;
  publish({ id, text, emphasis, shownAt: Date.now(), action: options.action, scope: options.scope });
  return id;
}

/**
 * Hides the Toast on screen if a screen showed it with a scope (those belong to the signed-in
 * Reader, e.g. «Deshacer» of the Biblioteca): on sign-out it must not act for the next one.
 */
export function hideScopedToast(): void {
  if (current?.scope) publish(null);
}

// Screens mounted now that show Toasts with a scope (count: the same screen can mount twice).
const mountedScopes = new Map<string, number>();

/** Marks `scope` as mounted while the calling component is (Ctrl/Cmd+Z works for its Toasts). */
export function useToastScope(scope: string): void {
  useEffect(() => {
    mountedScopes.set(scope, (mountedScopes.get(scope) ?? 0) + 1);
    return () => {
      const left = (mountedScopes.get(scope) ?? 1) - 1;
      if (left > 0) mountedScopes.set(scope, left);
      else mountedScopes.delete(scope);
    };
  }, [scope]);
}

/**
 * The undo shortcut as said in the Toast's announcement on the web («⌘Z» on a Mac, «Ctrl+Z»
 * elsewhere); null off the web.
 */
export function undoShortcutLabel(): string | null {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return null;
  const platform = `${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`;
  return /Mac|iPhone|iPad/.test(platform) ? '⌘Z' : 'Ctrl+Z';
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

/** Whether a screen reader is on (iPhone and Android; the web cannot tell, so false there). */
function useScreenReader(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    // react-native-web always answers true: on the web the Toast waits on focus and pointer instead.
    if (Platform.OS === 'web') return;
    let active = true;
    AccessibilityInfo.isScreenReaderEnabled()
      .then((value) => {
        if (active) setEnabled(value);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', (value: boolean) =>
      setEnabled(value),
    );
    return () => {
      active = false;
      subscription?.remove();
    };
  }, []);
  return enabled;
}

/** Android's «Time to take action», when longer than the Toast's own minimum. */
function useActionDuration(): number {
  const [duration, setDuration] = useState(TOAST_ACTION_DURATION_MS);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let active = true;
    AccessibilityInfo.getRecommendedTimeoutMillis(TOAST_ACTION_DURATION_MS)
      .then((value) => {
        if (active) setDuration(Math.max(TOAST_ACTION_DURATION_MS, value));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return duration;
}

export interface ToastHostProps {
  /** Accessible name of the Toast's «Cerrar» (shown with a screen reader on, when it has an action). */
  closeLabel: string;
}

/**
 * Toast (`toast`, DESIGN.md / EXPERIENCE.md): inverted pill (`toast-bg` / `toast-text`, icon in
 * `toast-icon`), at the bottom above the bar, announced without moving the focus (`role="status"`
 * on the web, the screen reader's announcement on the phone). Without an action it hides after
 * 4 s; with one («Deshacer») after at least 10 s (Android's «Time to take action» if longer), and
 * with a screen reader on (phone) it does not hide by itself: «Cerrar», a new Toast or Esc close it.
 * On the web it waits while hovered or focused; Esc closes it and Ctrl/Cmd+Z runs its action. Mount
 * it once, over the app. The live region is always there, so the message is announced when it
 * appears (with the action said: «Guardado en Tengo. Deshacer disponible.»).
 */
export function ToastHost({ closeLabel }: ToastHostProps) {
  const { colors, elevation } = useTheme();
  const message = useCurrentToast();
  const insets = useSafeAreaInsets();
  const wide = useWideLayout();
  const screenReader = useScreenReader();
  const actionDuration = useActionDuration();
  // Web: the Toast waits while the pointer is over it or the focus is inside it (only that Toast:
  // a new one starts without the pause).
  const [pausedId, setPausedId] = useState<number | null>(null);
  const paused = message !== null && pausedId === message.id;
  // When the Toast on screen hides; restarted at full length after a pause.
  const deadline = useRef<{ id: number; at: number } | null>(null);
  const action = message?.action;
  // With an action and a screen reader on, it stays until closed.
  const stays = Boolean(action) && screenReader;

  useEffect(() => {
    if (!message) return;
    const duration = message.action ? actionDuration : TOAST_DURATION_MS;
    if (deadline.current?.id !== message.id) {
      deadline.current = { id: message.id, at: message.shownAt + duration };
    }
    if (paused || stays) {
      deadline.current = { id: message.id, at: Number.POSITIVE_INFINITY };
      return;
    }
    if (deadline.current.at === Number.POSITIVE_INFINITY) {
      deadline.current = { id: message.id, at: Date.now() + duration };
    }
    // A Toast older than its duration (e.g. shown while this host was not mounted) hides at once.
    const timer = setTimeout(() => hideToast(message.id), Math.max(0, deadline.current.at - Date.now()));
    return () => clearTimeout(timer);
  }, [message, paused, stays, actionDuration]);

  // iPhone and Android: said out loud (iOS does not announce live regions). The web uses the
  // `role="status"` region below.
  useEffect(() => {
    if (!message || Platform.OS === 'web') return;
    AccessibilityInfo.announceForAccessibility(
      message.action ? `${message.text} ${message.action.available}` : message.text,
    );
  }, [message]);

  // Web keyboard: Esc closes the Toast; Ctrl/Cmd+Z runs its action while it is on screen.
  useEffect(() => {
    if (Platform.OS !== 'web' || !message || typeof document === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      // Another handler took the key, or a Hoja is open (its own Esc closes it): not the Toast's.
      if (event.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      if (event.key === 'Escape') {
        hideToast(message.id);
        return;
      }
      const undo = (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'z';
      if (!undo || !message.action) return;
      // Only while the screen that showed it is there.
      if (message.scope && !mountedScopes.has(message.scope)) return;
      // Text fields keep their own undo.
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA'].includes(target.tagName))) return;
      event.preventDefault();
      runAction(message);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [message]);

  const pause = () => setPausedId(message?.id ?? null);
  const resume = () => setPausedId(null);
  const webPause = (
    Platform.OS === 'web'
      ? { onPointerEnter: pause, onPointerLeave: resume, onFocus: pause, onBlur: resume }
      : {}
  ) as object;

  const [before, strong, after] = message ? parts(message) : ['', '', ''];
  const ring = (focused?: boolean) => (focused ? [focusStyles.ring, { outlineColor: colors.focusRingOnInverse }] : null);
  return (
    <View
      pointerEvents="box-none"
      style={[styles.host, { bottom: (wide ? spacing['6'] : TAB_BAR_ROOM) + insets.bottom }]}
    >
      <View
        {...webPause}
        {...(message ? { testID: 'toast' } : {})}
        style={message ? [styles.toast, { backgroundColor: colors.toastBg, boxShadow: elevation.lifted }] : styles.empty}
      >
        {message ? <Icon name="check" color={colors.toastIcon} size={20} /> : null}
        {/* The live region is always mounted; only the message is in it (the action is said in words). */}
        <View {...(Platform.OS === 'web' ? { role: 'status', 'aria-live': 'polite' } : {})} style={styles.region}>
          {message ? (
            <Text variant="meta" style={{ color: colors.toastText }}>
              {before}
              {strong ? (
                <Text variant="meta-strong" style={{ color: colors.toastText }}>
                  {strong}
                </Text>
              ) : null}
              {after}
            </Text>
          ) : null}
          {action && Platform.OS === 'web' ? <Text style={visuallyHidden}>{` ${action.available}`}</Text> : null}
        </View>
        {action && message ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={action.label}
            accessibilityHint={action.hint}
            hitSlop={8}
            onPress={() => runAction(message)}
            style={({ pressed, focused }: FocusableState) => [
              styles.action,
              { opacity: pressed ? 0.7 : 1 },
              ring(focused),
            ]}
          >
            <Text variant="meta-strong" style={[styles.actionText, { color: colors.toastText }]}>
              {action.label}
            </Text>
          </Pressable>
        ) : null}
        {stays && message ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={closeLabel}
            onPress={() => hideToast(message.id)}
            style={({ focused }: FocusableState) => [styles.close, ring(focused)]}
          >
            <Icon name="cerrar" color={colors.toastText} size={20} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Runs the Toast's action once and hides it. */
function runAction(message: ToastMessage): void {
  if (current?.id !== message.id || !message.action) return;
  hideToast(message.id);
  message.action.onPress();
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: spacing['screen-margin'],
    right: spacing['screen-margin'],
    alignItems: 'center',
  },
  empty: { maxWidth: '100%' },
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
  region: { flexShrink: 1 },
  action: {
    minHeight: spacing['target-min'],
    justifyContent: 'center',
    paddingHorizontal: spacing['2'],
    marginVertical: -spacing['3'],
    borderRadius: rounded.full,
  },
  actionText: { textDecorationLine: 'underline' },
  close: {
    width: spacing['target-min'],
    height: spacing['target-min'],
    marginVertical: -spacing['3'],
    marginRight: -spacing['3'],
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: rounded.full,
  },
});
