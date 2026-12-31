import fs from 'node:fs';
import path from 'node:path';

import {
  colorTokens,
  DARK_ONLY_COLORS,
  LIGHT_ONLY_COLORS,
  PAIRED_COLORS,
  palette,
  rounded,
  spacing,
  typography,
  type ColorToken,
} from '../tokens';

const DESIGN = path.resolve(
  __dirname,
  '../../../_bmad-output/planning-artifacts/ux-designs/ux-library-2026-12-29/DESIGN.md',
);

/** Top-level block of the DESIGN.md frontmatter (`colors`, `typography`, …) as its raw lines. */
function frontmatterBlock(name: string): string[] {
  if (!fs.existsSync(DESIGN)) {
    throw new Error(`DESIGN.md not found at ${DESIGN}: src/ui/tokens.ts is checked against it.`);
  }
  const frontmatter = fs.readFileSync(DESIGN, 'utf8').split(/^---$/m)[1];
  if (!frontmatter) throw new Error(`${DESIGN} has no YAML frontmatter.`);
  const lines = frontmatter.split('\n');
  const start = lines.indexOf(`${name}:`);
  if (start === -1) throw new Error(`${DESIGN}: frontmatter block "${name}:" not found.`);
  const block: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break;
    if (line.trim() && !line.trim().startsWith('#')) block.push(line);
  }
  return block;
}

function unquote(value: string): string {
  return value.trim().replace(/^'(.*)'$/, '$1');
}

/** `  key: value` lines of a flat block. */
function flatBlock(name: string): Record<string, string> {
  return Object.fromEntries(
    frontmatterBlock(name).map((line) => {
      const [, key, value] = line.match(/^\s+'?([\w-]+)'?:\s*(.+)$/) ?? [];
      return [key, unquote(value)];
    }),
  );
}

describe('tokens match DESIGN.md', () => {
  it('has exactly the colors of DESIGN.md', () => {
    expect(colorTokens).toEqual(flatBlock('colors'));
  });

  it('has the type scale of DESIGN.md', () => {
    const styles: Record<string, Record<string, string>> = {};
    let current = '';
    for (const line of frontmatterBlock('typography')) {
      const style = line.match(/^ {2}([\w-]+):$/);
      if (style) {
        current = style[1];
        styles[current] = {};
      } else {
        const [, key, value] = line.match(/^ {4}(\w+):\s*(.+)$/) ?? [];
        styles[current][key] = unquote(value);
      }
    }
    expect(Object.keys(typography).sort()).toEqual(Object.keys(styles).sort());
    for (const [name, style] of Object.entries(typography)) {
      const design = styles[name];
      expect([name, style.fontFamily]).toEqual([name, design.fontFamily]);
      expect([name, `${style.fontSize}px`]).toEqual([name, design.fontSize]);
      expect([name, style.fontWeight]).toEqual([name, design.fontWeight]);
      expect([name, style.lineHeight]).toEqual([name, Number(design.lineHeight)]);
      const letterSpacing = 'letterSpacing' in style ? `${style.letterSpacing}em` : undefined;
      expect([name, letterSpacing]).toEqual([name, design.letterSpacing]);
    }
  });

  it('has the radii and spacing of DESIGN.md', () => {
    const px = (record: Record<string, number>) =>
      Object.fromEntries(Object.entries(record).map(([key, value]) => [key, `${value}px`]));
    expect(px(rounded)).toEqual(flatBlock('rounded'));
    expect(px(spacing)).toEqual(flatBlock('spacing'));
  });
});

describe('light and dark modes', () => {
  const names = Object.keys(colorTokens) as ColorToken[];

  it('gives every color its -dark pair, except the single-mode shadows and glows', () => {
    const single: readonly string[] = [...LIGHT_ONLY_COLORS, ...DARK_ONLY_COLORS];
    const light = names.filter((name) => !name.endsWith('-dark') && !single.includes(name));
    expect([...light].sort()).toEqual([...PAIRED_COLORS].sort());
    for (const name of light) expect(names).toContain(`${name}-dark`);
    // Every -dark token is either a pair or a night-only shadow/glow.
    for (const name of names.filter((n) => n.endsWith('-dark'))) {
      const base = name.slice(0, -'-dark'.length);
      expect(light.includes(base as ColorToken) || single.includes(name)).toBe(true);
    }
  });

  it('builds both palettes with the same names', () => {
    expect(Object.keys(palette.dark)).toEqual(Object.keys(palette.light));
    expect(palette.light.inkSecondary).toBe('#5E5770');
    expect(palette.dark.inkSecondary).toBe('#ADA5C9');
    expect(palette.dark.background).toBe('#15112A');
  });
});

