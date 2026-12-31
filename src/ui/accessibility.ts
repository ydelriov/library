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
