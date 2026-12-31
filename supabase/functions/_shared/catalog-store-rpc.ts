/**
 * Name and arguments of the SQL function `catalog_store_external_book`
 * (supabase/migrations/20261231000000_catalog.sql). catalog-lookup builds its RPC call from here,
 * and tests/sql/catalog.test.ts calls the real SQL function with the same helper, so renaming one
 * side alone fails the tests.
 */
export const CATALOG_STORE_RPC = 'catalog_store_external_book';

/** A Libro found in an external source, with the ids already computed (_shared/ids.ts). */
export interface ExternalBookRow {
  id: string;
  isbn13: string;
  title: string;
  subtitle: string | null;
  publisher: string | null;
  publishedYear: number | null;
  pageCount: number | null;
  coverUrl: string | null;
  language: string | null;
  /** In order; ids are UUID v5 of the normalized name. */
  authors: { id: string; name: string }[];
}

export interface CatalogStoreArgs {
  p_book: {
    id: string;
    isbn13: string;
    title: string;
    subtitle: string | null;
    publisher: string | null;
    published_year: number | null;
    page_count: number | null;
    cover_url: string | null;
    language: string | null;
  };
  p_authors: { id: string; name: string }[];
}

export function catalogStoreArgs(book: ExternalBookRow): CatalogStoreArgs {
  return {
    p_book: {
      id: book.id,
      isbn13: book.isbn13,
      title: book.title,
      subtitle: book.subtitle,
      publisher: book.publisher,
      published_year: book.publishedYear,
      page_count: book.pageCount,
      cover_url: book.coverUrl,
      language: book.language,
    },
    p_authors: book.authors.map(({ id, name }) => ({ id, name })),
  };
}
