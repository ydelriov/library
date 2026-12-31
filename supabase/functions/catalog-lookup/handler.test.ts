import assert from 'node:assert/strict';

import type { ExternalBookRow } from '../_shared/catalog-store-rpc.ts';
import { authorIdFromName, bookIdFromIsbn13 } from '../_shared/ids.ts';
import { createHandler, type HandlerDeps, type StoredBook } from './handler.ts';
import { httpsCover, openLibraryLanguage, yearOf } from './sources.ts';

const USER_ID = '11111111-1111-1111-1111-111111111111';
const OTHER_ID = '22222222-2222-2222-2222-222222222222';
const VALID_JWT = 'valid.jwt.token';
const ISBN = '9789584271136';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization' };

type Answer = 'missing' | 'error' | 'hang' | unknown;

function googleBody(isbn13 = ISBN, overrides: Record<string, unknown> = {}) {
  return {
    totalItems: 1,
    items: [
      {
        volumeInfo: {
          title: '  Lo que no   tiene nombre ',
          authors: ['Piedad Bonnett', 'piedad  BONNETT'],
          publisher: 'Alfaguara',
          publishedDate: '2013-03-01',
          pageCount: 136,
          language: 'es',
          industryIdentifiers: [
            { type: 'ISBN_10', identifier: '958427113X' },
            { type: 'ISBN_13', identifier: isbn13 },
          ],
          imageLinks: {
            thumbnail: 'http://books.google.com/books/content?id=abc&printsec=frontcover&img=1&zoom=1&edge=curl',
          },
          ...overrides,
        },
      },
    ],
  };
}

function openLibraryBody(isbn13 = ISBN, overrides: Record<string, unknown> = {}) {
  return {
    [`ISBN:${isbn13}`]: {
      title: 'Lo que no tiene nombre',
      authors: [{ name: 'Piedad Bonnett' }],
      publishers: [{ name: 'Alfaguara' }],
      publish_date: '2013',
      number_of_pages: 140,
      cover: { medium: 'https://covers.openlibrary.org/b/id/1-M.jpg' },
      ...overrides,
    },
  };
}

interface Fake {
  deps: HandlerDeps;
  stored: ExternalBookRow[];
  found: string[];
  requests: URL[];
  logs: { event: string; detail?: Record<string, string | number> }[];
}

/**
 * Fake Supabase and sources. `google` / `openlibrary`: a JSON body, 'missing' (empty answer),
 * 'error' (HTTP 500) or 'hang' (never answers until aborted). `cache`: the row `findBook` returns.
 */
function fake(
  options: { google?: Answer; openlibrary?: Answer; cache?: StoredBook | null } = {},
  overrides: Partial<HandlerDeps> = {},
): Fake {
  const google = options.google ?? googleBody();
  const openlibrary = options.openlibrary ?? 'missing';
  const stored: ExternalBookRow[] = [];
  const found: string[] = [];
  const requests: URL[] = [];
  const logs: Fake['logs'] = [];
  let table: StoredBook | null = options.cache ?? null;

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
    const body =
      answer === 'missing' ? (url.hostname === 'www.googleapis.com' ? { totalItems: 0 } : {}) : answer;
    return Promise.resolve(
      new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }),
    );
  };

  const deps: HandlerDeps = {
    verifyUser: (jwt) => Promise.resolve(jwt === VALID_JWT ? USER_ID : null),
    findBook: (isbn13) => {
      found.push(isbn13);
      return Promise.resolve(table && table.book.isbn13 === isbn13 ? table : null);
    },
    storeBook: (row) => {
      stored.push(row);
      // Like the SQL: the first row with this ISBN stays, unless it is pending (and not deleted):
      // then it is approved with the external data, keeping its id and creator.
      const approvable = table?.moderationStatus === 'pending' && !table.deletedAt;
      if (!table || table.book.isbn13 !== row.isbn13 || approvable) {
        const createdBy = approvable && table ? table.createdBy : null;
        table = {
          book: {
            id: row.id,
            isbn13: row.isbn13,
            title: row.title,
            subtitle: row.subtitle,
            authors: row.authors.map((author) => author.name),
            publisher: row.publisher,
            publishedYear: row.publishedYear,
            pageCount: row.pageCount,
            coverUrl: row.coverUrl,
            language: row.language,
          },
          moderationStatus: 'approved',
          createdBy,
          deletedAt: null,
        };
      }
      return Promise.resolve(table);
    },
    searchCatalog: () => Promise.resolve([]),
    fetch: fetchFake,
    sourceTimeoutMs: 50,
    corsHeaders: CORS,
    log: (event, detail) => logs.push({ event, detail }),
    ...overrides,
  };
  return { deps, stored, found, requests, logs };
}

