import { COUNTRY_CODES, DEFAULT_COUNTRY, isCountryCode } from '../countries';
import { CURRENT_POLICY_VERSION } from '../policy';

describe('countries', () => {
  it('offers Colombia first and preselects it', () => {
    expect(COUNTRY_CODES[0]).toBe('CO');
    expect(DEFAULT_COUNTRY).toBe('CO');
  });

  it('accepts only the listed codes', () => {
    expect(isCountryCode('CO')).toBe(true);
    expect(isCountryCode('MX')).toBe(true);
    for (const value of ['co', 'XX', '', 'COL', null, undefined, 57, '__proto__']) {
      expect(isCountryCode(value)).toBe(false);
    }
  });
});

describe('policy', () => {
  it('is the in-app draft', () => {
    expect(CURRENT_POLICY_VERSION).toBe('2026-12-borrador');
  });
});
