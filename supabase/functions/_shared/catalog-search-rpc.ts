/**
 * Name, arguments and rows of the SQL function `catalog_search_books`
 * (supabase/migrations/20270102000000_catalog_search.sql, Historia 2.11). catalog-lookup builds its
 * RPC call from here, and tests/sql/catalog-search.test.ts calls the real SQL function with the
 * same helpers, so renaming one side alone fails the tests.
 */
export const CATALOG_SEARCH_RPC = 'catalog_search_books';

/** At most this many Libros of the Catálogo per search (the whole answer is capped at 20 too). */
export const CATALOG_SEARCH_LIMIT = 20;

export interface CatalogSearchArgs {
  p_user_id: string;
  p_query: string;
  p_limit: number;
}

export function catalogSearchArgs(userId: string, query: string, limit = CATALOG_SEARCH_LIMIT): CatalogSearchArgs {
  return { p_user_id: userId, p_query: query, p_limit: limit };
}

/** A row of `catalog_search_books` as PostgREST (or Postgres) returns it. */
export interface CatalogSearchRow {
  id: string;
  isbn13: string | null;
  title: string;
  subtitle: string | null;
  publisher: string | null;
  published_year: number | null;
  page_count: number | null;
  cover_url: string | null;
  language: string | null;
  authors: string[] | null;
}

/** A Libro of the Catálogo that matched a search (camelCase, with its id). */
export interface CatalogSearchBook {
  bookId: string;
  isbn13: string | null;
  title: string;
  subtitle: string | null;
  authors: string[];
  publisher: string | null;
  publishedYear: number | null;
  pageCount: number | null;
  coverUrl: string | null;
  language: string | null;
}

export function catalogSearchBook(row: CatalogSearchRow): CatalogSearchBook {
  return {
    bookId: row.id,
    isbn13: row.isbn13,
    title: row.title,
    subtitle: row.subtitle,
    authors: (row.authors ?? []).filter((name) => typeof name === 'string' && name.trim() !== ''),
    publisher: row.publisher,
    publishedYear: row.published_year,
    pageCount: row.page_count,
    coverUrl: row.cover_url,
    language: row.language,
  };
}