function request(options: { auth?: string | null; body?: unknown; method?: string } = {}): Request {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  const auth = options.auth === undefined ? `Bearer ${VALID_JWT}` : options.auth;
  if (auth) headers.set('Authorization', auth);
  const method = options.method ?? 'POST';
  const body =
    method === 'GET' || method === 'OPTIONS'
      ? undefined
      : typeof options.body === 'string'
        ? options.body
        : JSON.stringify(options.body ?? { isbn: ISBN });
  return new Request('http://localhost/catalog-lookup', { method, headers, body });
}

function cachedBook(overrides: Partial<StoredBook> = {}): StoredBook {
  return {
    book: {
      id: bookIdFromIsbn13(ISBN),
      isbn13: ISBN,
      title: 'En el Catálogo',
      subtitle: null,
      authors: ['Piedad Bonnett'],
      publisher: null,
      publishedYear: null,
      pageCount: null,
      coverUrl: null,
      language: null,
    },
    moderationStatus: 'approved',
    createdBy: null,
    deletedAt: null,
    ...overrides,
  };
}

Deno.test('cache: a Libro already in books is returned without calling any source', async () => {
  const f = fake({ cache: cachedBook() });
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
  const body = await response.json();
  assert.equal(body.source, 'cache');
  assert.equal(body.book.title, 'En el Catálogo');
  assert.deepEqual(f.requests, []);
  assert.deepEqual(f.stored, []);
});

Deno.test('new ISBN found in Google: stored once with its authors and returned', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.source, 'google');
  assert.deepEqual(body.book, {
    id: bookIdFromIsbn13(ISBN),
    isbn13: ISBN,
    title: 'Lo que no tiene nombre',
    subtitle: null,
    // A repeated author (other case and spaces) is dropped.
    authors: ['Piedad Bonnett'],
    publisher: 'Alfaguara',
    publishedYear: 2013,
    pageCount: 136,
    // http → https, and Google's page curl removed.
    coverUrl: 'https://books.google.com/books/content?id=abc&printsec=frontcover&img=1&zoom=1',
    language: 'es',
  });
  assert.equal(f.stored.length, 1);
  assert.deepEqual(f.stored[0].authors, [{ id: authorIdFromName('Piedad Bonnett'), name: 'Piedad Bonnett' }]);

  // The second lookup comes from the Catálogo.
  const again = await createHandler(f.deps)(request());
  assert.equal((await again.json()).source, 'cache');
  assert.equal(f.stored.length, 1);
});

Deno.test('asks Google and Open Library in parallel; Google data first, gaps from Open Library', async () => {
  const f = fake({
    google: googleBody(ISBN, { imageLinks: undefined, pageCount: undefined }),
    openlibrary: openLibraryBody(),
  });
  const body = await (await createHandler(f.deps)(request())).json();
  assert.equal(body.source, 'google');
  assert.equal(body.book.coverUrl, 'https://covers.openlibrary.org/b/id/1-M.jpg');
  assert.equal(body.book.pageCount, 140);
  assert.equal(body.book.title, 'Lo que no tiene nombre');
  assert.deepEqual(f.requests.map((url) => url.hostname).sort(), ['openlibrary.org', 'www.googleapis.com']);
});

Deno.test('Google does not know it: Open Library answers (source openlibrary)', async () => {
  const f = fake({ google: 'missing', openlibrary: openLibraryBody() });
  const body = await (await createHandler(f.deps)(request())).json();
  assert.equal(body.source, 'openlibrary');
  assert.equal(body.book.publisher, 'Alfaguara');
  assert.equal(f.stored.length, 1);
});

