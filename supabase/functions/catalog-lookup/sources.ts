/**
 * External sources of the Catálogo, isolated so they can be changed or added without touching the
 * handler (epic risk: Open Library barely knows Colombian ISBNs). Each source answers a Libro, null
 * (it does not know the ISBN) or throws (it failed or took too long).
 *
 * Data is cleaned here: trimmed text with length caps, years and pages in range, covers only over
 * https (DESIGN: never a broken image), authors without repeats.
 */
import { normalizeAuthorName } from '../_shared/ids.ts';
import { normalizeIsbn } from '../_shared/isbn.ts';

/** A Libro as an external source describes it, before it gets an id. */
export interface ExternalBook {
  title: string;
  subtitle: string | null;
  /** In order, without repeats. */
  authors: string[];
  publisher: string | null;
  publishedYear: number | null;
  pageCount: number | null;
  coverUrl: string | null;
  language: string | null;
  /**
   * True when the source could not confirm the ISBN (Google volume without identifiers): its title
   * and authors yield to those of a source that matched the ISBN exactly.
   */
  approximate?: boolean;
}

export type SourceName = 'google' | 'openlibrary';

export interface SourceContext {
  fetch: typeof fetch;
  signal: AbortSignal;
  /** Google Books API key (`GOOGLE_BOOKS_API_KEY`); without it Google answers with a lower quota. */
  googleApiKey?: string | null;
}

export interface CatalogSource {
  name: SourceName;
  lookup(isbn13: string, context: SourceContext): Promise<ExternalBook | null>;
}

const MAX_AUTHORS = 20;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;
const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  // Cut by code points, so an emoji or other astral character is never split in half.
  const points = Array.from(cleaned);
  return points.length > max ? points.slice(0, max).join('').trimEnd() : cleaned;
}

/** First four-digit year in «2004», «2004-05-01», «May 2004», «c2004»; null outside 1000–2999. */
export function yearOf(value: unknown): number | null {
  const raw = typeof value === 'number' ? String(value) : value;
  if (typeof raw !== 'string') return null;
  const match = /(?:^|\D)(\d{4})(?!\d)/.exec(raw);
  if (!match) return null;
  const year = Number(match[1]);
  return year >= 1000 && year <= 2999 ? year : null;
}

function pages(value: unknown): number | null {
  const count = typeof value === 'string' ? Number(value) : value;
  return typeof count === 'number' && Number.isInteger(count) && count >= 1 && count <= 100_000
    ? count
    : null;
}

/** An https cover URL: http is upgraded, anything else (data:, ftp:, garbage) is dropped. */
export function httpsCover(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol === 'http:') url.protocol = 'https:';
  if (url.protocol !== 'https:') return null;
  // Google draws a page curl on thumbnails unless asked not to.
  if (url.searchParams.get('edge') === 'curl') url.searchParams.delete('edge');
  const href = url.href;
  return href.length <= 2000 ? href : null;
}

// MARC (ISO 639-2/B) codes of Open Library → ISO 639-1, for the languages likely in this Catálogo.
const MARC_LANGUAGES: Record<string, string> = {
  spa: 'es',
  eng: 'en',
  por: 'pt',
  fre: 'fr',
  fra: 'fr',
  ita: 'it',
  ger: 'de',
  deu: 'de',
  cat: 'ca',
  glg: 'gl',
  baq: 'eu',
  eus: 'eu',
  lat: 'la',
};

/** Open Library `languages: [{ key: '/languages/spa' }]` → `es` (or the three-letter code). */
export function openLibraryLanguage(value: unknown): string | null {
  for (const entry of array(value)) {
    const key = isObject(entry) && typeof entry.key === 'string' ? entry.key : null;
    const code = key ? /^\/languages\/([a-z]{3})$/.exec(key)?.[1] : undefined;
    if (code) return MARC_LANGUAGES[code] ?? code;
  }
  return null;
}

function language(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.trim();
  return /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(code) ? code : null;
}

function authorList(values: unknown[]): string[] {
  const seen = new Set<string>();
  const authors: string[] = [];
  for (const value of values) {
    const name = text(value, 500);
    if (!name) continue;
    const key = normalizeAuthorName(name);
    if (seen.has(key)) continue;
    seen.add(key);
    authors.push(name);
    if (authors.length === MAX_AUTHORS) break;
  }
  return authors;
}

