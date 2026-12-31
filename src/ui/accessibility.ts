import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet } from 'react-native';

/**
 * ARIA props that react-native-web renders but React Native's types do not declare. Spread them on
 * a View, Text or Pressable; React Native ignores them on iPhone and Android.
 */
type AriaProps = Record<string, string | number | boolean | undefined>;

/** A heading of the given level (`<h1>`, `<h2>` on the web; a header for VoiceOver and TalkBack). */
export function headingProps(level: 1 | 2 | 3): AriaProps {
  return { accessibilityRole: 'header', role: 'heading', 'aria-level': level };
}

/** Marks the destination of the current screen (`aria-current="page"` on the web). */
export function currentPageProps(current: boolean): AriaProps {
  return Platform.OS === 'web' ? { 'aria-current': current ? 'page' : undefined } : {};
}

/** Present for screen readers, invisible on screen (e.g. the «Leyendo» heading next to the wordmark). */
export const visuallyHidden = StyleSheet.create({
  style: {
    position: 'absolute',
    width: 1,
    height: 1,
    margin: -1,
    padding: 0,
    overflow: 'hidden',
    borderWidth: 0,
  },
}).style;

function useAccessibilitySetting(
  read: () => Promise<boolean>,
  event: 'reduceMotionChanged' | 'boldTextChanged',
): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    read()
      .then((value) => {
        if (active) setEnabled(value);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener(event, (value: boolean) => setEnabled(value));
    return () => {
      active = false;
      subscription?.remove();
    };
  }, [read, event]);
  return enabled;
}

const readReduceMotion = () => AccessibilityInfo.isReduceMotionEnabled();
const readBoldText = () =>
  Platform.OS === 'ios' ? AccessibilityInfo.isBoldTextEnabled() : Promise.resolve(false);

/** The system's «Reduce motion» (`prefers-reduced-motion` on the web). */
export function useReducedMotion(): boolean {
  return useAccessibilitySetting(readReduceMotion, 'reduceMotionChanged');
}

/** iOS «Bold Text». Android's font weight adjustment and the web do not expose it. */
export function useBoldText(): boolean {
  return useAccessibilitySetting(readBoldText, 'boldTextChanged');
}

/**
 * Web: marks a Pressable `aria-disabled` while it stays a Tab stop (EXPERIENCE.md § Botón primario:
 * the reason is read next to it). react-native-web draws Pressable's `disabled` as a native
 * `disabled` button, which leaves the Tab order, and overwrites an `aria-disabled` prop, so the
 * attribute is set on the element itself. Call it from the Pressable's ref; no-op off the web.
 */
export function setWebAriaDisabled(node: unknown, disabled: boolean): void {
  if (Platform.OS !== 'web') return;
  const element = node as { setAttribute?: (name: string, value: string) => void; removeAttribute?: (name: string) => void } | null;
  if (!element?.setAttribute || !element.removeAttribute) return;
  if (disabled) element.setAttribute('aria-disabled', 'true');
  else element.removeAttribute('aria-disabled');
}

/**
 * Web: makes a subtree inert (no focus, no pointer, hidden from screen readers), e.g. a tab under a
 * modal flow. Call it from the View's ref; no-op off the web.
 */
export function setWebInert(node: unknown, inert: boolean): void {
  if (Platform.OS !== 'web') return;
  const element = node as { setAttribute?: (name: string, value: string) => void; removeAttribute?: (name: string) => void } | null;
  if (!element?.setAttribute || !element.removeAttribute) return;
  if (inert) {
    element.setAttribute('inert', '');
    element.setAttribute('aria-hidden', 'true');
  } else {
    element.removeAttribute('inert');
    element.removeAttribute('aria-hidden');
  }
}

/**
 * The language of a text in another language than the app's (a Libro's title): `lang` on the web,
 * `accessibilityLanguage` on the phone, so screen readers pronounce it right. Nothing for null.
 */
export function languageProps(language: string | null | undefined): AriaProps {
  if (!language) return {};
  return Platform.OS === 'web' ? { lang: language } : { accessibilityLanguage: language };
}