Deno.test('Google fails: Open Library is used', async () => {
  const f = fake({ google: 'error', openlibrary: openLibraryBody() });
  const body = await (await createHandler(f.deps)(request())).json();
  assert.equal(body.source, 'openlibrary');
  assert.ok(f.logs.some((log) => log.event === 'source_failed' && log.detail?.source === 'google'));
});

Deno.test('Google takes too long: it is abandoned and Open Library is used', async () => {
  const f = fake({ google: 'hang', openlibrary: openLibraryBody() });
  const started = Date.now();
  const body = await (await createHandler(f.deps)(request())).json();
  assert.equal(body.source, 'openlibrary');
  assert.ok(Date.now() - started < 1000);
  assert.ok(f.logs.some((log) => log.event === 'source_failed' && log.detail?.reason === 'timeout'));
});

Deno.test('a Google volume with another ISBN is not taken as this Libro', async () => {
  const f = fake({
    google: googleBody(ISBN, {
      industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780306406157' }],
    }),
    openlibrary: 'missing',
  });
  const body = await (await createHandler(f.deps)(request())).json();
  assert.equal(body.code, 'catalog_not_found');
});

Deno.test('ISBN-10 with hyphens or spaces is normalized to ISBN-13 before anything', async () => {
  const f = fake({ cache: cachedBook() });
  const response = await createHandler(f.deps)(request({ body: { isbn: ' 958-42-7113-x ' } }));
  assert.equal(response.status, 200);
  assert.deepEqual(f.found, [ISBN]);
  assert.equal((await response.json()).source, 'cache');
});

Deno.test('not found anywhere: stable code, nothing stored', async () => {
  const f = fake({ google: 'missing', openlibrary: 'missing' });
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { book: null, source: 'none', code: 'catalog_not_found' });
  assert.deepEqual(f.stored, []);
});

Deno.test('one source fails and the other does not know it: 502, the failed one may know it', async () => {
  for (const [google, openlibrary] of [
    ['missing', 'error'],
    ['hang', 'missing'],
  ] as const) {
    const f = fake({ google, openlibrary });
    const response = await createHandler(f.deps)(request());
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: 'sources_unavailable' });
  }
});

Deno.test('a removed (soft-deleted) Libro answers not found without asking any source', async () => {
  const f = fake({ cache: cachedBook({ deletedAt: '2026-12-31T10:00:00Z' }) });
  const response = await createHandler(f.deps)(request());
  assert.deepEqual(await response.json(), { book: null, source: 'none', code: 'catalog_not_found' });
  assert.deepEqual(f.requests, []);
  assert.deepEqual(f.stored, []);
});

Deno.test('a row the SQL keeps hidden (rejected) is never returned: not found', async () => {
  const rejected = cachedBook({ moderationStatus: 'rejected', createdBy: OTHER_ID });
  const f = fake({ cache: rejected }, { storeBook: () => Promise.resolve(rejected) });
  const body = await (await createHandler(f.deps)(request())).json();
  assert.equal(body.code, 'catalog_not_found');
});

Deno.test('every source fails: 502, so the app offers to retry', async () => {
  const f = fake({ google: 'error', openlibrary: 'hang' });
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: 'sources_unavailable' });
  assert.deepEqual(f.stored, []);
});

Deno.test('two lookups at once: the second gets the Libro the first stored', async () => {
  const f = fake();
  const handler = createHandler(f.deps);
  const [a, b] = await Promise.all([handler(request()), handler(request())]);
  const [bodyA, bodyB] = [await a.json(), await b.json()];
  assert.equal(bodyA.book.id, bodyB.book.id);
  assert.equal(bodyA.book.id, bookIdFromIsbn13(ISBN));
});

Deno.test('a race returns the stored row, not the one this request built', async () => {
  const winner = cachedBook({ book: { ...cachedBook().book, title: 'Guardado primero' } });
  const f = fake({}, { storeBook: () => Promise.resolve(winner) });
  const body = await (await createHandler(f.deps)(request())).json();
  assert.equal(body.book.title, 'Guardado primero');
  assert.equal(body.source, 'google');
});

