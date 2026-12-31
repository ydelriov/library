/**
 * catalog-lookup: the Libro of an ISBN (Historia 2.2, AD-6), or the Libros that match a text
 * (Historia 2.11, `{ query }`; see «Search by text» below).
 *
 * By ISBN (`{ isbn }`): First `books` (`source: cache`, no
 * external call); otherwise Google Books and Open Library in parallel, each with a time limit,
 * Google's data preferred and its gaps filled with Open Library's. A Libro found outside is stored
 * (`source = 'external'`, `moderation_status = 'approved'`, with its authors) and returned.
 *
 * Answers (JSON):
 *   200 { book, source: 'cache' | 'google' | 'openlibrary' }
 *   200 { book: null, source: 'none', code: 'catalog_not_found' }  every source answered that it
 *        does not know the ISBN, or the Libro of that ISBN was removed (soft-deleted) or is hidden
 *   400 { error: 'invalid_json' | 'invalid_isbn' }
 *   401 { error: 'unauthorized' }                                  missing or invalid JWT
 *   405                                                            not POST
 *   500 { error: 'lookup_failed' | 'save_failed' }                 `books` could not be read / written
 *   502 { error: 'sources_unavailable' }                           no source found it and at least one
 *        failed or timed out (the Reader can retry)
 *
 * Search by text (`{ query }`, 2 to 200 characters once spaces are cleaned): the Catálogo
 * (`catalog_search_books`: approved Libros or the Reader's own pending ones, by title or author),
 * Google Books and Open Library in parallel, each with the same time limit. Nothing is stored: the
 * answer only proposes candidates (the app looks up the one the Reader chooses by ISBN, which stores
 * it). Without repeated ISBNs (the Catálogo preferred, then Google, then Open Library, gaps filled);
 * external results without a valid ISBN are dropped; at most 20.
 *   200 { results: SearchCandidate[], sources: ('catalog' | 'google' | 'openlibrary')[] }
 *        `sources`: those that answered (an empty `results` when none found anything)
 *   400 { error: 'invalid_json' | 'invalid_query' }
 *   502 { error: 'sources_unavailable' }                           every source failed or timed out
 *
 * Pure request handling with injected dependencies (index.ts wires Deno, Supabase and fetch), so
 * every row of the spec's matrix is tested without network. Called from the browser too: it answers
 * the CORS preflight and adds the CORS headers to every response.
 */
import { authorIdFromName, bookIdFromIsbn13 } from '../_shared/ids.ts';
import { normalizeIsbn } from '../_shared/isbn.ts';
import type { ExternalBookRow } from '../_shared/catalog-store-rpc.ts';
import type { CatalogSearchBook } from '../_shared/catalog-search-rpc.ts';
import {
  mergeBooks,
  mergeSearchResults,
  SEARCH_SOURCES,
  SOURCES,
  type CatalogSource,
  type ExternalBook,
  type SearchCandidate,
  type SearchSource,
  type SearchSourceName,
  type SourceName,
} from './sources.ts';

/** The Libro as the app receives it (camelCase JSON; src/data/catalog/catalog.ts reads it). */
export interface CatalogBook extends ExternalBook {
  id: string;
  isbn13: string | null;
}

/** A row of `books` with its authors, and what decides who may see it. */
export interface StoredBook {
  book: CatalogBook;
  moderationStatus: string;
  createdBy: string | null;
  deletedAt: string | null;
}

export type LookupSource = 'cache' | SourceName;

