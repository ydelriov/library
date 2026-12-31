import { FunctionsFetchError } from '@supabase/supabase-js';

import {
  isCatalogSource,
  isSearchSource,
  SEARCH_SOURCES,
  type CatalogBook,
  type CatalogSearchResult,
  type CatalogSource,
  type SearchSource,
} from '@/domain/catalog';
import { isIsbn13, normalizeIsbn } from '@/domain/isbn';
import { appError, err, ok, type AppError, type AppErrorCode, type Result } from '@/domain/result';

import { track, type LookupTrigger } from '../analytics/events';
import { getSupabase } from '../supabase/client';
import { isNetworkFailure } from '../supabase/network';

export const CATALOG_LOOKUP_FUNCTION = 'catalog-lookup';

/**
 * How long the app waits for catalog-lookup. Longer than a plain read (REMOTE_READ_TIMEOUT_MS): the
 * function may wait up to 4 s for the external sources, then read and write `books`, and a cold
 * start of the Edge Function adds a few seconds more.
 */
export const CATALOG_LOOKUP_TIMEOUT_MS = 15_000;

export interface CatalogLookup {
  book: CatalogBook;
  /** `cache`: already in the Catálogo; `google` / `openlibrary`: found outside just now. */
  source: CatalogSource;
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function optionalText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function optionalInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

/** The Libro in the function's answer (snake_case never reaches here: the function speaks camelCase). */
function bookFrom(value: unknown): CatalogBook | null {
  if (!isObject(value)) return null;
  const { id, title } = value;
  if (typeof id !== 'string' || !UUID.test(id)) return null;
  if (typeof title !== 'string' || !title.trim()) return null;
  const coverUrl = optionalText(value.coverUrl);
  return {
    id,
    isbn13: isIsbn13(value.isbn13) ? value.isbn13 : null,
    title,
    subtitle: optionalText(value.subtitle),
    authors: Array.isArray(value.authors)
      ? value.authors.filter((author): author is string => typeof author === 'string' && author.trim() !== '')
      : [],
    publisher: optionalText(value.publisher),
    publishedYear: optionalInteger(value.publishedYear),
    pageCount: optionalInteger(value.pageCount),
    // Only https covers (DESIGN: never a broken image); otherwise the text cover.
    coverUrl: coverUrl && coverUrl.startsWith('https://') ? coverUrl : null,
    language: optionalText(value.language),
  };
}

/**
 * The Libro of an ISBN in the Catálogo (`catalog-lookup` Edge Function, Historia 2.2). The ISBN
 * is checked here first (src/domain/isbn): an invalid one never reaches the network.
 *
 * Errors: `catalog_invalid_isbn` (not an ISBN), `catalog_not_found` (no source knows it),
 * `catalog_network` (no connection or no answer in time), `catalog_session` (the function says the
 * session is not valid: 401; the Reader has to sign in again), `catalog_unknown` (anything else;
 * the Reader can retry). Every lookup that reaches the function records `catalog_lookup_completed`
 * with its source, duration and what started it (`trigger`: the Escáner or the ISBN written; no
 * ISBN, no title). `signal` cancels it: then `catalog_aborted`, and nothing is recorded.
 */
export async function lookupIsbn(
  raw: string,
  options: { trigger?: LookupTrigger; signal?: AbortSignal } = {},
): Promise<Result<CatalogLookup>> {
  const trigger = options.trigger ?? 'typed';
  const { signal } = options;
  const isbn13 = normalizeIsbn(raw);
  if (!isbn13) return err(appError('catalog_invalid_isbn'));
  if (signal?.aborted) return err(appError('catalog_aborted'));
  const supabase = getSupabase();
  if (!supabase) return err(appError('catalog_unknown', new Error('Supabase is not configured')));

  const started = Date.now();
  const finish = (result: Result<CatalogLookup>): Result<CatalogLookup> => {
    const duration_ms = Math.max(0, Date.now() - started);
    if (result.ok) {
      track('catalog_lookup_completed', { source: result.value.source, duration_ms, trigger });
    } else {
      track('catalog_lookup_completed', { source: 'none', duration_ms, error_code: result.error.code, trigger });
    }
    return result;
  };
  const failure = (code: AppErrorCode, cause?: unknown) => finish(err<AppError>(appError(code, cause)));

  let data: unknown;
  let error: unknown;
  try {
    ({ data, error } = await supabase.functions.invoke(CATALOG_LOOKUP_FUNCTION, {
      body: { isbn: isbn13 },
      timeout: CATALOG_LOOKUP_TIMEOUT_MS,
      ...(signal ? { signal } : {}),
    }));
  } catch (cause) {
    // Refreshing the session before the call can fail offline too.
    error = isNetworkFailure(cause) ? new FunctionsFetchError(cause) : cause;
  }
  // Cancelled (a newer search replaced it): nothing is recorded.
  if (signal?.aborted) return err(appError('catalog_aborted', error ?? undefined));
  if (error) {
    // By name, not instanceof: the error class may come from another copy of the package.
    const name = (error as { name?: unknown }).name;
    if (name === 'FunctionsFetchError') return failure('catalog_network', error);
    // FunctionsHttpError keeps the function's Response in `context`.
    const status = (error as { context?: { status?: unknown } }).context?.status;
    return failure(status === 401 ? 'catalog_session' : 'catalog_unknown', error);
  }

  if (!isObject(data)) return failure('catalog_unknown', new Error('Unexpected answer'));
  if (data.book === null && data.code === 'catalog_not_found') return failure('catalog_not_found');
  const book = bookFrom(data.book);
  if (!book || !isCatalogSource(data.source)) {
    return failure('catalog_unknown', new Error('Unexpected answer'));
  }
  return finish(ok({ book, source: data.source }));
}

/** How long the app waits for a search: the sources answer within 4 s, plus a cold start. */
export const CATALOG_SEARCH_TIMEOUT_MS = 12_000;

/** A search text: 2 to 200 characters once spaces are cleaned (the function says the same). */
export const SEARCH_QUERY_MIN_LENGTH = 2;
export const SEARCH_QUERY_MAX_LENGTH = 200;

/** The search text with its spaces collapsed and trimmed (what is sent and compared). */
export function cleanSearchQuery(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export interface CatalogSearch {
  /** At most 20, without repeated ISBNs, in the function's order. */
  results: CatalogSearchResult[];
  /** The sources that answered. */
  sources: SearchSource[];
}

/** One result of the function's answer, or null when it is not usable. */
function searchResultFrom(value: unknown): CatalogSearchResult | null {
  if (!isObject(value) || !isSearchSource(value.source)) return null;
  const { title } = value;
  if (typeof title !== 'string' || !title.trim()) return null;
  const isbn13 = isIsbn13(value.isbn13) ? value.isbn13 : null;
  const bookId = typeof value.bookId === 'string' && UUID.test(value.bookId) ? value.bookId : null;
  // An external result is identified by its ISBN; one of the Catálogo by its id.
  if (value.source === 'catalog' ? !bookId : !isbn13) return null;
  const coverUrl = optionalText(value.coverUrl);
  return {
    isbn13,
    title,
    subtitle: optionalText(value.subtitle),
    authors: Array.isArray(value.authors)
      ? value.authors.filter((author): author is string => typeof author === 'string' && author.trim() !== '')
      : [],
    publisher: optionalText(value.publisher),
    publishedYear: optionalInteger(value.publishedYear),
    pageCount: optionalInteger(value.pageCount),
    coverUrl: coverUrl && coverUrl.startsWith('https://') ? coverUrl : null,
    language: optionalText(value.language),
    source: value.source,
    bookId: value.source === 'catalog' ? bookId : null,
  };
}

/**
 * The Libros that match a text, by title or author (`catalog-lookup` with `{ query }`, Historia
 * 2.11): the Catálogo, Google Books and Open Library combined by the function, without repeated
 * ISBNs. Nothing is stored: the chosen one is then looked up by ISBN (`lookupIsbn`) or, from the
 * Catálogo, saved with its `bookId`.
 *
 * `signal` cancels it (a newer search replaced it): then `catalog_aborted`, and nothing is recorded.
 * Errors: `catalog_invalid_query` (less than 2 or more than 200 characters; no network),
 * `catalog_network`, `catalog_session` (401), `catalog_unknown`. Every search that reaches the
 * function and is not cancelled records `catalog_search_completed` (count, duration, sources; never
 * the text).
 */
export async function searchCatalog(
  raw: string,
  options: { signal?: AbortSignal } = {},
): Promise<Result<CatalogSearch>> {
  const { signal } = options;
  const query = cleanSearchQuery(raw);
  const length = Array.from(query).length;
  if (length < SEARCH_QUERY_MIN_LENGTH || length > SEARCH_QUERY_MAX_LENGTH) {
    return err(appError('catalog_invalid_query'));
  }
  if (signal?.aborted) return err(appError('catalog_aborted'));
  const supabase = getSupabase();

  const started = Date.now();
  const finish = (result: Result<CatalogSearch>): Result<CatalogSearch> => {
    const duration_ms = Math.max(0, Date.now() - started);
    if (result.ok) {
      track('catalog_search_completed', {
        result_count: result.value.results.length,
        duration_ms,
        sources: result.value.sources.join(','),
      });
    } else {
      track('catalog_search_completed', { result_count: 0, duration_ms, sources: '', error_code: result.error.code });
    }
    return result;
  };
  const failure = (code: AppErrorCode, cause?: unknown) => finish(err<AppError>(appError(code, cause)));
  if (!supabase) return failure('catalog_unknown', new Error('Supabase is not configured'));

  let data: unknown;
  let error: unknown;
  try {
    ({ data, error } = await supabase.functions.invoke(CATALOG_LOOKUP_FUNCTION, {
      body: { query },
      timeout: CATALOG_SEARCH_TIMEOUT_MS,
      ...(signal ? { signal } : {}),
    }));
  } catch (cause) {
    error = isNetworkFailure(cause) ? new FunctionsFetchError(cause) : cause;
  }
  // Cancelled: whatever came back belongs to an older search.
  if (signal?.aborted) return err(appError('catalog_aborted', error ?? undefined));
  if (error) {
    const name = (error as { name?: unknown }).name;
    if (name === 'FunctionsFetchError') return failure('catalog_network', error);
    const status = (error as { context?: { status?: unknown } }).context?.status;
    return failure(status === 401 ? 'catalog_session' : 'catalog_unknown', error);
  }
  if (!isObject(data) || !Array.isArray(data.results)) {
    return failure('catalog_unknown', new Error('Unexpected answer'));
  }
  const results = data.results.map(searchResultFrom).filter((result): result is CatalogSearchResult => result !== null);
  const sources = Array.isArray(data.sources)
    ? SEARCH_SOURCES.filter((source) => (data.sources as unknown[]).includes(source))
    : [];
  return finish(ok({ results, sources }));
}
