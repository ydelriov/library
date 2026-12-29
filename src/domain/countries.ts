/**
 * Countries a Reader can choose in the onboarding (ISO 3166-1 alpha-2). The country decides which
 * bookstores (Librerías) are shown; Colombia is first and preselected. Names are translated with
 * `t('countries.<code>')`.
 *
 * Twin of supabase/functions/_shared/countries.ts (the Edge Function validates with the same
 * list); tests/shared-twins.test.ts checks that both stay equal.
 */
export const COUNTRY_CODES = [
  'CO',
  'AR',
  'BO',
  'CL',
  'CR',
  'CU',
  'EC',
  'SV',
  'ES',
  'US',
  'GT',
  'HN',
  'MX',
  'NI',
  'PA',
  'PY',
  'PE',
  'PR',
  'DO',
  'UY',
  'VE',
] as const;

export type CountryCode = (typeof COUNTRY_CODES)[number];

export const DEFAULT_COUNTRY: CountryCode = 'CO';

/** Whether an untrusted value is one of the offered country codes. */
export function isCountryCode(value: unknown): value is CountryCode {
  return (COUNTRY_CODES as readonly unknown[]).includes(value);
}