export interface HandlerDeps {
  /** Validates the Supabase access token. Returns the user id (`sub`), or null when invalid. */
  verifyUser(jwt: string): Promise<string | null>;
  /** The row of `books` with this ISBN-13 and its authors (secret key), or null. Throws on failure. */
  findBook(isbn13: string): Promise<StoredBook | null>;
  /**
   * Stores an external Libro (`catalog_store_external_book`) and returns the row as stored: the
   * existing one when another request stored that ISBN first. Throws on failure.
   */
  storeBook(book: ExternalBookRow): Promise<StoredBook>;
  /**
   * The Libros of the Catálogo the Reader may see whose title or author contains `query`
   * (`catalog_search_books`, secret key). Throws on failure.
   */
  searchCatalog(userId: string, query: string, signal: AbortSignal): Promise<CatalogSearchBook[]>;
  /** fetch for the external sources (tests inject a fake). */
  fetch: typeof fetch;
  googleApiKey?: string | null;
  /** Time limit of each external source. Default 4000 ms. */
  sourceTimeoutMs?: number;
  /** External sources in order of preference. Default SOURCES (Google Books, Open Library). */
  sources?: readonly CatalogSource[];
  /** External search sources in order of preference. Default SEARCH_SOURCES. */
  searchSources?: readonly SearchSource[];
  /**
   * How long an external source's answer to a text is reused (per source and text, case and spaces
   * ignored), so typing pauses and repeated searches do not spend the sources' quota. Default 60 s;
   * 0 turns it off. The Catálogo is always asked (its answer depends on the Reader).
   */
  searchCacheMs?: number;
  /** Clock for the search cache (tests). Default Date.now. */
  now?: () => number;
  /** CORS headers added to every response (the web app calls this function). */
  corsHeaders?: Record<string, string>;
  /** Logs an outcome. Codes and durations only: never tokens, ids, ISBNs or titles. */
  log?(event: string, detail?: Record<string, string | number>): void;
}

const DEFAULT_SOURCE_TIMEOUT_MS = 4000;
const DEFAULT_SEARCH_CACHE_MS = 60_000;
const SEARCH_CACHE_MAX_ENTRIES = 500;

const NOT_FOUND = { book: null, source: 'none', code: 'catalog_not_found' } as const;

type SourceAnswer =
  | { name: SourceName; status: 'found'; book: ExternalBook }
  | { name: SourceName; status: 'missing' }
  | { name: SourceName; status: 'failed'; reason: string };

function bearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization');
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

/** Length of a search text, in characters (code points), once spaces are cleaned. */
export const QUERY_MIN_LENGTH = 2;
export const QUERY_MAX_LENGTH = 200;

/** The search text with its spaces collapsed and trimmed, or null when it is not 2 to 200 characters. */
export function cleanQuery(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/\s+/g, ' ').trim();
  const length = Array.from(cleaned).length;
  return length >= QUERY_MIN_LENGTH && length <= QUERY_MAX_LENGTH ? cleaned : null;
}

type Input =
  | { ok: true; mode: 'isbn'; isbn13: string }
  | { ok: true; mode: 'text'; query: string }
  | { ok: false; reason: string };

/**
 * `{ isbn }` (normalized to ISBN-13) or, with `query` and no `isbn` (absent, null or empty),
 * `{ query }` (cleaned).
 */
async function readInput(request: Request): Promise<Input> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { ok: false, reason: 'invalid_json' };
  }
  if (typeof body !== 'object' || body === null) return { ok: false, reason: 'invalid_json' };
  const { isbn, query } = body as { isbn?: unknown; query?: unknown };
  const noIsbn = isbn === undefined || isbn === null || (typeof isbn === 'string' && isbn.trim() === '');
  if (noIsbn && 'query' in body) {
    const cleaned = cleanQuery(query);
    return cleaned ? { ok: true, mode: 'text', query: cleaned } : { ok: false, reason: 'invalid_query' };
  }
  const isbn13 = normalizeIsbn(isbn);
  return isbn13 ? { ok: true, mode: 'isbn', isbn13 } : { ok: false, reason: 'invalid_isbn' };
}