async function getJson(url: string, context: SourceContext, headers: Record<string, string> = {}) {
  const response = await context.fetch(url, {
    signal: context.signal,
    headers: { Accept: 'application/json', ...headers },
  });
  if (!response.ok) {
    // Free the connection; the body is not needed.
    await response.body?.cancel();
    throw new Error(`http_${response.status}`);
  }
  return (await response.json()) as unknown;
}

/** Google Books: preferred source (better coverage of Spanish-language editions). */
export const googleBooks: CatalogSource = {
  name: 'google',
  async lookup(isbn13, context) {
    const url = new URL('https://www.googleapis.com/books/v1/volumes');
    url.searchParams.set('q', `isbn:${isbn13}`);
    url.searchParams.set('maxResults', '5');
    // Without a country, Google refuses requests from servers it cannot place.
    url.searchParams.set('country', 'CO');
    if (context.googleApiKey) url.searchParams.set('key', context.googleApiKey);
    const body = await getJson(url.href, context);
    if (!isObject(body)) throw new Error('google_invalid_body');
    const volumes = array(body.items)
      .map((item) => (isObject(item) && isObject(item.volumeInfo) ? item.volumeInfo : null))
      .filter((info): info is Json => info !== null);
    // The volume whose identifiers include this ISBN; a volume without identifiers is accepted
    // only when nothing matches (Google's isbn: search is exact, but not every record lists them).
    const matches = (info: Json) =>
      array(info.industryIdentifiers).some(
        (id) => isObject(id) && normalizeIsbn(id.identifier) === isbn13,
      );
    const exact = volumes.find(matches);
    const info = exact ?? volumes.find((v) => array(v.industryIdentifiers).length === 0);
    if (!info) return null;
    const title = text(info.title, 1000);
    if (!title) return null;
    const images = isObject(info.imageLinks) ? info.imageLinks : {};
    return {
      title,
      subtitle: text(info.subtitle, 1000),
      authors: authorList(array(info.authors)),
      publisher: text(info.publisher, 500),
      publishedYear: yearOf(info.publishedDate),
      pageCount: pages(info.pageCount),
      coverUrl: httpsCover(images.thumbnail) ?? httpsCover(images.smallThumbnail),
      language: language(info.language),
      ...(exact ? {} : { approximate: true }),
    };
  },
};

/** Open Library: fills what Google lacks (cover, pages) and answers when Google does not know it. */
export const openLibrary: CatalogSource = {
  name: 'openlibrary',
  async lookup(isbn13, context) {
    const url = new URL('https://openlibrary.org/api/books');
    url.searchParams.set('bibkeys', `ISBN:${isbn13}`);
    url.searchParams.set('format', 'json');
    url.searchParams.set('jscmd', 'data');
    // Open Library asks API clients to identify themselves (a generic name, no personal data).
    const body = await getJson(url.href, context, { 'User-Agent': 'Readi/1.0 (catalog-lookup)' });
    if (!isObject(body)) throw new Error('openlibrary_invalid_body');
    const record = body[`ISBN:${isbn13}`];
    if (!isObject(record)) return null;
    const title = text(record.title, 1000);
    if (!title) return null;
    const cover = isObject(record.cover) ? record.cover : {};
    const firstPublisher = array(record.publishers).find(isObject);
    return {
      title,
      subtitle: text(record.subtitle, 1000),
      authors: authorList(array(record.authors).map((author) => (isObject(author) ? author.name : null))),
      publisher: firstPublisher ? text(firstPublisher.name, 500) : null,
      publishedYear: yearOf(record.publish_date),
      pageCount: pages(record.number_of_pages),
      coverUrl: httpsCover(cover.medium) ?? httpsCover(cover.large) ?? httpsCover(cover.small),
      language: openLibraryLanguage(record.languages),
    };
  },
};

/** Sources in order of preference: the first one that knows the ISBN gives the data. */
export const SOURCES: readonly CatalogSource[] = [googleBooks, openLibrary];

/**
 * `primary` with its gaps filled from `secondary` (e.g. Google without cover, Open Library with).
 * When `primary` is only approximate and `secondary` matched the ISBN exactly, the title, subtitle
 * and authors come from `secondary`. The result is never approximate-marked.
 */
