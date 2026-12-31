/**
 * Readi design tokens, copied exactly from DESIGN.md (frontmatter). Change them there first.
 * `src/ui/__tests__/tokens.test.ts` checks that both files agree, that every color has its `-dark`
 * pair and that the contrast pairs DESIGN.md declares meet WCAG AA.
 */

/** Every color token of DESIGN.md, with its exact name (light, `-dark` pairs, shadows and glows). */
export const colorTokens = {
  background: '#FFFFFF',
  surface: '#FFFCF2',
  'surface-raised': '#F1EDFA',
  'surface-lifted': '#FFFFFF',
  ink: '#1D1729',
  'ink-secondary': '#5E5770',
  primary: '#FFCB2E',
  'on-primary': '#1D1729',
  accent: '#7B3FE4',
  'accent-tint': '#F1E9FE',
  'selected-fill': '#7B3FE4',
  'on-selected-fill': '#FFFFFF',
  racha: '#7B3FE4',
  'on-racha': '#FFFFFF',
  'wordmark-pill': '#FFCB2E',
  'on-wordmark-pill': '#1D1729',
  success: '#1A7346',
  warning: '#8A5A00',
  error: '#C4262E',
  border: '#EEE6D2',
  'field-border': '#8A829C',
  'focus-ring': '#7B3FE4',
  'focus-ring-on-inverse': '#FFCB2E',
  'tab-bar-bg': '#FFFFFF',
  'toast-bg': '#1D1729',
  'toast-text': '#FFFFFF',
  'toast-icon': '#FFCB2E',
  'estado-quiero': '#6B2FD6',
  'estado-quiero-bg': '#F1E9FE',
  'estado-tengo': '#0B6680',
  'estado-tengo-bg': '#E2F3F8',
  'estado-leyendo': '#7A4E00',
  'estado-leyendo-bg': '#FFF0BF',
  'estado-leido': '#1B7347',
  'estado-leido-bg': '#E2F5E9',
  'estado-abandonado': '#9A3550',
  'estado-abandonado-bg': '#FBE7EC',
  'shadow-lifted-near': '#7B3FE414',
  'shadow-lifted-far': '#7B3FE421',
  'shadow-add': '#FFCB2E8C',
  'shadow-cover': '#1D172933',
  'shadow-tab-bar': '#1D172912',
  scrim: '#1D172973',
  'scanner-bg': '#000000',
  'scanner-guide': '#FFFFFF',
  'background-dark': '#15112A',
  'surface-dark': '#201A38',
  'surface-raised-dark': '#2C2547',
  'surface-lifted-dark': '#342C55',
  'ink-dark': '#F6F2FF',
  'ink-secondary-dark': '#ADA5C9',
  'primary-dark': '#FFD54A',
  'on-primary-dark': '#15112A',
  'accent-dark': '#C4A6FF',
  'accent-tint-dark': '#342B50',
  'selected-fill-dark': '#C4A6FF',
  'on-selected-fill-dark': '#15112A',
  'racha-dark': '#A685FF',
  'on-racha-dark': '#15112A',
  'wordmark-pill-dark': '#FFD54A',
  'on-wordmark-pill-dark': '#15112A',
  'success-dark': '#7FD4A6',
  'warning-dark': '#FFD66B',
  'error-dark': '#FF9494',
  'border-dark': '#3A3259',
  'field-border-dark': '#8F86B3',
  'focus-ring-dark': '#C4A6FF',
  'focus-ring-on-inverse-dark': '#7B3FE4',
  'tab-bar-bg-dark': '#201A38',
  'toast-bg-dark': '#F6F2FF',
  'toast-text-dark': '#1D1729',
  'toast-icon-dark': '#7B3FE4',
  'estado-quiero-dark': '#C4A6FF',
  'estado-quiero-bg-dark': '#342B50',
  'estado-tengo-dark': '#8ED6EC',
  'estado-tengo-bg-dark': '#1B3345',
  'estado-leyendo-dark': '#FFD66B',
  'estado-leyendo-bg-dark': '#3A3020',
  'estado-leido-dark': '#7FD4A6',
  'estado-leido-bg-dark': '#1B3A2F',
  'estado-abandonado-dark': '#F5A3B7',
  'estado-abandonado-bg-dark': '#41243A',
  'shadow-lifted-dark': '#0000004D',
  'shadow-cover-dark': '#0000004D',
  'scrim-dark': '#0000008C',
  'scanner-bg-dark': '#000000',
  'scanner-guide-dark': '#FFFFFF',
  'glow-primary-dark': '#FFD54A44',
  'glow-add-dark': '#FFD54A55',
  'glow-racha-dark': '#A685FF44',
  'glow-wordmark-dark': '#FFD54A66',
  'halo-cover-dark': '#FFD54A44',
} as const;

