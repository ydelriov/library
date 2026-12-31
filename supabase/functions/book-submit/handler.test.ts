import assert from 'node:assert/strict';

import type { CommunityBookRow, CommunitySubmitAnswer, SubmittedBookRow } from '../_shared/community-submit-rpc.ts';
import { coverObjectUrl } from '../_shared/covers.ts';
import { authorIdFromName, bookIdFromIsbn13, newBookId } from '../_shared/ids.ts';
import { createHandler, type HandlerDeps } from './handler.ts';

const USER_ID = '11111111-1111-1111-1111-111111111111';
const OTHER_ID = '22222222-2222-2222-2222-222222222222';
const VALID_JWT = 'valid.jwt.token';
const ISBN = '9786287641013';
const BOOK_ID = bookIdFromIsbn13(ISBN);
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization' };
const SUPABASE_URL = 'https://project.supabase.co';

interface Fake {
  deps: HandlerDeps;
  calls: { userId: string; book: CommunityBookRow }[];
  table: Map<string, SubmittedBookRow>;
  logs: { event: string; detail?: Record<string, string | number> }[];
}

function row(overrides: Partial<SubmittedBookRow> = {}): SubmittedBookRow {
  return {
    id: BOOK_ID,
    isbn13: ISBN,
    title: 'En el Catálogo',
    subtitle: null,
    publisher: null,
    published_year: null,
    page_count: null,
    cover_url: null,
    language: null,
    moderation_status: 'approved',
    created_by: null,
    authors: ['Alguien'],
    ...overrides,
  };
}

/** Fake Supabase: `books` as a map, with the SQL function's rules (see the migration). */
function fake(existing: SubmittedBookRow[] = [], overrides: Partial<HandlerDeps> = {}): Fake {
  const table = new Map(existing.map((book) => [book.id, book]));
  const calls: Fake['calls'] = [];
  const logs: Fake['logs'] = [];
  const deps: HandlerDeps = {
    verifyUser: (jwt) => Promise.resolve(jwt === VALID_JWT ? USER_ID : null),
    submitBook(userId, book): Promise<CommunitySubmitAnswer> {
      calls.push({ userId, book });
      const found = [...table.values()].find((item) => (book.isbn13 && item.isbn13 === book.isbn13) || item.id === book.id);
      if (!found) {
        const stored = row({
          id: book.id,
          isbn13: book.isbn13,
          title: book.title,
          publisher: book.publisher,
          published_year: book.publishedYear,
          page_count: book.pageCount,
          cover_url: book.coverUrl,
          moderation_status: 'pending',
          created_by: userId,
          authors: book.authors.map((author) => author.name),
        });
        table.set(book.id, stored);
        return Promise.resolve({ status: 'stored', book: stored });
      }
      if (!book.isbn13 && found.created_by !== userId) return Promise.resolve({ status: 'id_taken' });
      if (found.moderation_status !== 'approved' && found.created_by !== userId) {
        return Promise.resolve({ status: found.moderation_status === 'pending' ? 'in_review' : 'hidden' });
      }
      return Promise.resolve({ status: 'stored', book: found });
    },
    coverUrlFor: (bookId) => coverObjectUrl(SUPABASE_URL, bookId),
    corsHeaders: CORS,
    log: (event, detail) => logs.push({ event, detail }),
    ...overrides,
  };
  return { deps, calls, table, logs };
}

function body(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: BOOK_ID,
    isbn: ISBN,
    title: '  Cartas   a un joven ',
    authors: ['Ana  Pérez', 'ana pérez', 'Luis Gómez'],
    publisher: 'Editorial Local',
    pageCount: 210,
    hasCover: false,
    ...overrides,
  };
}

function request(options: { auth?: string | null; body?: unknown; method?: string } = {}): Request {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  const auth = options.auth === undefined ? `Bearer ${VALID_JWT}` : options.auth;
  if (auth) headers.set('Authorization', auth);
  const method = options.method ?? 'POST';
  const payload =
    method === 'GET' || method === 'OPTIONS'
      ? undefined
      : typeof options.body === 'string'
        ? options.body
        : JSON.stringify(options.body ?? body());
  return new Request('http://localhost/book-submit', { method, headers, body: payload });
}

