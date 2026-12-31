/**
 * A row of `books` as PostgREST returns it (snake_case, with its embedded `book_authors` and their
 * `authors`) → StoredBook. PostgREST may embed a to-one relation as an object or, depending on how
 * it reads the foreign keys, as an array; both are accepted. Authors are ordered by `position`.
 */
import type { StoredBook } from './handler.ts';

export const BOOK_COLUMNS =
  'id, isbn13, title, subtitle, publisher, published_year, page_count, cover_url, language, ' +
  'moderation_status, created_by, deleted_at, book_authors(position, authors(name))';

export interface BookRow {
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
  deleted_at: string | null;
  book_authors?: { position: number; authors: { name: string } | { name: string }[] | null }[];
}

export function storedBook(row: BookRow): StoredBook {
  const authors = [...(row.book_authors ?? [])]
    .sort((a, b) => a.position - b.position)
    .flatMap(({ authors }) => (Array.isArray(authors) ? authors : authors ? [authors] : []))
    .map(({ name }) => name);
  return {
    book: {
      id: row.id,
      isbn13: row.isbn13,
      title: row.title,
      subtitle: row.subtitle,
      authors,
      publisher: row.publisher,
      publishedYear: row.published_year,
      pageCount: row.page_count,
      coverUrl: row.cover_url,
      language: row.language,
    },
    moderationStatus: row.moderation_status,
    createdBy: row.created_by,
    deletedAt: row.deleted_at,
  };
}