Deno.test('another Reader’s pending Libro is approved with the external data, same id', async () => {
  const hidden = cachedBook({
    book: { ...cachedBook().book, title: 'Pendiente ajeno' },
    moderationStatus: 'pending',
    createdBy: OTHER_ID,
  });
  const f = fake({ cache: hidden });
  const handler = createHandler(f.deps);
  const body = await (await handler(request())).json();
  assert.equal(body.source, 'google');
  assert.equal(body.book.id, hidden.book.id);
  assert.equal(body.book.title, 'Lo que no tiene nombre');
  assert.equal(JSON.stringify(body).includes('Pendiente ajeno'), false);
  // Later lookups come from the Catálogo.
  assert.equal((await (await handler(request())).json()).source, 'cache');
});

Deno.test('another Reader’s pending Libro that no source knows: not found, nothing of it revealed (2.9)', async () => {
  const hidden = cachedBook({
    book: { ...cachedBook().book, title: 'Pendiente ajeno', authors: ['Autora secreta'] },
    moderationStatus: 'pending',
    createdBy: OTHER_ID,
  });
  const f = fake({ cache: hidden, google: 'missing', openlibrary: 'missing' });
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body, { book: null, source: 'none', code: 'catalog_not_found' });
  assert.deepEqual(f.stored, []);
  assert.equal(JSON.stringify(body).includes('Pendiente ajeno'), false);
});

Deno.test('a Google volume without identifiers yields its title and authors to Open Library', async () => {
  const f = fake({
    google: googleBody(ISBN, { industryIdentifiers: undefined, title: 'Otro libro', authors: ['Otra autora'] }),
    openlibrary: openLibraryBody(ISBN, { languages: [{ key: '/languages/spa' }] }),
  });
  const body = await (await createHandler(f.deps)(request())).json();
  assert.equal(body.book.title, 'Lo que no tiene nombre');
  assert.deepEqual(body.book.authors, ['Piedad Bonnett']);
  // The rest still comes from Google first.
  assert.equal(body.book.pageCount, 136);
  assert.equal('approximate' in body.book, false);
  assert.equal('approximate' in f.stored[0], false);
});

Deno.test('takes the language from Open Library when Google does not answer', async () => {
  const f = fake({
    google: 'missing',
    openlibrary: openLibraryBody(ISBN, { languages: [{ key: '/languages/spa' }] }),
  });
  const body = await (await createHandler(f.deps)(request())).json();
  assert.equal(body.book.language, 'es');
});

Deno.test('caps long titles by code points, never splitting an emoji', async () => {
  const title = `${'a'.repeat(999)}\u{1F600}\u{1F600}`;
  const f = fake({ google: googleBody(ISBN, { title }) });
  const body = await (await createHandler(f.deps)(request())).json();
  assert.equal(body.book.title, `${'a'.repeat(999)}\u{1F600}`);
  assert.equal(Array.from(body.book.title).length, 1000);
  assert.equal(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(body.book.title), false);
});

Deno.test('the Reader’s own pending Libro comes from the cache', async () => {
  const own = cachedBook({ moderationStatus: 'pending', createdBy: USER_ID });
  const f = fake({ cache: own });
  const body = await (await createHandler(f.deps)(request())).json();
  assert.equal(body.source, 'cache');
  assert.deepEqual(f.requests, []);
});

Deno.test('sends the Google Books key only when it exists, and always the country', async () => {
  const without = fake();
  await createHandler(without.deps)(request());
  const google = without.requests.find((url) => url.hostname === 'www.googleapis.com');
  assert.equal(google?.searchParams.get('q'), `isbn:${ISBN}`);
  assert.equal(google?.searchParams.get('country'), 'CO');
  assert.equal(google?.searchParams.has('key'), false);

  const withKey = fake({}, { googleApiKey: 'google-key' });
  await createHandler(withKey.deps)(request());
  const keyed = withKey.requests.find((url) => url.hostname === 'www.googleapis.com');
  assert.equal(keyed?.searchParams.get('key'), 'google-key');
});

