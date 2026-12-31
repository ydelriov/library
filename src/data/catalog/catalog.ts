import { FunctionsFetchError } from '@supabase/supabase-js';

import { isCatalogSource, type CatalogBook, type CatalogSource } from '@/domain/catalog';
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
 * ISBN, no title).
 */
export async function lookupIsbn(
  raw: string,
  options: { trigger?: LookupTrigger } = {},
): Promise<Result<CatalogLookup>> {
  const trigger = options.trigger ?? 'typed';
  const isbn13 = normalizeIsbn(raw);
  if (!isbn13) return err(appError('catalog_invalid_isbn'));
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
    }));
  } catch (cause) {
    // Refreshing the session before the call can fail offline too.
    error = isNetworkFailure(cause) ? new FunctionsFetchError(cause) : cause;
  }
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
