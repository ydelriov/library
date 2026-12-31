import { Literata_600SemiBold } from '@expo-google-fonts/literata/600SemiBold';
import { Literata_700Bold } from '@expo-google-fonts/literata/700Bold';
import { Nunito_400Regular } from '@expo-google-fonts/nunito/400Regular';
import { Nunito_600SemiBold } from '@expo-google-fonts/nunito/600SemiBold';
import { Nunito_700Bold } from '@expo-google-fonts/nunito/700Bold';
import { Nunito_800ExtraBold } from '@expo-google-fonts/nunito/800ExtraBold';
import { Nunito_900Black } from '@expo-google-fonts/nunito/900Black';
import { useFonts } from 'expo-font';
import { useEffect, useState } from 'react';

import type { FontStatus } from './typography';

/**
 * The real weights DESIGN.md uses (never a synthesized weight): Literata 600/700 for book titles,
 * big titles and the wordmark; Nunito 400/600/700 for the interface, plus 800/900 for the system's
 * «Bold Text» setting. Only these files are bundled (one import per weight).
 */
const FONT_FILES = {
  Literata_600SemiBold,
  Literata_700Bold,
  Nunito_400Regular,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
  Nunito_900Black,
};

/** After this long without the fonts, the app stops waiting and uses the system font. */
export const FONT_TIMEOUT_MS = 3000;

/**
 * Loads Literata and Nunito. `failed` when a file cannot be loaded or the load stalls for
 * FONT_TIMEOUT_MS: the app then keeps going with the system font (src/ui/Text.tsx), so the splash
 * screen never waits forever.
 */
export function useAppFonts(): FontStatus {
  const [loaded, error] = useFonts(FONT_FILES);
  const [timedOut, setTimedOut] = useState(false);
  const settled = loaded || error != null;
  useEffect(() => {
    if (settled) return;
    const timer = setTimeout(() => setTimedOut(true), FONT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [settled]);
  if (loaded) return 'ready';
  return error || timedOut ? 'failed' : 'loading';
}