Deno.test('creates a pending community Libro for the Reader, with its id v5, authors once and in order', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
  const { book } = await response.json();
  assert.equal(book.id, BOOK_ID);
  assert.equal(book.isbn13, ISBN);
  assert.equal(book.title, 'Cartas a un joven');
  assert.deepEqual(book.authors, ['Ana Pérez', 'Luis Gómez']);
  assert.equal(book.moderationStatus, 'pending');
  assert.equal(book.createdBy, USER_ID);
  assert.equal(book.coverUrl, null);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].userId, USER_ID);
  assert.deepEqual(f.calls[0].book.authors, [
    { id: authorIdFromName('Ana Pérez'), name: 'Ana Pérez' },
    { id: authorIdFromName('Luis Gómez'), name: 'Luis Gómez' },
  ]);
  assert.equal(f.calls[0].book.pageCount, 210);
  assert.equal(f.calls[0].book.publisher, 'Editorial Local');
});

Deno.test('normalizes an ISBN-10 or one with hyphens; the id must be the v5 of its ISBN-13', async () => {
  const f = fake();
  const ok = await createHandler(f.deps)(request({ body: body({ isbn: '978-628-7641-01-3' }) }));
  assert.equal(ok.status, 200);
  assert.equal(f.calls[0].book.isbn13, ISBN);

  const wrong = await createHandler(fake().deps)(request({ body: body({ id: newBookId() }) }));
  assert.equal(wrong.status, 400);
  assert.deepEqual(await wrong.json(), { error: 'invalid_book', field: 'id' });
});

Deno.test('without ISBN: takes the phone’s UUID v7, and refuses any other kind of id', async () => {
  const id = newBookId();
  const f = fake();
  const response = await createHandler(f.deps)(request({ body: body({ id, isbn: null }) }));
  assert.equal(response.status, 200);
  const { book } = await response.json();
  assert.equal(book.id, id);
  assert.equal(book.isbn13, null);

  for (const bad of ['3f2b1c7e-1111-4111-8111-111111111111', BOOK_ID, 'nope', 42]) {
    const refused = await createHandler(fake().deps)(request({ body: body({ id: bad, isbn: '' }) }));
    assert.equal(refused.status, 400, String(bad));
    assert.deepEqual(await refused.json(), { error: 'invalid_book', field: 'id' });
  }
});

Deno.test('the same submit twice answers the same (idempotent)', async () => {
  const f = fake();
  const handler = createHandler(f.deps);
  const first = await (await handler(request())).json();
  const second = await (await handler(request())).json();
  assert.deepEqual(second, first);
  assert.equal(f.table.size, 1);
});

Deno.test('an ISBN already in the Catálogo returns the existing Libro untouched, with the same id', async () => {
  const existing = row({ title: 'Ya estaba', moderation_status: 'approved', created_by: null });
  const f = fake([existing]);
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 200);
  const { book } = await response.json();
  assert.equal(book.id, BOOK_ID);
  assert.equal(book.title, 'Ya estaba');
  assert.equal(book.moderationStatus, 'approved');
  assert.equal(f.table.get(BOOK_ID)?.title, 'Ya estaba');
});

Deno.test('another Reader’s pending Libro with that ISBN: 409 book_in_review, nothing about it revealed', async () => {
  const hidden = row({ title: 'Pendiente ajeno', moderation_status: 'pending', created_by: OTHER_ID });
  const f = fake([hidden]);
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 409);
  const answer = await response.json();
  assert.deepEqual(answer, { error: 'book_in_review' });
  assert.equal(JSON.stringify(answer).includes('Pendiente ajeno'), false);
});

Deno.test('another Reader’s rejected Libro with that ISBN: 409 book_unavailable (permanent)', async () => {
  const f = fake([row({ moderation_status: 'rejected', created_by: OTHER_ID })]);
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: 'book_unavailable' });
});

Deno.test('30 new pending Libros in a day: 429 rate_limited', async () => {
  const f = fake([], { submitBook: () => Promise.resolve({ status: 'rate_limited' }) });
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), { error: 'rate_limited' });
});

Deno.test('without ISBN, an id that is another Reader’s Libro: 409 id_taken', async () => {
  const id = newBookId();
  const f = fake([row({ id, isbn13: null, moderation_status: 'pending', created_by: OTHER_ID })]);
  const response = await createHandler(f.deps)(request({ body: body({ id, isbn: null }) }));
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: 'id_taken' });
});

Deno.test('cover_url only once the photo is uploaded: covers/<id>.jpg', async () => {
  const f = fake();
  const handler = createHandler(f.deps);
  await handler(request({ body: body({ hasCover: true }) }));
  assert.equal(f.calls[0].book.coverUrl, null);
  await handler(request({ body: body({ hasCover: true, coverUploaded: true }) }));
  assert.equal(f.calls[1].book.coverUrl, `${SUPABASE_URL}/storage/v1/object/authenticated/covers/${BOOK_ID}.jpg`);
});