export function mergeBooks(primary: ExternalBook, secondary: ExternalBook | null): ExternalBook {
  if (!secondary) {
    const { approximate: _approximate, ...book } = primary;
    return book;
  }
  const naming = primary.approximate && !secondary.approximate ? secondary : primary;
  const other = naming === primary ? secondary : primary;
  return {
    title: naming.title,
    subtitle: naming.subtitle ?? (naming === primary ? secondary.subtitle : null),
    authors: naming.authors.length > 0 ? naming.authors : other.authors,
    publisher: primary.publisher ?? secondary.publisher,
    publishedYear: primary.publishedYear ?? secondary.publishedYear,
    pageCount: primary.pageCount ?? secondary.pageCount,
    coverUrl: primary.coverUrl ?? secondary.coverUrl,
    language: primary.language ?? secondary.language,
  };
}

// ---------------------------------------------------------------------------------------------
// Search by text (Historia 2.11): candidates only, never stored. A result without a valid ISBN is
// dropped: it could not be identified (nor looked up by ISBN when the Reader chooses it).

/** Where a search candidate came from: the Catálogo itself or an external source. */
export type SearchSourceName = 'catalog' | SourceName;

/** A Libro proposed by a text search (the app's search result). */
export interface SearchCandidate extends ExternalBook {
  /** Normalized ISBN-13; null only for a Libro of the Catálogo without ISBN. */
  isbn13: string | null;
  source: SearchSourceName;
  /** The Libro's id in the Catálogo (`source: 'catalog'` only). */
  bookId?: string;
}

export interface SearchSource {
  name: SourceName;
  /** Candidates in the source's order of relevance (only those with a valid ISBN). Throws on failure. */
  search(query: string, context: SourceContext): Promise<SearchCandidate[]>;
}

/** How many results each external source is asked for. */
export const SEARCH_MAX_RESULTS = 20;

/** The ISBN-13 of a Google volume: its ISBN_13, else its ISBN_10 converted; null without a valid one. */
function googleIsbn(info: Json): string | null {
  const ids = array(info.industryIdentifiers).filter(isObject);
  const byType = (type: string) =>
    ids.filter((id) => id.type === type).map((id) => normalizeIsbn(id.identifier)).find(Boolean) ?? null;
  return byType('ISBN_13') ?? byType('ISBN_10');
}

/** Google Books `volumes?q=…`: up to 20 volumes, Colombia as the country. */
export async function searchGoogle(query: string, context: SourceContext): Promise<SearchCandidate[]> {
  const url = new URL('https://www.googleapis.com/books/v1/volumes');
  url.searchParams.set('q', query);
  url.searchParams.set('maxResults', String(SEARCH_MAX_RESULTS));
  url.searchParams.set('printType', 'books');
  url.searchParams.set('country', 'CO');
  if (context.googleApiKey) url.searchParams.set('key', context.googleApiKey);
  const body = await getJson(url.href, context);
  if (!isObject(body)) throw new Error('google_invalid_body');
  const candidates: SearchCandidate[] = [];
  for (const item of array(body.items)) {
    const info = isObject(item) && isObject(item.volumeInfo) ? item.volumeInfo : null;
    if (!info) continue;
    const isbn13 = googleIsbn(info);
    const title = text(info.title, 1000);
    if (!isbn13 || !title) continue;
    const images = isObject(info.imageLinks) ? info.imageLinks : {};
    candidates.push({
      isbn13,
      title,
      subtitle: text(info.subtitle, 1000),
      authors: authorList(array(info.authors)),
      publisher: text(info.publisher, 500),
      publishedYear: yearOf(info.publishedDate),
      pageCount: pages(info.pageCount),
      coverUrl: httpsCover(images.thumbnail) ?? httpsCover(images.smallThumbnail),
      language: language(info.language),
      source: 'google',
    });
  }
  return candidates;
}

/** Fields asked from Open Library's search (the least it needs). */
const OPEN_LIBRARY_SEARCH_FIELDS = [
  'title',
  'subtitle',
  'author_name',
  'isbn',
  'publisher',
  'first_publish_year',
  'number_of_pages_median',
  'cover_i',
  'language',
].join(',');

/** The first valid ISBN of an Open Library work: an ISBN-13 if there is one, else an ISBN-10. */
function openLibraryIsbn(values: unknown[]): string | null {
  const raw = values.filter((value): value is string => typeof value === 'string');
  const thirteen = raw.filter((value) => value.replace(/[\s-]/g, '').length === 13);
  for (const value of [...thirteen, ...raw]) {
    const isbn13 = normalizeIsbn(value);
    if (isbn13) return isbn13;
  }
  return null;
}