export type ColorToken = keyof typeof colorTokens;

/**
 * Tokens that exist in a single mode on purpose (DESIGN.md § Colors): light shadows have no night
 * pair, and the night has its own shadows and glows (decorative only).
 */
export const LIGHT_ONLY_COLORS = [
  'shadow-lifted-near',
  'shadow-lifted-far',
  'shadow-add',
  'shadow-tab-bar',
] as const;
export const DARK_ONLY_COLORS = [
  'shadow-lifted-dark',
  'glow-primary-dark',
  'glow-add-dark',
  'glow-racha-dark',
  'glow-wordmark-dark',
  'halo-cover-dark',
] as const;

/** Light tokens that have a `-dark` pair: the colors a screen uses in both modes. */
export const PAIRED_COLORS = [
  'background',
  'surface',
  'surface-raised',
  'surface-lifted',
  'ink',
  'ink-secondary',
  'primary',
  'on-primary',
  'accent',
  'accent-tint',
  'selected-fill',
  'on-selected-fill',
  'racha',
  'on-racha',
  'wordmark-pill',
  'on-wordmark-pill',
  'success',
  'warning',
  'error',
  'border',
  'field-border',
  'focus-ring',
  'focus-ring-on-inverse',
  'tab-bar-bg',
  'toast-bg',
  'toast-text',
  'toast-icon',
  'estado-quiero',
  'estado-quiero-bg',
  'estado-tengo',
  'estado-tengo-bg',
  'estado-leyendo',
  'estado-leyendo-bg',
  'estado-leido',
  'estado-leido-bg',
  'estado-abandonado',
  'estado-abandonado-bg',
  'shadow-cover',
  'scrim',
  'scanner-bg',
  'scanner-guide',
] as const;

type PairedColor = (typeof PAIRED_COLORS)[number];
type Camel<S extends string> = S extends `${infer Head}-${infer Tail}`
  ? `${Head}${Capitalize<Camel<Tail>>}`
  : S;

/** A screen's colors in one mode, with camelCase names (`ink-secondary` → `inkSecondary`). */
export type Colors = { [K in PairedColor as Camel<K>]: string };

