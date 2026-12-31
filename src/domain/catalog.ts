/**
 * A Libro of the Catálogo as the app receives it from `catalog-lookup` (Historia 2.2). The id is
 * deterministic (src/domain/ids.ts): UUID v5 of the ISBN-13 when there is one.
 */
export interface CatalogBook {
  id: string;
  /** Normalized ISBN-13 (src/domain/isbn.ts), or null for a Libro without ISBN. */
  isbn13: string | null;
  title: string;
  subtitle: string | null;
  /** In order. May be empty when no source names an author. */
  authors: string[];
  publisher: string | null;
  publishedYear: number | null;
  pageCount: number | null;
  /** Always https, or null: then the UI draws the text cover (DESIGN.md § Portada de texto). */
  coverUrl: string | null;
  /** BCP 47 language code from the source (e.g. `es`), or null. */
  language: string | null;
}

/** Where a found Libro came from: the shared Catálogo or the external source that knew it. */
export const CATALOG_SOURCES = ['cache', 'google', 'openlibrary'] as const;

export type CatalogSource = (typeof CATALOG_SOURCES)[number];

export function isCatalogSource(value: unknown): value is CatalogSource {
  return (CATALOG_SOURCES as readonly unknown[]).includes(value);
}