/** Open Library `search.json?q=…`: up to 20 works, with the minimal fields. */
export async function searchOpenLibrary(query: string, context: SourceContext): Promise<SearchCandidate[]> {
  const url = new URL('https://openlibrary.org/search.json');
  url.searchParams.set('q', query);
  url.searchParams.set('fields', OPEN_LIBRARY_SEARCH_FIELDS);
  url.searchParams.set('limit', String(SEARCH_MAX_RESULTS));
  const body = await getJson(url.href, context, { 'User-Agent': 'Readi/1.0 (catalog-lookup)' });
  if (!isObject(body)) throw new Error('openlibrary_invalid_body');
  const candidates: SearchCandidate[] = [];
  for (const doc of array(body.docs)) {
    if (!isObject(doc)) continue;
    const isbn13 = openLibraryIsbn(array(doc.isbn));
    const title = text(doc.title, 1000);
    if (!isbn13 || !title) continue;
    const cover = typeof doc.cover_i === 'number' && Number.isInteger(doc.cover_i) && doc.cover_i > 0
      ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
      : null;
    const marc = array(doc.language).find((code): code is string => typeof code === 'string');
    candidates.push({
      isbn13,
      title,
      subtitle: text(doc.subtitle, 1000),
      authors: authorList(array(doc.author_name)),
      publisher: text(array(doc.publisher)[0], 500),
      publishedYear: yearOf(doc.first_publish_year),
      pageCount: pages(doc.number_of_pages_median),
      coverUrl: httpsCover(cover),
      language: marc ? openLibraryLanguage([{ key: `/languages/${marc}` }]) : null,
      source: 'openlibrary',
    });
  }
  return candidates;
}

/** External search sources in order of preference (Google Books, then Open Library). */
export const SEARCH_SOURCES: readonly SearchSource[] = [
  { name: 'google', search: searchGoogle },
  { name: 'openlibrary', search: searchOpenLibrary },
];

/** At most this many Libros of the Catálogo in one answer, so external results always have room. */
export const SEARCH_MAX_CATALOG = 10;

const SEARCH_ORDER: readonly SearchSourceName[] = ['catalog', 'google', 'openlibrary'];

/**
 * One list from the lists of each source, without repeated ISBNs. The Catálogo wins (its fields are
 * kept exactly as stored: they are what gets saved), then Google (its gaps filled with Open
 * Library's, like `mergeBooks`), then Open Library. At most SEARCH_MAX_CATALOG Libros of the
 * Catálogo; the sources are interleaved (Catálogo, Google, Open Library, Catálogo, …), each in its
 * own order, so external results always appear; at most `max`. Candidates without ISBN (Libros of
 * the Catálogo created by hand) are never merged.
 */
export function mergeSearchResults(lists: readonly SearchCandidate[][], max = SEARCH_MAX_RESULTS): SearchCandidate[] {
  const bySource = new Map<SearchSourceName, SearchCandidate[]>(SEARCH_ORDER.map((name) => [name, []]));
  const seen = new Map<string, SearchCandidate>();
  for (const name of SEARCH_ORDER) {
    const own = lists.flat().filter((candidate) => candidate.source === name);
    const kept = bySource.get(name)!;
    for (const candidate of own) {
      if (name === 'catalog' && kept.length >= SEARCH_MAX_CATALOG) break;
      const winner = candidate.isbn13 ? seen.get(candidate.isbn13) : undefined;
      if (!winner) {
        const copy = { ...candidate };
        if (candidate.isbn13) seen.set(candidate.isbn13, copy);
        kept.push(copy);
      } else if (winner.source !== 'catalog') {
        // Google keeps its own data and takes what it lacks from Open Library.
        const filled = mergeBooks(winner, candidate);
        Object.assign(winner, filled, { isbn13: winner.isbn13, source: winner.source });
      }
    }
  }
  const merged: SearchCandidate[] = [];
  const queues = SEARCH_ORDER.map((name) => [...bySource.get(name)!]);
  while (merged.length < max && queues.some((queue) => queue.length > 0)) {
    for (const queue of queues) {
      const next = queue.shift();
      if (next && merged.length < max) merged.push(next);
    }
  }
  return merged;
}
