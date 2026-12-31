/**
 * Name, arguments and answer of the SQL function `catalog_submit_community_book`
 * (supabase/migrations/20270101000000_community_books.sql). book-submit builds its RPC call from
 * here, and tests/sql/community-books.test.ts calls the real SQL function with the same helpers, so
 * renaming one side alone fails the tests.
 */
export const COMMUNITY_SUBMIT_RPC = 'catalog_submit_community_book';

/** A Libro created by hand, validated and with its ids computed (_shared/ids.ts). */
export interface CommunityBookRow {
  /** UUID v5 of the ISBN-13 when there is one; otherwise the phone's UUID v7. */
  id: string;
  isbn13: string | null;
  title: string;
  publisher: string | null;
  publishedYear: number | null;
  pageCount: number | null;
  /**
   * The URL of its cover in the `covers` bucket once the photo is uploaded (the Reader's own pending
   * Libro takes it then), or null.
   */
  coverUrl: string | null;
  /** In order, 1 to 20; ids are UUID v5 of the normalized name. */
  authors: { id: string; name: string }[];
}

export interface CommunitySubmitArgs {
  p_user_id: string;
  p_book: {
    id: string;
    isbn13: string | null;
    title: string;
    publisher: string | null;
    published_year: number | null;
    page_count: number | null;
    cover_url: string | null;
  };
  p_authors: { id: string; name: string }[];
}

export function communitySubmitArgs(userId: string, book: CommunityBookRow): CommunitySubmitArgs {
  return {
    p_user_id: userId,
    p_book: {
      id: book.id,
      isbn13: book.isbn13,
      title: book.title,
      publisher: book.publisher,
      published_year: book.publishedYear,
      page_count: book.pageCount,
      cover_url: book.coverUrl,
    },
    p_authors: book.authors.map(({ id, name }) => ({ id, name })),
  };
}

/** The row of `books` the SQL function returns, with its author names in order. */
export interface SubmittedBookRow {
  id: string;
  isbn13: string | null;
  title: string;
  subtitle: string | null;
  publisher: string | null;
  published_year: number | null;
  page_count: number | null;
  cover_url: string | null;
  language: string | null;
  moderation_status: string;
  created_by: string | null;
  authors: string[];
}

/**
 * What the SQL function answered: `stored` (created now, or the existing Libro the Reader may
 * read, untouched), `in_review` (another Reader's pending Libro has that ISBN: wait for its review),
 * `hidden` (a Libro with that ISBN the Reader may not read: rejected, removed or another id),
 * `id_taken` (without ISBN, the id is someone else's) or `rate_limited` (30 new pending Libros in 24
 * hours: try again later).
 */
export type CommunitySubmitAnswer =
  | { status: 'stored'; book: SubmittedBookRow }
  | { status: 'in_review' }
  | { status: 'hidden' }
  | { status: 'id_taken' }
  | { status: 'rate_limited' };

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;
const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const integerOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) ? value : null;

/** The SQL function's answer, checked. Null when it is not one of its answers. */
export function parseCommunitySubmitAnswer(data: unknown): CommunitySubmitAnswer | null {
  if (!isObject(data)) return null;
  if (
    data.status === 'hidden' ||
    data.status === 'id_taken' ||
    data.status === 'in_review' ||
    data.status === 'rate_limited'
  ) {
    return { status: data.status };
  }
  if (data.status !== 'stored' || !isObject(data.book)) return null;
  const row = data.book;
  if (typeof row.id !== 'string' || typeof row.title !== 'string' || typeof row.moderation_status !== 'string') {
    return null;
  }
  return {
    status: 'stored',
    book: {
      id: row.id,
      isbn13: textOrNull(row.isbn13),
      title: row.title,
      subtitle: textOrNull(row.subtitle),
      publisher: textOrNull(row.publisher),
      published_year: integerOrNull(row.published_year),
      page_count: integerOrNull(row.page_count),
      cover_url: textOrNull(row.cover_url),
      language: textOrNull(row.language),
      moderation_status: row.moderation_status,
      created_by: textOrNull(row.created_by),
      authors: Array.isArray(row.authors)
        ? row.authors.filter((name): name is string => typeof name === 'string')
        : [],
    },
  };
}
