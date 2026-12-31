import assert from 'node:assert/strict';

import type { CatalogSearchBook } from '../_shared/catalog-search-rpc.ts';
import { bookIdFromIsbn13 } from '../_shared/ids.ts';
import { cleanQuery, createHandler, type HandlerDeps } from './handler.ts';
import { mergeSearchResults, searchGoogle, searchOpenLibrary, type SearchCandidate } from './sources.ts';

const USER_ID = '11111111-1111-1111-1111-111111111111';
const VALID_JWT = 'valid.jwt.token';
const ISBN_A = '9789584271136';
const ISBN_B = '9780306406157';
const ISBN_C = '9789584200105';

type Answer = 'error' | 'hang' | unknown;

function googleVolume(isbn13: string | null, title: string, overrides: Record<string, unknown> = {}) {
  return {
    volumeInfo: {
      title,
      authors: ['Gabriel García Márquez'],
      publisher: 'Sudamericana',
      publishedDate: '1967',
      language: 'es',
      ...(isbn13 ? { industryIdentifiers: [{ type: 'ISBN_13', identifier: isbn13 }] } : {}),
      ...overrides,
    },
  };
}

function openLibraryDoc(isbns: string[], title: string, overrides: Record<string, unknown> = {}) {
  return {
    title,
    author_name: ['Gabriel García Márquez'],
    isbn: isbns,
    publisher: ['Editorial Sudamericana'],
    first_publish_year: 1967,
    number_of_pages_median: 471,
    cover_i: 12345,
    language: ['spa'],
    ...overrides,
  };
}

interface Fake {
  deps: HandlerDeps;
  requests: URL[];
  catalogQueries: { userId: string; query: string }[];
  logs: { event: string; detail?: Record<string, string | number> }[];
}

/** `google` / `openlibrary`: a JSON body, 'error' (HTTP 500) or 'hang'. `catalog`: rows, 'error' or 'hang'. */
function fake(options: { google?: Answer; openlibrary?: Answer; catalog?: CatalogSearchBook[] | 'error' | 'hang' } = {}): Fake {
  const google = options.google ?? { totalItems: 0 };
  const openlibrary = options.openlibrary ?? { docs: [] };
  const catalog = options.catalog ?? [];
  const requests: URL[] = [];
  const catalogQueries: Fake['catalogQueries'] = [];
  const logs: Fake['logs'] = [];
  const fetchFake: typeof fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    requests.push(url);
    const answer = url.hostname === 'www.googleapis.com' ? google : openlibrary;
    if (answer === 'hang') {
      return new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    }
    if (answer === 'error') return Promise.resolve(new Response('boom', { status: 500 }));
    return Promise.resolve(new Response(JSON.stringify(answer), { headers: { 'Content-Type': 'application/json' } }));
  };
  const deps: HandlerDeps = {
    verifyUser: (jwt) => Promise.resolve(jwt === VALID_JWT ? USER_ID : null),
    findBook: () => Promise.reject(new Error('not in text mode')),
    storeBook: () => Promise.reject(new Error('never stores in text mode')),
    searchCatalog: (userId, query) => {
      catalogQueries.push({ userId, query });
      if (catalog === 'error') return Promise.reject(new Error('rpc failed'));
      if (catalog === 'hang') return new Promise(() => {});
      return Promise.resolve(catalog);
    },
    fetch: fetchFake,
    googleApiKey: 'google-key',
    sourceTimeoutMs: 50,
    log: (event, detail) => logs.push({ event, detail }),
  };
  return { deps, requests, catalogQueries, logs };
}

function request(body: unknown, auth: string | null = `Bearer ${VALID_JWT}`): Request {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (auth) headers.set('Authorization', auth);
  return new Request('http://localhost/catalog-lookup', { method: 'POST', headers, body: JSON.stringify(body) });
}

function catalogBook(isbn13: string | null, title: string, overrides: Partial<CatalogSearchBook> = {}): CatalogSearchBook {
  return {
    bookId: isbn13 ? bookIdFromIsbn13(isbn13) : '0191f0a0-0000-7000-8000-000000000001',
    isbn13,
    title,
    subtitle: null,
    authors: ['Ana Pérez'],
    publisher: null,
    publishedYear: null,
    pageCount: null,
    coverUrl: null,
    language: null,
    ...overrides,
  };
}

