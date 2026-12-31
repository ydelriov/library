import { createContext, useContext, type ReactNode } from 'react';
import type { TextStyle } from 'react-native';

import { useBoldText } from './accessibility';
import { typography, type FontFamily, type FontWeight, type TypographyVariant } from './tokens';

export type FontStatus = 'loading' | 'ready' | 'failed';

interface TypographySettings {
  /** Literata and Nunito loaded; otherwise the system font is used. */
  fontsReady: boolean;
  /** The system's «Bold Text»: every weight goes one step up. */
  boldText: boolean;
}

const TypographyContext = createContext<TypographySettings>({ fontsReady: false, boldText: false });

/** Put once at the root (app/_layout.tsx), once the fonts have loaded or failed. */
export function TypographyProvider({ fonts, children }: { fonts: FontStatus; children: ReactNode }) {
  const boldText = useBoldText();
  return (
    <TypographyContext.Provider value={{ fontsReady: fonts === 'ready', boldText }}>
      {children}
    </TypographyContext.Provider>
  );
}

const FILES: Record<FontFamily, Partial<Record<FontWeight, string>>> = {
  Literata: { '600': 'Literata_600SemiBold', '700': 'Literata_700Bold' },
  Nunito: {
    '400': 'Nunito_400Regular',
    '600': 'Nunito_600SemiBold',
    '700': 'Nunito_700Bold',
    '800': 'Nunito_800ExtraBold',
    '900': 'Nunito_900Black',
  },
};

// «Bold Text» (DESIGN.md § Typography): 400→700, 600→800, 700→900; Literata 600→700.
const BOLDER: Record<FontFamily, Partial<Record<FontWeight, FontWeight>>> = {
  Literata: { '600': '700', '700': '700' },
  Nunito: { '400': '700', '600': '800', '700': '900', '800': '900', '900': '900' },
};

/**
 * The loaded file of `weight` in `family`, or of the nearest loaded weight (the heavier one on a
 * tie), so a weight without its own file never drops to the system font.
 */
export function fontFile(family: FontFamily, weight: FontWeight): string {
  const files = FILES[family];
  const exact = files[weight];
  if (exact) return exact;
  const target = Number(weight);
  const nearest = (Object.keys(files) as FontWeight[]).sort(
    (a, b) => Math.abs(Number(a) - target) - Math.abs(Number(b) - target) || Number(b) - Number(a),
  )[0];
  return files[nearest] as string;
}

/**
 * Font style of a variant of the type scale, with the real file of each weight (never a weight
 * that is not loaded). `weight` overrides the variant's weight (e.g. the active tab label, 700).
 */
export function fontStyle(
  variant: TypographyVariant,
  settings: TypographySettings,
  weight?: FontWeight,
): TextStyle {
  const style = typography[variant];
  const base = weight ?? style.fontWeight;
  const actual = settings.boldText ? (BOLDER[style.fontFamily][base] ?? base) : base;
  const file = fontFile(style.fontFamily, actual);
  const letterSpacing =
    'letterSpacing' in style ? style.letterSpacing * style.fontSize : undefined;
  return {
    fontSize: style.fontSize,
    lineHeight: Math.round(style.fontSize * style.lineHeight),
    letterSpacing,
    // A loaded file carries its own weight; asking for it again would synthesize a bolder one.
    ...(settings.fontsReady ? { fontFamily: file } : { fontWeight: actual }),
  };
}

export function useTypography(): TypographySettings {
  return useContext(TypographyContext);
}
