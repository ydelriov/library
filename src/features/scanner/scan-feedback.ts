import * as Haptics from 'expo-haptics';

/** A short vibration when the Escáner reads an ISBN. Never fails: without haptics, nothing. */
export function scanFeedback(): void {
  try {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  } catch {
    // No haptic engine (or the module): nothing to feel.
  }
}
