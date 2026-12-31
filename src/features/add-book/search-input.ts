import { cleanSearchQuery, SEARCH_QUERY_MAX_LENGTH, SEARCH_QUERY_MIN_LENGTH } from '@/data/catalog/catalog';
import { normalizeIsbn } from '@/domain/isbn';

/**
 * What the Buscador of Agregar holds (Historia 2.11):
 * - `empty`: nothing written;
 * - `isbn`: a valid ISBN (10 or 13, with or without hyphens): the ISBN lookup of Historia 2.2;
 * - `invalid_isbn`: an ISBN mistyped or being written: 10 or 13 digits, or digits written the way an
 *   ISBN is (an «ISBN» label, or digit groups joined by hyphens). Never searched as text;
 *   `complete` when it has the 10 or 13 digits of an ISBN (then it is said to be invalid). Any other
 *   number («1984», «2666», «100») is a title: searched as text;
 * - `short`: less than 2 characters;
 * - `text`: a search by title or author (cleaned, at most 200 characters).
 */
export type SearchInput =
  | { kind: 'empty' }
  | { kind: 'isbn'; isbn13: string }
  | { kind: 'invalid_isbn'; complete: boolean }
  | { kind: 'short' }
  | { kind: 'text'; query: string };

const ISBN_LABEL = /^isbn(?:-?1[03])?:?\s*/i;
/** Only digits (and a final X), spaces and hyphens. */
const DIGITS_ONLY = /^[0-9][0-9\s-]*[0-9xX]?$/;
/** Digit groups joined by hyphens, as ISBNs are printed («978-958-42…»). */
const HYPHENATED = /^[0-9]+(?:-[0-9]+)+-?[0-9xX]?$/;

export function classifySearch(raw: string): SearchInput {
  const cleaned = cleanSearchQuery(raw);
  if (!cleaned) return { kind: 'empty' };
  const isbn13 = normalizeIsbn(cleaned);
  if (isbn13) return { kind: 'isbn', isbn13 };
  const labelled = ISBN_LABEL.test(cleaned);
  const number = cleaned.replace(ISBN_LABEL, '');
  if (DIGITS_ONLY.test(number)) {
    const digits = number.replace(/[^0-9xX]/g, '').length;
    const complete = digits === 10 || digits === 13;
    if (complete || labelled || HYPHENATED.test(number.replace(/\s+/g, ''))) {
      return { kind: 'invalid_isbn', complete };
    }
  } else if (labelled && !number) {
    return { kind: 'invalid_isbn', complete: false };
  }
  const points = Array.from(cleaned);
  if (points.length < SEARCH_QUERY_MIN_LENGTH) return { kind: 'short' };
  const query =
    points.length > SEARCH_QUERY_MAX_LENGTH ? points.slice(0, SEARCH_QUERY_MAX_LENGTH).join('').trim() : cleaned;
  return { kind: 'text', query };
}