Deno.test('cleanQuery: collapses spaces and accepts 2 to 200 characters', () => {
  assert.equal(cleanQuery('  Cien   años  '), 'Cien años');
  assert.equal(cleanQuery('ab'), 'ab');
  assert.equal(cleanQuery('a'), null);
  assert.equal(cleanQuery('   '), null);
  assert.equal(cleanQuery('x'.repeat(200)), 'x'.repeat(200));
  assert.equal(cleanQuery('x'.repeat(201)), null);
  // Characters, not UTF-16 units: two emojis are two characters.
  assert.equal(cleanQuery('📚📚'), '📚📚');
  assert.equal(cleanQuery(42), null);
});

Deno.test('text: invalid query → 400 invalid_query, nothing asked', async () => {
  for (const query of ['a', '  ', 'x'.repeat(201), 7, null]) {
    const f = fake();
    const response = await createHandler(f.deps)(request({ query }));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'invalid_query' });
    assert.deepEqual(f.requests, []);
    assert.deepEqual(f.catalogQueries, []);
  }
});

Deno.test('text: without a valid JWT → 401, nothing asked', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(request({ query: 'cien años' }, null));
  assert.equal(response.status, 401);
  assert.deepEqual(f.requests, []);
  assert.deepEqual(f.catalogQueries, []);
});

Deno.test('text: asks the Catálogo, Google (key, CO, 20) and Open Library (search.json, fields, 20)', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(request({ query: '  Cien   años ' }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { results: [], sources: ['catalog', 'google', 'openlibrary'] });
  assert.deepEqual(f.catalogQueries, [{ userId: USER_ID, query: 'Cien años' }]);
  const google = f.requests.find((url) => url.hostname === 'www.googleapis.com');
  assert.ok(google);
  assert.equal(google.searchParams.get('q'), 'Cien años');
  assert.equal(google.searchParams.get('country'), 'CO');
  assert.equal(google.searchParams.get('maxResults'), '20');
  assert.equal(google.searchParams.get('key'), 'google-key');
  const openLibrary = f.requests.find((url) => url.hostname === 'openlibrary.org');
  assert.ok(openLibrary);
  assert.equal(openLibrary.pathname, '/search.json');
  assert.equal(openLibrary.searchParams.get('q'), 'Cien años');
  assert.equal(openLibrary.searchParams.get('limit'), '20');
  assert.match(openLibrary.searchParams.get('fields') ?? '', /isbn/);
  // The text is never logged.
  assert.ok(!JSON.stringify(f.logs).includes('Cien'));
  assert.equal(f.logs.at(-1)?.event, 'searched');
  assert.equal(f.logs.at(-1)?.detail?.result_count, 0);
});

Deno.test('text: merges without repeated ISBNs (Catálogo > Google > Open Library), interleaved', async () => {
  const f = fake({
    catalog: [catalogBook(ISBN_A, 'Cien años de soledad'), catalogBook(null, 'Cien cartas sin ISBN')],
    google: {
      items: [
        googleVolume(ISBN_A, 'Cien años de soledad (Google)', {
          imageLinks: { thumbnail: 'http://books.google.com/cover-a.jpg' },
        }),
        googleVolume(ISBN_B, 'Cien años de soledad (edición conmemorativa)'),
        googleVolume(null, 'Sin ISBN en Google'),
      ],
    },
    openlibrary: {
      docs: [
        openLibraryDoc(['0306406152'], 'Cien años de soledad (OL)'),
        openLibraryDoc(['not-an-isbn', ISBN_C], 'Cien años en Open Library'),
        openLibraryDoc([], 'Sin ISBN en Open Library'),
      ],
    },
  });
  const response = await createHandler(f.deps)(request({ query: 'cien años' }));
  assert.equal(response.status, 200);
  const body = (await response.json()) as { results: SearchCandidate[]; sources: string[] };
  assert.deepEqual(
    body.results.map((result) => [result.source, result.isbn13, result.title]),
    [
      ['catalog', ISBN_A, 'Cien años de soledad'],
      ['google', ISBN_B, 'Cien años de soledad (edición conmemorativa)'],
      ['openlibrary', ISBN_C, 'Cien años en Open Library'],
      ['catalog', null, 'Cien cartas sin ISBN'],
    ],
  );
  // The Catálogo's candidate keeps its id and its own data exactly (it is what gets saved).
  assert.equal(body.results[0].bookId, bookIdFromIsbn13(ISBN_A));
  assert.equal(body.results[0].coverUrl, null);
  assert.equal(body.results[0].publisher, null);
  assert.deepEqual(body.results[0].authors, ['Ana Pérez']);
  // Google's candidate takes Open Library's pages and cover (ISBN-10 0306406152 = ISBN_B).
  assert.equal(body.results[1].pageCount, 471);
  assert.equal(body.results[1].coverUrl, 'https://covers.openlibrary.org/b/id/12345-M.jpg');
  assert.equal(body.results[1].bookId, undefined);
  // Open Library's MARC language → ISO 639-1.
  assert.equal(body.results[2].language, 'es');
  assert.deepEqual(body.sources, ['catalog', 'google', 'openlibrary']);
});