/** Runs `task` with a time limit: its AbortSignal fires and the promise rejects with «timeout». */
async function withTimeout<T>(timeoutMs: number, task: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('timeout'));
    }, timeoutMs);
  });
  try {
    return await Promise.race([task(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

type SearchAnswer =
  | { name: SearchSourceName; status: 'ok'; results: SearchCandidate[] }
  | { name: SearchSourceName; status: 'failed'; reason: string };

/** Asks one source for a search, giving up after `timeoutMs`. Never throws. */
async function askSearch(
  name: SearchSourceName,
  timeoutMs: number,
  task: (signal: AbortSignal) => Promise<SearchCandidate[]>,
): Promise<SearchAnswer> {
  try {
    return { name, status: 'ok', results: await withTimeout(timeoutMs, task) };
  } catch (cause) {
    const reason = cause instanceof Error && cause.message === 'timeout' ? 'timeout' : 'error';
    return { name, status: 'failed', reason };
  }
}

/** A Libro of the Catálogo as a search candidate. */
function catalogCandidate(book: CatalogSearchBook): SearchCandidate {
  return {
    isbn13: book.isbn13 ? normalizeIsbn(book.isbn13) : null,
    title: book.title,
    subtitle: book.subtitle,
    authors: book.authors,
    publisher: book.publisher,
    publishedYear: book.publishedYear,
    pageCount: book.pageCount,
    coverUrl: book.coverUrl,
    language: book.language,
    source: 'catalog',
    bookId: book.bookId,
  };
}

/** Whether the Reader may see this row: the same rule as the RLS of `books`, and not deleted. */
function visibleTo(stored: StoredBook, userId: string): boolean {
  if (stored.deletedAt) return false;
  return stored.moderationStatus === 'approved' || stored.createdBy === userId;
}

/** Asks one source, giving up after `timeoutMs`. Never throws. */
async function ask(
  source: CatalogSource,
  isbn13: string,
  deps: HandlerDeps,
  timeoutMs: number,
): Promise<SourceAnswer> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('timeout'));
    }, timeoutMs);
  });
  try {
    const book = await Promise.race([
      source.lookup(isbn13, {
        fetch: deps.fetch,
        signal: controller.signal,
        googleApiKey: deps.googleApiKey,
      }),
      timeout,
    ]);
    return book ? { name: source.name, status: 'found', book } : { name: source.name, status: 'missing' };
  } catch (cause) {
    const reason = cause instanceof Error && cause.message === 'timeout' ? 'timeout' : 'error';
    return { name: source.name, status: 'failed', reason };
  } finally {
    clearTimeout(timer);
  }
}