/** WCAG 2.x relative luminance of an opaque `#RRGGBB` color. */
function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT = 4.5;
const UI = 3;

/** Pairs declared in DESIGN.md § Colors (foreground, background, minimum), checked in both modes. */
const PAIRS: [keyof typeof palette.light, keyof typeof palette.light, number][] = [
  ['ink', 'background', TEXT],
  ['ink', 'surface', TEXT],
  ['ink', 'surfaceRaised', TEXT],
  ['ink', 'surfaceLifted', TEXT],
  ['inkSecondary', 'background', TEXT],
  ['inkSecondary', 'surface', TEXT],
  ['inkSecondary', 'surfaceRaised', TEXT],
  ['inkSecondary', 'surfaceLifted', TEXT],
  ['inkSecondary', 'tabBarBg', TEXT],
  ['onPrimary', 'primary', TEXT],
  ['accent', 'surface', TEXT],
  ['accent', 'surfaceRaised', TEXT],
  ['accent', 'accentTint', TEXT],
  ['accent', 'tabBarBg', TEXT],
  ['accent', 'background', TEXT],
  ['onSelectedFill', 'selectedFill', TEXT],
  ['selectedFill', 'tabBarBg', UI],
  ['onRacha', 'racha', TEXT],
  ['onWordmarkPill', 'wordmarkPill', TEXT],
  ['success', 'surface', TEXT],
  ['success', 'surfaceRaised', TEXT],
  ['success', 'surfaceLifted', TEXT],
  ['warning', 'surface', TEXT],
  ['warning', 'surfaceRaised', TEXT],
  ['warning', 'surfaceLifted', TEXT],
  ['error', 'surface', TEXT],
  ['error', 'surfaceRaised', TEXT],
  ['error', 'surfaceLifted', TEXT],
  ['error', 'background', TEXT],
  ['fieldBorder', 'surface', UI],
  ['fieldBorder', 'background', UI],
  ['fieldBorder', 'surfaceRaised', UI],
  ['fieldBorder', 'surfaceLifted', UI],
  ['focusRing', 'background', UI],
  ['focusRing', 'surface', UI],
  ['focusRing', 'surfaceLifted', UI],
  ['focusRingOnInverse', 'toastBg', UI],
  ['toastText', 'toastBg', TEXT],
  ['toastIcon', 'toastBg', UI],
  ['estadoQuiero', 'estadoQuieroBg', TEXT],
  ['estadoTengo', 'estadoTengoBg', TEXT],
  ['estadoLeyendo', 'estadoLeyendoBg', TEXT],
  ['estadoLeido', 'estadoLeidoBg', TEXT],
  ['estadoAbandonado', 'estadoAbandonadoBg', TEXT],
];

describe.each(['light', 'dark'] as const)('contrast in %s mode (WCAG AA)', (mode) => {
  it.each(PAIRS)('%s on %s ≥ %d:1', (foreground, background, minimum) => {
    const colors = palette[mode];
    expect(contrast(colors[foreground], colors[background])).toBeGreaterThanOrEqual(minimum);
  });
});

describe.each(['light', 'dark'] as const)('destructive Button in %s mode', (mode) => {
  it('has error text (≥ 4.5:1) and an error border (≥ 3:1) on the Hoja (surface-lifted)', () => {
    const colors = palette[mode];
    expect(contrast(colors.error, colors.surfaceLifted)).toBeGreaterThanOrEqual(TEXT);
    expect(contrast(colors.error, colors.surfaceLifted)).toBeGreaterThanOrEqual(UI);
  });
});
