// fontStyle (real file per weight, «Bold Text», system font fallback) and useAppFonts.
import { act } from 'react';
import { create } from 'react-test-renderer';

import { FONT_TIMEOUT_MS, useAppFonts } from '../fonts';
import { fontFile, fontStyle, type FontStatus } from '../typography';

const mockUseFonts = jest.fn<[boolean, Error | null], []>(() => [false, null]);
jest.mock('expo-font', () => ({ useFonts: () => mockUseFonts() }));

const READY = { fontsReady: true, boldText: false };

describe('fontStyle', () => {
  it('uses the loaded file of the variant weight when the fonts are ready', () => {
    expect(fontStyle('body', READY)).toEqual({
      fontSize: 17,
      lineHeight: 25,
      letterSpacing: undefined,
      fontFamily: 'Nunito_400Regular',
    });
    expect(fontStyle('headline', READY).fontFamily).toBe('Literata_600SemiBold');
    expect(fontStyle('wordmark', READY).fontFamily).toBe('Literata_700Bold');
    expect(fontStyle('label', READY, '700').fontFamily).toBe('Nunito_700Bold');
    // No synthesized weight on top of the file.
    expect(fontStyle('button', READY)).not.toHaveProperty('fontWeight');
  });

  it('uses the system font with the weight when the fonts are not ready', () => {
    const style = fontStyle('title', { fontsReady: false, boldText: false });
    expect(style).not.toHaveProperty('fontFamily');
    expect(style.fontWeight).toBe('700');
  });

  it.each([
    ['body', 'Nunito_700Bold', '700'],
    ['chip', 'Nunito_800ExtraBold', '800'],
    ['title', 'Nunito_900Black', '900'],
    ['headline', 'Literata_700Bold', '700'],
    ['wordmark', 'Literata_700Bold', '700'],
  ] as const)('raises %s one step with Bold Text', (variant, file, weight) => {
    expect(fontStyle(variant, { fontsReady: true, boldText: true }).fontFamily).toBe(file);
    expect(fontStyle(variant, { fontsReady: false, boldText: true }).fontWeight).toBe(weight);
  });

  it('falls back to the nearest loaded weight of the same family', () => {
    expect(fontFile('Literata', '400')).toBe('Literata_600SemiBold');
    expect(fontFile('Literata', '800')).toBe('Literata_700Bold');
    expect(fontFile('Literata', '900')).toBe('Literata_700Bold');
    expect(fontStyle('headline', READY, '400').fontFamily).toBe('Literata_600SemiBold');
    expect(fontFile('Nunito', '600')).toBe('Nunito_600SemiBold');
  });
});

describe('useAppFonts', () => {
  let status: FontStatus | null = null;
  function Probe() {
    status = useAppFonts();
    return null;
  }

  beforeEach(() => {
    jest.useFakeTimers();
    status = null;
  });
  afterEach(() => jest.useRealTimers());

  it('is ready once the fonts load', async () => {
    mockUseFonts.mockReturnValue([true, null]);
    await act(async () => create(<Probe />));
    expect(status).toBe('ready');
  });

  it('fails on a load error', async () => {
    mockUseFonts.mockReturnValue([false, new Error('font')]);
    await act(async () => create(<Probe />));
    expect(status).toBe('failed');
  });

  it('fails when the load stalls past the timeout', async () => {
    mockUseFonts.mockReturnValue([false, null]);
    await act(async () => create(<Probe />));
    expect(status).toBe('loading');
    await act(async () => jest.advanceTimersByTime(FONT_TIMEOUT_MS));
    expect(status).toBe('failed');
  });
});