Deno.test('a project URL that is not https (local stack): no cover_url even once uploaded', async () => {
  const f = fake([], { coverUrlFor: (bookId) => coverObjectUrl('http://kong:8000', bookId) });
  const response = await createHandler(f.deps)(request({ body: body({ coverUploaded: true }) }));
  assert.equal(response.status, 200);
  assert.equal(f.calls[0].book.coverUrl, null);
  assert.equal((await response.json()).book.coverUrl, null);
});

for (const [name, overrides, field] of [
  ['an empty title', { title: '   ' }, 'title'],
  ['a title over 1000 characters', { title: 'x'.repeat(1001) }, 'title'],
  ['no authors', { authors: [] }, 'authors'],
  ['an empty author', { authors: ['  '] }, 'authors'],
  ['more than 20 authors', { authors: Array.from({ length: 21 }, (_, i) => `Autor ${i}`) }, 'authors'],
  ['an author over 500 characters', { authors: ['x'.repeat(501)] }, 'authors'],
  ['authors that are not a list', { authors: 'Ana' }, 'authors'],
  ['a publisher over 500 characters', { publisher: 'x'.repeat(501) }, 'publisher'],
  ['0 pages', { pageCount: 0 }, 'pageCount'],
  ['100001 pages', { pageCount: 100001 }, 'pageCount'],
  ['pages as text', { pageCount: '12' }, 'pageCount'],
  ['a year out of range', { publishedYear: 999 }, 'publishedYear'],
  ['an invalid ISBN', { isbn: '978-628-764-10-0' }, 'isbn'],
  ['hasCover that is not a boolean', { hasCover: 'yes' }, 'hasCover'],
  ['coverUploaded that is not a boolean', { coverUploaded: 1 }, 'coverUploaded'],
] as const) {
  Deno.test(`400 with ${name}: nothing stored`, async () => {
    const f = fake();
    const response = await createHandler(f.deps)(request({ body: body(overrides) }));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'invalid_book', field });
    assert.equal(f.calls.length, 0);
  });
}

Deno.test('takes 20 authors, 1000-character titles and 100000 pages (the limits themselves)', async () => {
  const f = fake();
  const response = await createHandler(f.deps)(
    request({
      body: body({
        title: '📚'.repeat(1000),
        authors: Array.from({ length: 20 }, (_, i) => `Autor ${i}`),
        pageCount: 100000,
        publisher: '   ',
      }),
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(f.calls[0].book.authors.length, 20);
  assert.equal(f.calls[0].book.publisher, null);
});

Deno.test('400 when the body is not a JSON object', async () => {
  for (const payload of ['nope', '[1]', 'null']) {
    const response = await createHandler(fake().deps)(request({ body: payload }));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'invalid_json' });
  }
});

Deno.test('500 when books cannot be written', async () => {
  const f = fake([], { submitBook: () => Promise.reject(new Error('boom')) });
  const response = await createHandler(f.deps)(request());
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: 'save_failed' });
});

for (const [name, auth] of [
  ['without a token', null],
  ['with an invalid token', 'Bearer wrong'],
  ['with a malformed header', 'Token abc'],
] as const) {
  Deno.test(`401 ${name}: nothing stored`, async () => {
    const f = fake();
    const response = await createHandler(f.deps)(request({ auth }));
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: 'unauthorized' });
    assert.equal(f.calls.length, 0);
  });
}

Deno.test('401 when verifying the token throws', async () => {
  const f = fake([], { verifyUser: () => Promise.reject(new Error('auth down')) });
  assert.equal((await createHandler(f.deps)(request())).status, 401);
});

Deno.test('answers the CORS preflight without authentication, and 405 for other methods', async () => {
  const handler = createHandler(fake().deps);
  const preflight = await handler(request({ method: 'OPTIONS', auth: null }));
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), '*');
  const get = await handler(request({ method: 'GET' }));
  assert.equal(get.status, 405);
  assert.equal(get.headers.get('Allow'), 'POST, OPTIONS');
});

Deno.test('logs codes only: never the ISBN, title, authors, token or user id', async () => {
  const f = fake();
  const handler = createHandler(f.deps);
  await handler(request());
  await handler(request({ body: body({ title: '' }) }));
  const logged = JSON.stringify(f.logs);
  for (const secret of [ISBN, 'Cartas', 'Ana', VALID_JWT, USER_ID, BOOK_ID]) {
    assert.equal(logged.includes(secret), false, secret);
  }
});

Deno.test('coverObjectUrl only builds https URLs', () => {
  assert.equal(coverObjectUrl('http://kong:8000', BOOK_ID), null);
  assert.equal(
    coverObjectUrl('https://x.supabase.co/', BOOK_ID.toUpperCase()),
    `https://x.supabase.co/storage/v1/object/authenticated/covers/${BOOK_ID}.jpg`,
  );
});
