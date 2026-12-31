import { FunctionsFetchError } from '@supabase/supabase-js';

import { isModerationStatus, type CatalogBook } from '@/domain/catalog';
import { isIsbn13 } from '@/domain/isbn';
import { appError, err, ok, type Result } from '@/domain/result';

import type { SqlValue } from '../db/database';
import { getSupabase } from '../supabase/client';
import { isNetworkFailure } from '../supabase/network';

export const BOOK_SUBMIT_FUNCTION = 'book-submit';

/** How long the app waits for book-submit (a cold start of the Edge Function adds seconds). */
export const BOOK_SUBMIT_TIMEOUT_MS = 15_000;

/** A Libro created by hand, as book-submit receives it (supabase/functions/book-submit/handler.ts). */
export interface SubmitRequest {
  id: string;
  isbn: string | null;
  title: string;
  authors: string[];
  publisher: string | null;
  pageCount: number | null;
  hasCover: boolean;
  /** Sent again after its photo is in the `covers` bucket: the Libro then takes its `cover_url`. */
  coverUploaded?: boolean;
}

/**
 * What book-submit answered: `accepted` (the Libro is in the Catálogo: created now, or the existing
 * one with that ISBN, untouched, which may not be the Reader's), `waiting` (not now, not for good:
 * `book_in_review`, another Reader's pending Libro has that ISBN; `rate_limited`, too many new
 * Libros today; tried again on the next launch) or `rejected` (permanent: invalid data, an ISBN
 * whose Libro the Reader may not read, an id taken), with the function's code.
 */
export type SubmitResponse =
  | { kind: 'accepted'; book: CatalogBook }
  | { kind: 'waiting'; code: 'book_in_review' | 'rate_limited' }
  | { kind: 'rejected'; code: string };

/** Sends one Libro to book-submit. Injectable in tests. */
export type SubmitBook = (request: SubmitRequest) => Promise<Result<SubmitResponse>>;

/**
 * The frozen columns of a `books`/`submit` outbox entry (src/data/repositories/user-book-repository.ts
 * `createCommunityBook`): `isbn13`, `title`, `authors` (JSON text), `publisher`, `page_count`,
 * `has_cover` (0/1).
 */
export function submitColumns(request: SubmitRequest): Record<string, SqlValue> {
  return {
    isbn13: request.isbn,
    title: request.title,
    authors: JSON.stringify(request.authors),
    publisher: request.publisher,
    page_count: request.pageCount,
    has_cover: request.hasCover ? 1 : 0,
  };
}

/** The request of a `books`/`submit` outbox entry; null when its columns cannot be read. */
export function submitRequestFromColumns(bookId: string, columns: Record<string, SqlValue>): SubmitRequest | null {
  if (typeof columns.title !== 'string' || typeof columns.authors !== 'string') return null;
  let authors: unknown;
  try {
    authors = JSON.parse(columns.authors);
  } catch {
    return null;
  }
  if (!Array.isArray(authors) || !authors.every((name) => typeof name === 'string')) return null;
  return {
    id: bookId,
    isbn: typeof columns.isbn13 === 'string' ? columns.isbn13 : null,
    title: columns.title,
    authors,
    publisher: typeof columns.publisher === 'string' ? columns.publisher : null,
    pageCount: typeof columns.page_count === 'number' ? columns.page_count : null,
    hasCover: columns.has_cover === 1,
  };
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value : null);
const positive = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;

/** The Libro in book-submit's answer (camelCase), checked. */
export function submittedBookFrom(value: unknown): CatalogBook | null {
  if (!isObject(value) || typeof value.id !== 'string' || !UUID.test(value.id)) return null;
  if (typeof value.title !== 'string' || !value.title.trim()) return null;
  const cover = text(value.coverUrl);
  return {
    id: value.id.toLowerCase(),
    isbn13: isIsbn13(value.isbn13) ? value.isbn13 : null,
    title: value.title,
    subtitle: text(value.subtitle),
    authors: Array.isArray(value.authors)
      ? value.authors.filter((name): name is string => typeof name === 'string' && name.trim() !== '')
      : [],
    publisher: text(value.publisher),
    publishedYear: positive(value.publishedYear),
    pageCount: positive(value.pageCount),
    coverUrl: cover && cover.startsWith('https://') ? cover : null,
    language: text(value.language),
    moderationStatus: isModerationStatus(value.moderationStatus) ? value.moderationStatus : null,
    createdBy: typeof value.createdBy === 'string' ? value.createdBy.toLowerCase() : null,
  };
}

/** The function's error code in a FunctionsHttpError (its Response is in `context`). */
async function errorCode(error: unknown): Promise<string> {
  const context = (error as { context?: { json?: () => Promise<unknown> } }).context;
  try {
    const body = await context?.json?.();
    if (isObject(body) && typeof body.error === 'string' && body.error) return body.error;
  } catch {
    // No JSON body.
  }
  return 'invalid_book';
}

/**
 * Sends a Libro created by hand to the `book-submit` Edge Function (Historia 2.9). Never throws.
 * 409 `book_in_review` and 429 come back as `waiting`; any other 4xx (but 401 and 408) as
 * `rejected` (permanent) with the function's code. The errors are the transient ones the engine
 * retries: `sync_network` (no connection, no answer in time, 408), `sync_session` (401: the Reader
 * must sign in again) and `sync_unknown` (5xx, an unexpected answer).
 */
export const submitBook: SubmitBook = async (request) => {
  const supabase = getSupabase();
  if (!supabase) return err(appError('sync_unknown', new Error('Supabase is not configured')));
  let data: unknown;
  let error: unknown;
  try {
    ({ data, error } = await supabase.functions.invoke(BOOK_SUBMIT_FUNCTION, {
      body: request,
      timeout: BOOK_SUBMIT_TIMEOUT_MS,
    }));
  } catch (cause) {
    error = isNetworkFailure(cause) ? new FunctionsFetchError(cause) : cause;
  }
  if (error) {
    // By name, not instanceof: the error class may come from another copy of the package.
    const name = (error as { name?: unknown }).name;
    if (name === 'FunctionsFetchError') return err(appError('sync_network', error));
    const status = (error as { context?: { status?: unknown } }).context?.status;
    if (status === 401) return err(appError('sync_session', error));
    if (status === 408) return err(appError('sync_network', error));
    if (status === 429) return ok({ kind: 'waiting', code: 'rate_limited' });
    if (typeof status === 'number' && status >= 400 && status < 500) {
      const code = await errorCode(error);
      return ok(code === 'book_in_review' ? { kind: 'waiting', code } : { kind: 'rejected', code });
    }
    return err(appError('sync_unknown', error));
  }
  const book = isObject(data) ? submittedBookFrom(data.book) : null;
  if (!book) return err(appError('sync_unknown', new Error('Unexpected book-submit answer')));
  return ok({ kind: 'accepted', book });
};
