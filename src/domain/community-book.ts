import { normalizeIsbn } from './isbn';

/**
 * A Libro created by hand (Historia 2.9): what the Reader writes in «Crear Libro», as text. Título
 * and Autor are required; Editorial, ISBN and Páginas optional. The limits are the ones
 * `book-submit` and the `books` checks apply (title 1–1000, author 1–500, publisher ≤ 500, pages
 * 1–100000, a valid ISBN-10/13), so the server never refuses what the form let through.
 */
export interface CommunityBookDraft {
  title: string;
  author: string;
  publisher: string;
  isbn: string;
  pages: string;
}

export type DraftField = keyof CommunityBookDraft;

/** Why a field is not valid (the UI translates each one). */
export type DraftError = 'required' | 'too_long' | 'too_many' | 'invalid_isbn' | 'invalid_pages';

/** The Libro ready to save: trimmed, with its ISBN-13 normalized and its pages as a number. */
export interface CommunityBookInput {
  title: string;
  /** One to 20, in order. */
  authors: string[];
  publisher: string | null;
  isbn13: string | null;
  pageCount: number | null;
  /**
   * The id to use when it has no ISBN (a UUID v7 chosen once per form, so trying again never
   * creates a second Libro). Without it a new one is made.
   */
  id?: string;
}

export const TITLE_MAX = 1000;
export const AUTHOR_MAX = 500;
export const PUBLISHER_MAX = 500;
export const PAGES_MAX = 100000;
export const AUTHORS_MAX = 20;

/**
 * The authors written in one field: separated by commas, semicolons, «y» or «&» («Ana Pérez y Luis
 * Gómez»), trimmed, empty ones dropped, in order.
 */
export function parseAuthors(value: string): string[] {
  return value
    .split(/\s*(?:[,;]|\s+(?:y|&)\s+)\s*/i)
    .map(clean)
    .filter((name) => name && !/^(?:y|&)$/i.test(name));
}

/** Spaces collapsed and trimmed (as book-submit stores it). */
function clean(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/** Length in code points (an emoji counts once), as Postgres `char_length`. */
function length(value: string): number {
  return [...value].length;
}

export const EMPTY_DRAFT: CommunityBookDraft = { title: '', author: '', publisher: '', isbn: '', pages: '' };

/** The error of one field of the draft, or null when it is valid. */
export function validateDraftField(field: DraftField, draft: CommunityBookDraft): DraftError | null {
  const value = clean(draft[field]);
  switch (field) {
    case 'title':
      if (!value) return 'required';
      return length(value) > TITLE_MAX ? 'too_long' : null;
    case 'author': {
      const authors = parseAuthors(value);
      if (authors.length === 0) return 'required';
      if (authors.length > AUTHORS_MAX) return 'too_many';
      return authors.some((name) => length(name) > AUTHOR_MAX) ? 'too_long' : null;
    }
    case 'publisher':
      return length(value) > PUBLISHER_MAX ? 'too_long' : null;
    case 'isbn':
      return !value || normalizeIsbn(value) ? null : 'invalid_isbn';
    case 'pages': {
      if (!value) return null;
      if (!/^\d+$/.test(value)) return 'invalid_pages';
      const pages = Number(value);
      return pages >= 1 && pages <= PAGES_MAX ? null : 'invalid_pages';
    }
  }
}

const FIELDS: readonly DraftField[] = ['title', 'author', 'publisher', 'isbn', 'pages'];

/** Every field checked: the Libro to save, or the error of each invalid field. */
export function validateDraft(
  draft: CommunityBookDraft,
): { ok: true; value: CommunityBookInput } | { ok: false; errors: Partial<Record<DraftField, DraftError>> } {
  const errors: Partial<Record<DraftField, DraftError>> = {};
  for (const field of FIELDS) {
    const error = validateDraftField(field, draft);
    if (error) errors[field] = error;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const publisher = clean(draft.publisher);
  const pages = clean(draft.pages);
  return {
    ok: true,
    value: {
      title: clean(draft.title),
      authors: parseAuthors(draft.author),
      publisher: publisher || null,
      isbn13: clean(draft.isbn) ? normalizeIsbn(clean(draft.isbn)) : null,
      pageCount: pages ? Number(pages) : null,
    },
  };
}
