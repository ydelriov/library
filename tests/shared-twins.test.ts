// The app (src/domain) and the Edge Functions (supabase/functions/_shared, Deno) each keep a copy
// of the values both sides validate. These checks fail as soon as one copy changes alone.
import fs from 'node:fs';
import path from 'node:path';

import * as appCountries from '../src/domain/countries';
import * as appIds from '../src/domain/ids';
import * as appIsbn from '../src/domain/isbn';
import * as appPolicy from '../src/domain/policy';
import * as fnCountries from '../supabase/functions/_shared/countries';
import * as fnIds from '../supabase/functions/_shared/ids';
import * as fnIsbn from '../supabase/functions/_shared/isbn';
import * as fnPolicy from '../supabase/functions/_shared/policy';
import idsCases from './fixtures/ids-cases.json';
import isbnCases from './fixtures/isbn-cases.json';

/** A twin's source without comments and with its import specifiers unified (`uuid` / `npm:uuid@…`). */
function code(relative: string): string {
  return fs
    .readFileSync(path.join(__dirname, '..', relative), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/'npm:([^@']+)@[^']+'/g, "'$1'")
    .trim();
}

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

  it('normalize ISBN with the same code and the same answers', () => {
    expect(code('supabase/functions/_shared/isbn.ts')).toBe(code('src/domain/isbn.ts'));
    for (const { input, expected } of isbnCases.cases) {
      expect(fnIsbn.normalizeIsbn(input)).toBe(expected);
      expect(appIsbn.normalizeIsbn(input)).toBe(expected);
    }
    for (const { input, expected } of isbnCases.format) {
      expect(fnIsbn.formatIsbn13(input)).toBe(expected);
      expect(appIsbn.formatIsbn13(input)).toBe(expected);
    }
  });

  it('derive the same ids from the same namespaces (AD-4)', () => {
    expect(code('supabase/functions/_shared/ids.ts')).toBe(code('src/domain/ids.ts'));
    expect(fnIds.BOOK_NAMESPACE).toBe(appIds.BOOK_NAMESPACE);
    expect(fnIds.AUTHOR_NAMESPACE).toBe(appIds.AUTHOR_NAMESPACE);
    expect(fnIds.USER_BOOK_NAMESPACE).toBe(appIds.USER_BOOK_NAMESPACE);
    for (const { isbn13, id } of idsCases.books) {
      expect(fnIds.bookIdFromIsbn13(isbn13)).toBe(id);
      expect(appIds.bookIdFromIsbn13(isbn13)).toBe(id);
    }
    for (const { name, id } of idsCases.authors) {
      expect(fnIds.authorIdFromName(name)).toBe(id);
      expect(appIds.authorIdFromName(name)).toBe(id);
    }
    for (const { userId, bookId, id } of idsCases.userBooks) {
      expect(fnIds.userBookId(userId, bookId)).toBe(id);
      expect(appIds.userBookId(userId, bookId)).toBe(id);
    }
    // A Libro without ISBN: the phone's UUID v7 is one the function accepts, and the other way round.
    expect(fnIds.isUuidV7(appIds.newBookId())).toBe(true);
    expect(appIds.isUuidV7(fnIds.newBookId())).toBe(true);
    // A Lista (Historia 3.2): a UUID v7 too.
    expect(fnIds.isUuidV7(appIds.newListId())).toBe(true);
    expect(appIds.isUuidV7(fnIds.newListId())).toBe(true);
  });

  it('pin the same uuid version in the function as in package.json', () => {
    const pinned = /'npm:uuid@([^']+)'/.exec(
      fs.readFileSync(path.join(__dirname, '../supabase/functions/_shared/ids.ts'), 'utf8'),
    )?.[1];
    const installed = JSON.parse(
      fs.readFileSync(path.join(__dirname, '../node_modules/uuid/package.json'), 'utf8'),
    ).version;
    expect(pinned).toBe(installed);
  });
});
