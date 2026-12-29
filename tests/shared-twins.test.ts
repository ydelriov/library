// The app (src/domain) and the Edge Functions (supabase/functions/_shared, Deno) each keep a copy
// of the values both sides validate. These checks fail as soon as one copy changes alone.
import * as appCountries from '../src/domain/countries';
import * as appPolicy from '../src/domain/policy';
import * as fnCountries from '../supabase/functions/_shared/countries';
import * as fnPolicy from '../supabase/functions/_shared/policy';

describe('twins in src/domain and supabase/functions/_shared', () => {
  it('offer the same countries, in the same order, with the same default', () => {
    expect(fnCountries.COUNTRY_CODES).toEqual(appCountries.COUNTRY_CODES);
    expect(fnCountries.DEFAULT_COUNTRY).toBe(appCountries.DEFAULT_COUNTRY);
    expect(appCountries.COUNTRY_CODES[0]).toBe('CO');
    expect(appCountries.DEFAULT_COUNTRY).toBe('CO');
  });

  it('validate countries the same way', () => {
    for (const value of [...appCountries.COUNTRY_CODES, 'co', 'XX', '', 'COL', null, 42, '__proto__']) {
      expect(fnCountries.isCountryCode(value)).toBe(appCountries.isCountryCode(value));
    }
  });

  it('use only two-letter uppercase codes, without duplicates (the database check)', () => {
    for (const code of appCountries.COUNTRY_CODES) expect(code).toMatch(/^[A-Z]{2}$/);
    expect(new Set(appCountries.COUNTRY_CODES).size).toBe(appCountries.COUNTRY_CODES.length);
  });

  it('share the current policy version', () => {
    expect(fnPolicy.CURRENT_POLICY_VERSION).toBe(appPolicy.CURRENT_POLICY_VERSION);
    expect(appPolicy.CURRENT_POLICY_VERSION).toBe('2026-12-borrador');
  });
});
