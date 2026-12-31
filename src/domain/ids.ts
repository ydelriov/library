/**
 * Deterministic ids (AD-4): two phones that look up the same ISBN, or meet the same author, arrive
 * at the same id without talking to each other.
 *
 * - A Libro with ISBN: UUID v5 of its normalized ISBN-13 (src/domain/isbn.ts) in BOOK_NAMESPACE.
 * - An author: UUID v5 of the normalized name (normalizeAuthorName) in AUTHOR_NAMESPACE.
 * - A Libro in a Reader's Biblioteca (`user_books`): UUID v5 of `<user_id>:<book_id>` (both
 *   lowercase) in USER_BOOK_NAMESPACE, so saving the same Libro again (on any phone) finds the
 *   same row, and a removed one comes back with a `restore`.
 *
 * The namespaces are fixed for the life of the project: changing one changes every id already
 * stored. Twin of supabase/functions/_shared/ids.ts (catalog-lookup computes the ids it stores);
 * both run tests/fixtures/ids-cases.json and tests/shared-twins.test.ts compares them.
 */
import { v5 as uuidv5 } from 'uuid';

/** Namespace of Libro ids derived from an ISBN-13. Never change it. */
export const BOOK_NAMESPACE = '357b2334-a904-4d04-bd3e-5ed82ba0aa83';

/** Namespace of author ids derived from the normalized name. Never change it. */
export const AUTHOR_NAMESPACE = 'a6b5183c-d32d-46cc-8f4b-e158e12b7311';

/** Namespace of `user_books` ids derived from the Reader and the Libro. Never change it. */
export const USER_BOOK_NAMESPACE = '5951e64e-367e-40eb-ac52-dedc480f62be';

const ISBN13 = /^97[89]\d{10}$/;

/** The id of the Libro with this normalized ISBN-13. Throws if it is not normalized. */
export function bookIdFromIsbn13(isbn13: string): string {
  if (!ISBN13.test(isbn13)) throw new Error('bookIdFromIsbn13 expects a normalized ISBN-13');
  return uuidv5(isbn13, BOOK_NAMESPACE);
}

/**
 * The form of an author's name used for their id: Unicode NFC, spaces collapsed and trimmed,
 * lowercase. Accents are kept («García» and «Garcia» are different names).
 */
export function normalizeAuthorName(name: string): string {
  return name.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** The id of the author with this name. Throws on an empty name. */
export function authorIdFromName(name: string): string {
  const normalized = normalizeAuthorName(name);
  if (!normalized) throw new Error('authorIdFromName expects a non-empty name');
  return uuidv5(normalized, AUTHOR_NAMESPACE);
}

/**
 * The id of a Reader's row for a Libro (`user_books`). Ids are compared in lowercase, so the same
 * UUID written in another case gives the same id. Throws when either id is empty or has a `:`.
 */
export function userBookId(userId: string, bookId: string): string {
  const user = userId.trim().toLowerCase();
  const book = bookId.trim().toLowerCase();
  if (!user || !book || user.includes(':') || book.includes(':')) {
    throw new Error('userBookId expects a user id and a book id');
  }
  return uuidv5(`${user}:${book}`, USER_BOOK_NAMESPACE);
}