Deno.test('text: an empty or null isbn with a valid query is a text search', async () => {
  for (const isbn of [null, '', '  ']) {
    const f = fake();
    const response = await createHandler(f.deps)(request({ isbn, query: 'cien años' }));
    assert.equal(response.status, 200);
    assert.deepEqual(f.catalogQueries, [{ userId: USER_ID, query: 'cien años' }]);
  }
});

Deno.test('text: external answers are reused for 60 s per text (the Catálogo is always asked)', async () => {
  let clock = 1_000;
  const f = fake({ google: { items: [googleVolume(ISBN_B, 'Cien')] } });
  f.deps.now = () => clock;
  const handler = createHandler(f.deps);
  const external = () => f.requests.length;
  await handler(request({ query: 'Cien años' }));
  assert.equal(external(), 2);
  clock += 59_000;
  const again = await (await handler(request({ query: 'cien  AÑOS' }))).json();
  assert.equal(external(), 2);
  assert.equal(again.results.length, 1);
  assert.equal(f.catalogQueries.length, 2);
  clock += 2_000;
  await handler(request({ query: 'Cien años' }));
  assert.equal(external(), 4);
});

Deno.test('text: a failed source is not cached', async () => {
  const f = fake({ google: 'error' });
  const handler = createHandler(f.deps);
  await handler(request({ query: 'cien' }));
  await handler(request({ query: 'cien' }));
  assert.equal(f.requests.filter((url) => url.hostname === 'www.googleapis.com').length, 2);
});

Deno.test('text: the Catálogo search gets an AbortSignal that fires on its time limit', async () => {
  const f = fake();
  let seen: AbortSignal | null = null;
  f.deps.searchCatalog = (_userId, _query, signal) => {
    seen = signal;
    return new Promise(() => {});
  };
  await createHandler(f.deps)(request({ query: 'cien' }));
  assert.ok(seen);
  assert.equal((seen as AbortSignal).aborted, true);
});

Deno.test('text: a failing or slow source → results of the others', async () => {
  const f = fake({
    catalog: 'hang',
    google: 'error',
    openlibrary: { docs: [openLibraryDoc([ISBN_C], 'Solo Open Library')] },
  });
  const response = await createHandler(f.deps)(request({ query: 'solo' }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.sources, ['openlibrary']);
  assert.equal(body.results.length, 1);
  assert.equal(body.results[0].source, 'openlibrary');
  assert.ok(f.logs.some((log) => log.event === 'source_failed' && log.detail?.source === 'catalog' && log.detail?.reason === 'timeout'));
  assert.ok(f.logs.some((log) => log.event === 'source_failed' && log.detail?.source === 'google' && log.detail?.reason === 'error'));
});

Deno.test('text: every source fails → 502 sources_unavailable', async () => {
  const f = fake({ catalog: 'error', google: 'hang', openlibrary: 'error' });
  const response = await createHandler(f.deps)(request({ query: 'cien años' }));
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: 'sources_unavailable' });
});

Deno.test('text: nothing found anywhere → 200 with no results', async () => {
  const f = fake({ google: { items: [googleVolume(null, 'Sin ISBN')] } });
  const response = await createHandler(f.deps)(request({ query: 'nada' }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.results, []);
});

Deno.test('text: at most 20 results', async () => {
  const items = Array.from({ length: 20 }, (_, i) => {
    // Valid ISBN-13 with prefix 979-10 and a computed check digit.
    const base = `97910${String(i).padStart(7, '0')}`;
    const sum = [...base].reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);
    return googleVolume(`${base}${(10 - (sum % 10)) % 10}`, `Libro ${i}`);
  });
  const f = fake({
    catalog: [catalogBook(ISBN_A, 'Del Catálogo')],
    google: { items },
    openlibrary: { docs: [openLibraryDoc([ISBN_C], 'De Open Library')] },
  });
  const body = await (await createHandler(f.deps)(request({ query: 'libro' }))).json();
  assert.equal(body.results.length, 20);
  assert.equal(body.results[0].source, 'catalog');
});