Deno.test('500 when books cannot be read, nothing asked outside', async () => {
  const f = fake({}, { findBook: () => Promise.reject(new Error('db down')) });
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: 'lookup_failed' });
  assert.deepEqual(f.requests, []);
});

Deno.test('500 when the Libro cannot be stored', async () => {
  const f = fake({}, { storeBook: () => Promise.reject(new Error('db down')) });
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: 'save_failed' });
});

Deno.test('answers the CORS preflight without authentication', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(request({ method: 'OPTIONS', auth: null }));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('Access-Control-Allow-Headers'), 'authorization');
});

Deno.test('405 for another method', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(request({ method: 'GET' }));
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('Allow'), 'POST, OPTIONS');
});

for (const [name, auth] of [
  ['without Authorization header', null],
  ['with an invalid token', 'Bearer forged.jwt'],
  ['with a malformed header', 'Basic abc'],
] as const) {
  Deno.test(`401 ${name}: nothing read, asked or stored`, async () => {
    const f = fake();
    const response = await createHandler(f.deps)(request({ auth }));
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: 'unauthorized' });
    assert.deepEqual(f.found, []);
    assert.deepEqual(f.requests, []);
    assert.deepEqual(f.stored, []);
  });
}

Deno.test('401 when verifying the token throws', async () => {
  const f = fake({}, { verifyUser: () => Promise.reject(new Error('auth down')) });
  assert.equal((await createHandler(f.deps)(request())).status, 401);
});

for (const [name, body, reason] of [
  ['invalid JSON', '{', 'invalid_json'],
  ['a JSON that is not an object', '"9789584271136"', 'invalid_json'],
  ['no isbn', {}, 'invalid_isbn'],
  ['a wrong check digit', { isbn: '9789584271137' }, 'invalid_isbn'],
  ['a number instead of text', { isbn: 9789584271136 }, 'invalid_isbn'],
] as const) {
  Deno.test(`400 with ${name}`, async () => {
    const f = fake();
    const response = await createHandler(f.deps)(request({ body }));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: reason });
    assert.deepEqual(f.requests, []);
  });
}

Deno.test('logs codes and durations only: never the ISBN, title, token or user id', async () => {
  const f = fake({ google: 'missing', openlibrary: openLibraryBody() });
  await createHandler(f.deps)(request());
  await createHandler(f.deps)(request({ auth: null }));
  const logged = JSON.stringify(f.logs);
  for (const secret of [ISBN, 'Lo que no tiene nombre', VALID_JWT, USER_ID, 'Piedad']) {
    assert.equal(logged.includes(secret), false, `log contains ${secret}`);
  }
  assert.ok(f.logs.some((log) => log.event === 'found' && log.detail?.source === 'openlibrary'));
});

Deno.test('httpsCover upgrades http and drops what is not a web image URL', () => {
  assert.equal(httpsCover('http://example.com/c.jpg'), 'https://example.com/c.jpg');
  assert.equal(httpsCover('https://example.com/c.jpg'), 'https://example.com/c.jpg');
  for (const value of ['data:image/png;base64,AAAA', 'ftp://example.com/c.jpg', 'no es url', '', null]) {
    assert.equal(httpsCover(value), null);
  }
});

Deno.test('yearOf reads the year of the usual date shapes', () => {
  assert.equal(yearOf('2013-03-01'), 2013);
  assert.equal(yearOf('May 2004'), 2004);
  assert.equal(yearOf('c1967'), 1967);
  assert.equal(yearOf(1985), 1985);
  assert.equal(yearOf('12345'), null);
  assert.equal(yearOf('0999'), null);
  assert.equal(yearOf(undefined), null);
});

Deno.test('openLibraryLanguage maps MARC codes and keeps unknown three-letter ones', () => {
  assert.equal(openLibraryLanguage([{ key: '/languages/spa' }]), 'es');
  assert.equal(openLibraryLanguage([{ key: '/languages/eng' }, { key: '/languages/spa' }]), 'en');
  assert.equal(openLibraryLanguage([{ key: '/languages/quz' }]), 'quz');
  assert.equal(openLibraryLanguage([{ key: 'spa' }]), null);
  assert.equal(openLibraryLanguage(undefined), null);
});
