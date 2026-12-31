/**
 * ISBN normalization (AD-6): every ISBN the app or the Catálogo handles is an ISBN-13 without
 * hyphens or spaces, with a valid check digit. An ISBN-10 is converted to its ISBN-13 (prefix 978).
 *
 * Twin of supabase/functions/_shared/isbn.ts (catalog-lookup normalizes the same way). Both run
 * the cases of tests/fixtures/isbn-cases.json: Jest (src/domain/__tests__/isbn.test.ts) and Deno
 * (supabase/functions/_shared/isbn.test.ts); tests/shared-twins.test.ts checks the files match.
 */

// Hyphen, non-breaking hyphen, figure dash, en dash, em dash, horizontal bar and minus sign.
const SEPARATORS = /[\s\-\u2010-\u2015\u2212]/g;
// «ISBN», «ISBN-10:», «ISBN 13» as written on a back cover. Stripped before the separators, and
// «10»/«13» only count as part of the label when a separator or colon follows them, so the leading
// digits of «ISBN 1302345672» stay in the number.
const LABEL = /^\s*ISBN(?:[\s\-\u2010-\u2015\u2212]?1[03](?=[\s:\-\u2010-\u2015\u2212]))?[\s:]*/;

function isbn13CheckDigit(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}

function isValidIsbn10(isbn: string): boolean {
  if (!/^\d{9}[\dX]$/.test(isbn)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const digit = isbn[i] === 'X' ? 10 : Number(isbn[i]);
    sum += digit * (10 - i);
  }
  return sum % 11 === 0;
}

/** Whether `value` is already a normalized ISBN-13: 13 digits, 978/979 prefix, valid check digit. */
export function isIsbn13(value: unknown): value is string {
  if (typeof value !== 'string' || !/^97[89]\d{10}$/.test(value)) return false;
  return isbn13CheckDigit(value.slice(0, 12)) === Number(value[12]);
}

/**
 * The ISBN-13 of what the Reader wrote or the scanner read (ISBN-10 or ISBN-13, with or without
 * hyphens, spaces or the «ISBN» label), or null when it is not a valid ISBN.
 */
export function normalizeIsbn(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.toUpperCase().replace(LABEL, '').replace(SEPARATORS, '');
  if (cleaned.length === 13) return isIsbn13(cleaned) ? cleaned : null;
  if (cleaned.length === 10 && isValidIsbn10(cleaned)) {
    const first12 = `978${cleaned.slice(0, 9)}`;
    return `${first12}${isbn13CheckDigit(first12)}`;
  }
  return null;
}

/**
 * An ISBN-13 as people read it (the Ficha del libro): the prefix and the rest, `978-9584271136`.
 * Without the ranges table of the International ISBN Agency the group and publisher cannot be told
 * apart, so only the 978/979 prefix is set off. Anything that is not a normalized ISBN-13 comes
 * back as it is.
 */
export function formatIsbn13(isbn13: string): string {
  if (!isIsbn13(isbn13)) return isbn13;
  return `${isbn13.slice(0, 3)}-${isbn13.slice(3)}`;
}