function camel(name: string): string {
  return name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

function colorsFor(mode: 'light' | 'dark'): Colors {
  const entries = PAIRED_COLORS.map((name) => {
    const token = (mode === 'dark' ? `${name}-dark` : name) as ColorToken;
    return [camel(name), colorTokens[token]];
  });
  return Object.fromEntries(entries) as Colors;
}

export const palette: Record<'light' | 'dark', Colors> = {
  light: colorsFor('light'),
  dark: colorsFor('dark'),
};

/**
 * Shadows and glows (DESIGN.md § Elevation & Depth), as CSS `boxShadow` strings built only from
 * tokens. `null` where the mode has none (glows are night-only; light shadows have no night pair).
 */
export interface Elevation {
  lifted: string;
  cover: string;
  add: string;
  tabBar: string | null;
  primaryGlow: string | null;
  rachaGlow: string | null;
  coverHalo: string | null;
  /** Lamp glow around the wordmark's «i» pill (night only). */
  wordmarkGlow: string | null;
}

export const elevation: Record<'light' | 'dark', Elevation> = {
  light: {
    lifted: `0 2px 4px ${colorTokens['shadow-lifted-near']}, 0 12px 28px ${colorTokens['shadow-lifted-far']}`,
    cover: `0 4px 10px ${colorTokens['shadow-cover']}`,
    add: `0 6px 16px ${colorTokens['shadow-add']}`,
    tabBar: `0 -2px 16px ${colorTokens['shadow-tab-bar']}`,
    primaryGlow: null,
    rachaGlow: null,
    coverHalo: null,
    wordmarkGlow: null,
  },
  dark: {
    lifted: `0 8px 24px ${colorTokens['shadow-lifted-dark']}`,
    cover: `0 4px 10px ${colorTokens['shadow-cover-dark']}`,
    add: `0 0 22px ${colorTokens['glow-add-dark']}`,
    tabBar: null,
    primaryGlow: `0 0 16px ${colorTokens['glow-primary-dark']}`,
    rachaGlow: `0 0 12px ${colorTokens['glow-racha-dark']}`,
    coverHalo: `0 0 44px ${colorTokens['halo-cover-dark']}`,
    wordmarkGlow: `0 0 18px ${colorTokens['glow-wordmark-dark']}`,
  },
};

export type FontFamily = 'Literata' | 'Nunito';
export type FontWeight = '400' | '600' | '700' | '800' | '900';

export interface TypeStyle {
  fontFamily: FontFamily;
  fontSize: number;
  fontWeight: FontWeight;
  /** Multiplier of fontSize, as in DESIGN.md. */
  lineHeight: number;
  /** In em. */
  letterSpacing?: number;
}

/** Type scale of DESIGN.md (sizes at 100 %; they scale with the system font size). */
export const typography = {
  wordmark: { fontFamily: 'Literata', fontSize: 26, fontWeight: '700', lineHeight: 1.1, letterSpacing: -0.01 },
  'headline-lg': { fontFamily: 'Literata', fontSize: 32, fontWeight: '600', lineHeight: 1.15 },
  headline: { fontFamily: 'Literata', fontSize: 24, fontWeight: '600', lineHeight: 1.2 },
  'book-title': { fontFamily: 'Literata', fontSize: 20, fontWeight: '600', lineHeight: 1.2 },
  'book-title-sm': { fontFamily: 'Literata', fontSize: 17, fontWeight: '600', lineHeight: 1.2 },
  title: { fontFamily: 'Nunito', fontSize: 20, fontWeight: '700', lineHeight: 1.25 },
  body: { fontFamily: 'Nunito', fontSize: 17, fontWeight: '400', lineHeight: 1.45 },
  'body-strong': { fontFamily: 'Nunito', fontSize: 17, fontWeight: '700', lineHeight: 1.45 },
  'body-sm': { fontFamily: 'Nunito', fontSize: 16, fontWeight: '400', lineHeight: 1.45 },
  meta: { fontFamily: 'Nunito', fontSize: 15, fontWeight: '400', lineHeight: 1.4 },
  button: { fontFamily: 'Nunito', fontSize: 16, fontWeight: '700', lineHeight: 1.2 },
  chip: { fontFamily: 'Nunito', fontSize: 14, fontWeight: '600', lineHeight: 1.2 },
  'meta-strong': { fontFamily: 'Nunito', fontSize: 15, fontWeight: '700', lineHeight: 1.4 },
  label: { fontFamily: 'Nunito', fontSize: 13, fontWeight: '600', lineHeight: 1.3, letterSpacing: 0.02 },
  timer: { fontFamily: 'Nunito', fontSize: 56, fontWeight: '600', lineHeight: 1.0 },
} as const satisfies Record<string, TypeStyle>;

export type TypographyVariant = keyof typeof typography;

export const rounded = {
  'cover-sm': 8,
  cover: 14,
  card: 24,
  'tab-bar': 28,
  full: 9999,
} as const;

export const spacing = {
  '1': 4,
  '2': 8,
  '3': 12,
  '4': 16,
  '5': 20,
  '6': 24,
  '7': 32,
  '8': 48,
  'card-padding': 14,
  'card-gap': 14,
  'screen-margin': 20,
  'target-min': 48,
  'column-max': 480,
  'column-content-max': 560,
  'ficha-aside-width': 320,
  'ficha-main-max': 600,
  'tab-bar-max': 480,
  'side-rail-width': 240,
  'breakpoint-tablet': 768,
  'breakpoint-wide': 1024,
} as const;

/** Component measures used by src/ui (DESIGN.md § components). */
export const components = {
  focusRing: { width: 3, offset: 2 },
  iconStroke: 2.2,
  /** Opacity of the duotone inner fill (decorative). */
  iconFillOpacity: 0.28,
  iconButton: { size: 48, iconSize: 24 },
  /** Campo de texto and Buscador: functional border and side padding. */
  textField: { borderWidth: 1.5, paddingX: 18 },
  /** Portada sizes (w × h) and the text cover. */
  cover: { card: { width: 92, height: 138 }, hero: { width: 156, height: 232 } },
  coverMini: { width: 40, height: 60 },
  tabBar: { activePill: { width: 56, height: 32 }, iconSize: 22, labelMaxScale: 1.3 },
  sideRail: { iconSize: 24 },
  addButton: { size: 60, iconSize: 28, lift: 34, ring: 4 },
  /** «i» pill of the wordmark, in em of the wordmark size. */
  wordmark: { pillRadius: 0.18, pillPaddingX: 0.06, glowBlur: 18 },
} as const;
