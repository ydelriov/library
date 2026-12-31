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
  /**
   * Moderation of the Libro in the Catálogo: a Libro created by hand starts `pending` (Historia
   * 2.9) and only its creator sees it until it is reviewed. Absent or null when not known (e.g. an
   * answer of catalog-lookup, which only returns Libros everyone may read).
   */
  moderationStatus?: ModerationStatus | null;
  /** Who created it by hand (`community` Libros), or null. */
  createdBy?: string | null;
  /**
   * Only on the device of the Reader who created it by hand: `in_review` (another Reader's pending
   * Libro already has its ISBN; it goes up once that one is approved) or `rejected` (the Catálogo
   * refused it for good; it stays only on this device). Absent or null otherwise.
   */
  submitState?: SubmitState | null;
}

/** Why a Libro created by hand did not reach the Catálogo yet (local only). */
export type SubmitState = 'in_review' | 'rejected';

export function isSubmitState(value: unknown): value is SubmitState {
  return value === 'in_review' || value === 'rejected';
}

/** The moderation states of a Libro of the Catálogo (`books.moderation_status`). */
export const MODERATION_STATUSES = ['pending', 'approved', 'rejected'] as const;

export type ModerationStatus = (typeof MODERATION_STATUSES)[number];

export function isModerationStatus(value: unknown): value is ModerationStatus {
  return (MODERATION_STATUSES as readonly unknown[]).includes(value);
}

/**
 * Whether `book` is a Libro the Reader `userId` created by hand that is still waiting to be
 * reviewed: the Ficha then says «Solo tú ves este Libro hasta que lo revisemos.».
 */
export function isPendingOwnBook(book: CatalogBook, userId: string | null): boolean {
  return (
    !book.submitState &&
    book.moderationStatus === 'pending' &&
    userId !== null &&
    typeof book.createdBy === 'string' &&
    book.createdBy.toLowerCase() === userId.trim().toLowerCase()
  );
}

/** Where a found Libro came from: the shared Catálogo or the external source that knew it. */
export const CATALOG_SOURCES = ['cache', 'google', 'openlibrary'] as const;

export type CatalogSource = (typeof CATALOG_SOURCES)[number];

export function isCatalogSource(value: unknown): value is CatalogSource {
  return (CATALOG_SOURCES as readonly unknown[]).includes(value);
}

/** Where a search result came from (Historia 2.11): the Catálogo itself or an external source. */
export const SEARCH_SOURCES = ['catalog', 'google', 'openlibrary'] as const;

export type SearchSource = (typeof SEARCH_SOURCES)[number];

export function isSearchSource(value: unknown): value is SearchSource {
  return (SEARCH_SOURCES as readonly unknown[]).includes(value);
}

/**
 * A Libro proposed by a search by title or author (`catalog-lookup` with `{ query }`, Historia
 * 2.11). Nothing is stored yet: an external one (`google`, `openlibrary`, always with an ISBN) is
 * looked up by ISBN when the Reader chooses it; one of the Catálogo (`catalog`) has its `bookId`.
 */
export interface CatalogSearchResult {
  /** Normalized ISBN-13; null only for a Libro of the Catálogo without ISBN. */
  isbn13: string | null;
  title: string;
  subtitle: string | null;
  authors: string[];
  publisher: string | null;
  publishedYear: number | null;
  pageCount: number | null;
  coverUrl: string | null;
  language: string | null;
  source: SearchSource;
  /** The Libro's id in the Catálogo (`source: 'catalog'`), or null. */
  bookId: string | null;
}