Deno.test('text: an ISBN in the body keeps the ISBN mode (the query is ignored)', async () => {
  const f = fake();
  f.deps.findBook = () => Promise.resolve(null);
  const response = await createHandler(f.deps)(request({ isbn: 'nope', query: 'cien años' }));
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'invalid_isbn' });
});

Deno.test('searchGoogle: prefers ISBN_13, converts ISBN_10, drops volumes without a valid ISBN', async () => {
  const body = {
    items: [
      googleVolume(null, 'Con ISBN-10', { industryIdentifiers: [{ type: 'ISBN_10', identifier: '0306406152' }] }),
      googleVolume(null, 'Ambos', {
        industryIdentifiers: [
          { type: 'ISBN_10', identifier: '958427113X' },
          { type: 'ISBN_13', identifier: ISBN_A },
        ],
      }),
      googleVolume(null, 'Otro identificador', { industryIdentifiers: [{ type: 'OTHER', identifier: 'UOM:123' }] }),
      googleVolume(ISBN_C, '   '),
    ],
  };
  const fetchFake: typeof fetch = () => Promise.resolve(new Response(JSON.stringify(body)));
  const results = await searchGoogle('x', { fetch: fetchFake, signal: new AbortController().signal });
  assert.deepEqual(results.map((r) => [r.isbn13, r.title]), [
    [ISBN_B, 'Con ISBN-10'],
    [ISBN_A, 'Ambos'],
  ]);
});

Deno.test('searchOpenLibrary: first valid ISBN-13, else ISBN-10; https cover from cover_i', async () => {
  const body = {
    docs: [
      openLibraryDoc(['0306406152', ISBN_C], 'Prefiere 13'),
      openLibraryDoc(['958427113X'], 'Solo 10', { cover_i: undefined, language: undefined }),
    ],
  };
  const fetchFake: typeof fetch = () => Promise.resolve(new Response(JSON.stringify(body)));
  const results = await searchOpenLibrary('x', { fetch: fetchFake, signal: new AbortController().signal });
  assert.deepEqual(results.map((r) => [r.isbn13, r.title, r.coverUrl, r.language]), [
    [ISBN_C, 'Prefiere 13', 'https://covers.openlibrary.org/b/id/12345-M.jpg', 'es'],
    [ISBN_A, 'Solo 10', null, null],
  ]);
});

Deno.test('mergeSearchResults: never merges Libros without ISBN, keeps order within a source', () => {
  const candidate = (source: SearchCandidate['source'], isbn13: string | null, title: string): SearchCandidate => ({
    isbn13,
    title,
    subtitle: null,
    authors: [],
    publisher: null,
    publishedYear: null,
    pageCount: null,
    coverUrl: null,
    language: null,
    source,
  });
  const merged = mergeSearchResults([
    [candidate('openlibrary', ISBN_A, 'OL A'), candidate('openlibrary', ISBN_B, 'OL B')],
    [candidate('google', ISBN_B, 'G B')],
    [candidate('catalog', null, 'C 1'), candidate('catalog', null, 'C 2')],
  ]);
  assert.deepEqual(merged.map((c) => c.title), ['C 1', 'G B', 'OL A', 'C 2']);
});

Deno.test('mergeSearchResults: at most 10 of the Catálogo, so external results always appear', () => {
  const candidate = (source: SearchCandidate['source'], title: string): SearchCandidate => ({
    isbn13: null,
    title,
    subtitle: null,
    authors: [],
    publisher: null,
    publishedYear: null,
    pageCount: null,
    coverUrl: null,
    language: null,
    source,
  });
  const merged = mergeSearchResults([
    Array.from({ length: 20 }, (_, i) => candidate('catalog', `C ${i}`)),
    Array.from({ length: 20 }, (_, i) => candidate('google', `G ${i}`)),
  ]);
  assert.equal(merged.length, 20);
  assert.equal(merged.filter((c) => c.source === 'catalog').length, 10);
  assert.deepEqual(merged.slice(0, 4).map((c) => c.title), ['C 0', 'G 0', 'C 1', 'G 1']);
});
