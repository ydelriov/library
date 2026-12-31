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
