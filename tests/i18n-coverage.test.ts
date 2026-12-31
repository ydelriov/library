// Every stable code shown to the Reader has its Spanish text (no untranslated keys on screen).
import { COUNTRY_CODES } from '../src/domain/countries';
import { READING_STATUSES } from '../src/domain/reading-status';
import { APP_ERROR_CODES } from '../src/domain/result';
import esCO from '../src/i18n/locales/es-CO.json';

describe('es-CO', () => {
  it.each(APP_ERROR_CODES)('translates the error code %s', (code) => {
    expect(typeof (esCO.errors as Record<string, unknown>)[code]).toBe('string');
  });

  it.each(COUNTRY_CODES)('names the country %s', (code) => {
    expect(typeof (esCO.countries as Record<string, unknown>)[code]).toBe('string');
  });

  it.each(READING_STATUSES)('names the Estado %s', (code) => {
    expect(typeof (esCO.status as Record<string, unknown>)[code]).toBe('string');
  });
});
