import { cleanSearchQuery, SEARCH_QUERY_MAX_LENGTH, SEARCH_QUERY_MIN_LENGTH } from '@/data/catalog/catalog';
import { normalizeIsbn } from '@/domain/isbn';

/**
 * What the Buscador of Agregar holds (Historia 2.11):
 * - `empty`: nothing written;
 * - `isbn`: a valid ISBN (10 or 13, with or without hyphens): the ISBN lookup of Historia 2.2;
 * - `invalid_isbn`: only digits (5 or more, an ISBN being written or mistyped): never searched as
 *   text; `complete` when it has the length of an ISBN (then it is said to be invalid);
 * - `short`: less than 2 characters;
 * - `text`: a search by title or author (cleaned, at most 200 characters).
 */
export type SearchInput =
  | { kind: 'empty' }
  | { kind: 'isbn'; isbn13: string }
  | { kind: 'invalid_isbn'; complete: boolean }
  | { kind: 'short' }
  | { kind: 'text'; query: string };

/** An ISBN-shaped text: optional «ISBN» label, then digits (and a final X) with spaces or hyphens. */
const ISBN_SHAPED = /^(?:isbn(?:-1[03])?:?\s*)?[0-9][0-9\s-]*[0-9xX]?$/i;

/** Fewer digits than this is a number in a title («1984», «2666»), searched as text. */
const ISBN_MIN_DIGITS = 5;

export function classifySearch(raw: string): SearchInput {
  const cleaned = cleanSearchQuery(raw);
  if (!cleaned) return { kind: 'empty' };
  const isbn13 = normalizeIsbn(cleaned);
  if (isbn13) return { kind: 'isbn', isbn13 };
  if (ISBN_SHAPED.test(cleaned)) {
    const digits = cleaned.replace(/^isbn(?:-1[03])?:?/i, '').replace(/[^0-9xX]/g, '');
    if (digits.length >= ISBN_MIN_DIGITS) {
      return { kind: 'invalid_isbn', complete: digits.length === 10 || digits.length === 13 };
    }
  }
  const points = Array.from(cleaned);
  if (points.length < SEARCH_QUERY_MIN_LENGTH) return { kind: 'short' };
  const query = points.length > SEARCH_QUERY_MAX_LENGTH ? points.slice(0, SEARCH_QUERY_MAX_LENGTH).join('').trim() : cleaned;
  return { kind: 'text', query };
}
