/**
 * Listas (FR-11, Historia 3.2): groups of Libros the Reader names («Para regalar», «Club de
 * lectura»). Private: only their owner sees them. A Lista's id is a UUID v7 chosen once by the phone
 * that creates it (src/domain/ids.ts `newListId`). Belonging to a Lista (`list_books`, Historia 3.3)
 * never changes a Libro's Estado, and deleting a Lista never touches its Libros.
 *
 * The name is the Reader's words: it never goes to analytics nor error reports (only ids and codes).
 */
export interface ReadingList {
  id: string;
  userId: string;
  /** Cleaned (see cleanListName): 1 to LIST_NAME_MAX characters. */
  name: string;
  createdAt: string;
  clientUpdatedAt: string;
  fieldClock: Record<string, string>;
  serverSeq: number;
  deletedAt: string | null;
}

/** The longest Lista name, in characters (code points) after cleaning. */
export const LIST_NAME_MAX = 60;

/**
 * The characters a name treats as spaces: the space, tab, line breaks (\n, \v, \f, \r, U+0085,
 * U+2028, U+2029). An explicit set, the same as the server's `list_name_is_clean` (not `\s`, which
 * differs between JavaScript and Postgres): the no-break space (U+00A0) is kept as written.
 */
const LIST_WHITESPACE = /[ \t\n\v\f\r\u0085\u2028\u2029]+/g;

/** A name as it is kept: Unicode NFC, runs of LIST_WHITESPACE as one space, none at the ends. */
export function cleanListName(raw: string): string {
  return raw.normalize('NFC').replace(LIST_WHITESPACE, ' ').replace(/^ | $/g, '');
}

/**
 * The form of a name used to compare it with the Reader's other Listas: without accents, in
 * lowercase, with spaces collapsed («Para Regalar» = «para  regalar» = «Pará regalar»). The same
 * steps as `list_name_fold` in the server (supabase/migrations/*_lists.sql): NFD, the combining
 * marks U+0300–U+036F removed, then lowercase.
 */
export function foldListName(name: string): string {
  return cleanListName(name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Why a Lista name cannot be saved (said under the field). */
export type ListNameProblem = 'name_required' | 'name_too_long' | 'name_duplicate';

/**
 * Checks a name the Reader wrote against their live Listas (`others`: id and name), leaving out
 * the Lista being renamed (`selfId`). Returns the cleaned name, or its problem.
 */
export function validateListName(
  raw: string,
  others: readonly { id: string; name: string }[],
  selfId: string | null = null,
): { ok: true; name: string } | { ok: false; problem: ListNameProblem } {
  const name = cleanListName(raw);
  if (name === '') return { ok: false, problem: 'name_required' };
  if ([...name].length > LIST_NAME_MAX) return { ok: false, problem: 'name_too_long' };
  const folded = foldListName(name);
  if (others.some((list) => list.id !== selfId && foldListName(list.name) === folded)) {
    return { ok: false, problem: 'name_duplicate' };
  }
  return { ok: true, name };
}

/** Listas in the order they are shown: by name, without regard to case or accents (es). */
export function sortLists<T extends { name: string; id: string }>(lists: readonly T[]): T[] {
  return [...lists].sort(
    (a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }) || a.id.localeCompare(b.id),
  );
}

/**
 * A Lista as Mis Listas shows it. `nameConflict`: another phone of the Reader created a Lista with
 * the same name before this one reached the server, which refused it (`duplicate_name`) or will;
 * renaming it sends it again. `refused`: any other refusal of the server.
 */
export interface ListItem {
  list: ReadingList;
  nameConflict: boolean;
  /** The code with which the server refused another write of this Lista for good, or null. */
  refused: string | null;
}
