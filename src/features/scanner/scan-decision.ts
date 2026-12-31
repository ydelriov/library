import type { CatalogLookup } from '@/data/catalog/catalog';
import { normalizeIsbn } from '@/domain/isbn';
import type { AppErrorCode, Result } from '@/domain/result';

/**
 * The Escáner's decisions (Historia 2.10), without React or the camera, so Jest proves them:
 * what a code read by the camera is, whether a read is taken or ignored, and what the Reader sees
 * after the Catálogo answers.
 */

/** What the camera read: an ISBN (normalized ISBN-13) or a code of something else. */
export type ScannedCode = { kind: 'isbn'; isbn13: string } | { kind: 'not_isbn' };

/**
 * The ISBN in a code the camera read. The camera only reports EAN-13, so a Libro's code is an
 * ISBN-13 (978/979 with its check digit); an ISBN-10 that arrives as text is converted the same way
 * the field of Agregar does (src/domain/isbn). Anything else (the EAN-13 of a product) is not one.
 */
export function readScannedCode(data: unknown): ScannedCode {
  const isbn13 = normalizeIsbn(data);
  return isbn13 ? { kind: 'isbn', isbn13 } : { kind: 'not_isbn' };
}

/**
 * The camera reports the same code many times per second. Once a code is handled, the same one is
 * ignored for this long after the last time it was seen (a Libro still in front of the camera when
 * its result closes does not open it again at once; a product code says «no es un ISBN» once).
 */
export const SAME_CODE_COOLDOWN_MS = 2500;

/** The last code handled and when it was last seen (ms). */
export interface LastScan {
  data: string;
  at: number;
}

/**
 * Whether a read is taken. Never while a result is open or being looked up (`busy`): one result at
 * a time. The same code as the last one is taken again only after SAME_CODE_COOLDOWN_MS without
 * seeing it.
 */
export function shouldHandleScan(data: string, now: number, last: LastScan | null, busy: boolean): boolean {
  if (busy || !data) return false;
  if (last && last.data === data && now - last.at < SAME_CODE_COOLDOWN_MS) return false;
  return true;
}

/** What the Escáner shows once the Catálogo answered for an ISBN it read. */
export type ScanOutcome =
  /** The Libro, with the Selector de Estado and «Guardar». */
  | { kind: 'show'; lookup: CatalogLookup }
  /** Already a live Libro of the Biblioteca: Toast «Ya está en tu Biblioteca» and its Ficha. */
  | { kind: 'in_library'; bookId: string }
  /** No source knows it: «No encontramos este ISBN» + «Crearlo a mano» (event `scan_unresolved`). */
  | { kind: 'not_found'; isbn13: string }
  /** No connection: notice + «Crearlo a mano» with the ISBN read. */
  | { kind: 'offline'; isbn13: string }
  /** The session expired: «Volver a entrar» (the ISBN read stays on screen). */
  | { kind: 'session'; isbn13: string }
  /** Anything else: the error and «Reintentar». */
  | { kind: 'error'; code: AppErrorCode; isbn13: string };

/**
 * What to show for the answer of `lookupIsbn` to `isbn13`. `library`: whether the Libro found is a
 * live Libro of the Reader's Biblioteca (checked by `book_id`, AD-6), or why that could not be read;
 * null when it was not asked. A Libro found whose place in the Biblioteca is unknown is an error,
 * never «Guardar» (it may be saved already).
 */
export function decideScanOutcome(
  isbn13: string,
  result: Result<CatalogLookup>,
  library: Result<boolean> | null,
): ScanOutcome {
  if (result.ok) {
    if (!library) return { kind: 'error', code: 'db_unavailable', isbn13 };
    if (!library.ok) return { kind: 'error', code: library.error.code, isbn13 };
    return library.value
      ? { kind: 'in_library', bookId: result.value.book.id }
      : { kind: 'show', lookup: result.value };
  }
  switch (result.error.code) {
    case 'catalog_not_found':
      return { kind: 'not_found', isbn13 };
    case 'catalog_network':
      return { kind: 'offline', isbn13 };
    case 'catalog_session':
      return { kind: 'session', isbn13 };
    default:
      return { kind: 'error', code: result.error.code, isbn13 };
  }
}

/**
 * Whether an outcome counts for the coverage of scanned Libros (`scan_completed`): found (in the
 * Biblioteca or not) is resolved, not found is not; no connection or an error says nothing about
 * the Catálogo (null).
 */
export function scanCompletion(outcome: ScanOutcome): { resolved: boolean } | null {
  switch (outcome.kind) {
    case 'show':
    case 'in_library':
      return { resolved: true };
    case 'not_found':
      return { resolved: false };
    default:
      return null;
  }
}