export function createHandler(deps: HandlerDeps): (request: Request) => Promise<Response> {
  const log = deps.log ?? (() => {});
  const cors = deps.corsHeaders ?? {};
  const sources = deps.sources ?? SOURCES;
  const timeoutMs = deps.sourceTimeoutMs ?? DEFAULT_SOURCE_TIMEOUT_MS;

  function json(status: number, body: unknown): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const searchSources = deps.searchSources ?? SEARCH_SOURCES;
  const searchCacheMs = deps.searchCacheMs ?? DEFAULT_SEARCH_CACHE_MS;
  const now = deps.now ?? Date.now;
  // External answers by source and text, while this instance of the function lives.
  const searchCache = new Map<string, { expires: number; results: SearchCandidate[] }>();
  function remember(key: string, results: SearchCandidate[]) {
    searchCache.delete(key);
    searchCache.set(key, { expires: now() + searchCacheMs, results });
    // Oldest first (insertion order): a bounded cache.
    while (searchCache.size > SEARCH_CACHE_MAX_ENTRIES) {
      searchCache.delete(searchCache.keys().next().value as string);
    }
  }

  /** Search by text (Historia 2.11): the Catálogo and the external sources, merged; nothing stored. */
  async function search(query: string, userId: string, started: number): Promise<Response> {
    const answers = await Promise.all([
      askSearch('catalog', timeoutMs, async (signal) =>
        (await deps.searchCatalog(userId, query, signal)).map(catalogCandidate),
      ),
      ...searchSources.map((source) => {
        const key = `${source.name}:${query.toLowerCase()}`;
        const cached = searchCache.get(key);
        if (cached && cached.expires > now()) {
          return Promise.resolve<SearchAnswer>({ name: source.name, status: 'ok', results: cached.results });
        }
        return askSearch(source.name, timeoutMs, (signal) =>
          source.search(query, { fetch: deps.fetch, signal, googleApiKey: deps.googleApiKey }),
        ).then((answer) => {
          if (answer.status === 'ok' && searchCacheMs > 0) remember(key, answer.results);
          return answer;
        });
      }),
    ]);
    for (const answer of answers) {
      if (answer.status === 'failed') log('source_failed', { source: answer.name, reason: answer.reason, mode: 'text' });
    }
    const answered = answers.filter(
      (answer): answer is Extract<SearchAnswer, { status: 'ok' }> => answer.status === 'ok',
    );
    if (answered.length === 0) {
      log('sources_unavailable', { mode: 'text', duration_ms: Date.now() - started });
      return json(502, { error: 'sources_unavailable' });
    }
    const results = mergeSearchResults(answered.map((answer) => answer.results));
    // Counts and durations only: never the text searched.
    log('searched', { result_count: results.length, duration_ms: Date.now() - started });
    return json(200, { results, sources: answered.map((answer) => answer.name) });
  }

  return async (request) => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') {
      return new Response(null, { status: 405, headers: { ...cors, Allow: 'POST, OPTIONS' } });
    }
    const started = Date.now();

    // 1. Who asks: the JWT is validated here, in code (AD-11). Nothing is read or stored without it.
    const jwt = bearerToken(request);
    let userId: string | null = null;
    if (jwt) {
      try {
        userId = await deps.verifyUser(jwt);
      } catch {
        userId = null;
      }
    }
    if (!userId) {
      log('unauthorized', { reason: jwt ? 'invalid_token' : 'missing_token' });
      return json(401, { error: 'unauthorized' });
    }

    // 2. What: an ISBN, normalized to ISBN-13 before anything else, or a text to search.
    const input = await readInput(request);
    if (!input.ok) {
      log('bad_request', { reason: input.reason });
      return json(400, { error: input.reason });
    }
    if (input.mode === 'text') return search(input.query, userId, started);
    const { isbn13 } = input;

    // 3. The Catálogo first: no external call for a Libro it already has.
    let cached: StoredBook | null;
    try {
      cached = await deps.findBook(isbn13);
    } catch {
      log('lookup_failed');
      return json(500, { error: 'lookup_failed' });
    }
    if (cached?.deletedAt) {
      // Removed by the founder (soft delete): never looked up again outside nor revived.
      log('not_found', { reason: 'removed', duration_ms: Date.now() - started });
      return json(200, NOT_FOUND);
    }
    if (cached && visibleTo(cached, userId)) {
      log('found', { source: 'cache', duration_ms: Date.now() - started });
      return json(200, { book: cached.book, source: 'cache' });
    }

    // 4. The external sources, in parallel.
    const answers = await Promise.all(sources.map((source) => ask(source, isbn13, deps, timeoutMs)));
    for (const answer of answers) {
      if (answer.status === 'failed') log('source_failed', { source: answer.name, reason: answer.reason });
    }
    const found = answers.filter(
      (answer): answer is Extract<SourceAnswer, { status: 'found' }> => answer.status === 'found',
    );
    if (found.length === 0) {
      // «Not found» only when every source said so; a failed source may know it on a retry.
      if (answers.some((answer) => answer.status === 'failed')) {
        log('sources_unavailable', { duration_ms: Date.now() - started });
        return json(502, { error: 'sources_unavailable' });
      }
      log('not_found', { duration_ms: Date.now() - started });
      return json(200, NOT_FOUND);
    }
    const merged =
      found.length > 1
        ? found.slice(1).reduce((book, answer) => mergeBooks(book, answer.book), found[0].book)
        : mergeBooks(found[0].book, null);
    const source = found[0].name;

    // 5. Stored once per ISBN: another request may have stored it first; then that row is returned.
    // Another Reader's pending Libro with this ISBN is approved with the external data (SQL).
    const row: ExternalBookRow = {
      id: bookIdFromIsbn13(isbn13),
      isbn13,
      title: merged.title,
      subtitle: merged.subtitle,
      publisher: merged.publisher,
      publishedYear: merged.publishedYear,
      pageCount: merged.pageCount,
      coverUrl: merged.coverUrl,
      language: merged.language,
      authors: merged.authors.map((name) => ({ id: authorIdFromName(name), name })),
    };
    let stored: StoredBook;
    try {
      stored = await deps.storeBook(row);
    } catch {
      log('save_failed');
      return json(500, { error: 'save_failed' });
    }
    if (!visibleTo(stored, userId)) {
      // A row the SQL kept as it was (rejected, or removed meanwhile): never revealed, never
      // returned with an id the Reader cannot read.
      log('not_found', { reason: 'hidden', duration_ms: Date.now() - started });
      return json(200, NOT_FOUND);
    }
    log('found', { source, duration_ms: Date.now() - started });
    return json(200, { book: stored.book, source });
  };
}
