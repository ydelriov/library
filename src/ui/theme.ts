import { StyleSheet, useColorScheme } from 'react-native';

import { components, elevation, palette, type Colors, type Elevation } from './tokens';

export { palette, type Colors };

export type ColorScheme = 'light' | 'dark';

export interface Theme {
  scheme: ColorScheme;
  dark: boolean;
  colors: Colors;
  elevation: Elevation;
}

/** The Readi theme for the system color mode (light by day, Nocturno by night; no app switch). */
export function useTheme(): Theme {
  const scheme: ColorScheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return { scheme, dark: scheme === 'dark', colors: palette[scheme], elevation: elevation[scheme] };
}

/** Colors of the current system mode. */
export function useColors(): Colors {
  return palette[useColorScheme() === 'dark' ? 'dark' : 'light'];
}

/** react-native-web also reports keyboard focus to Pressable styles (absent on native). */
export type FocusableState = { pressed: boolean; focused?: boolean; hovered?: boolean };

/**
 * Focus ring (DESIGN.md: 3 px, 2 px offset). Pair it with `outlineColor: colors.focusRing`
 * (`focusRingOnInverse` on inverted surfaces). Only keyboard focus reaches Pressable's `focused`.
 */
export const focusStyles = StyleSheet.create({
  ring: {
    outlineStyle: 'solid',
    outlineWidth: components.focusRing.width,
    outlineOffset: components.focusRing.offset,
  },
});
