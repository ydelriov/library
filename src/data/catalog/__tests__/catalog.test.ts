import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';

import {
  CATALOG_LOOKUP_FUNCTION,
  CATALOG_LOOKUP_TIMEOUT_MS,
  CATALOG_SEARCH_TIMEOUT_MS,
  cleanSearchQuery,
  lookupIsbn,
  searchCatalog,
} from '../catalog';

const mockInvoke = jest.fn();
let mockConfigured = true;
const mockTrack = jest.fn();

jest.mock('../../supabase/client', () => ({
  getSupabase: () => (mockConfigured ? { functions: { invoke: mockInvoke } } : null),
}));

jest.mock('../../analytics/events', () => ({
  track: (...args: unknown[]) => mockTrack(...args),
}));

const BOOK = {
  id: '41149475-6937-55d4-8678-44aaea2d66b2',
  isbn13: '9789584271136',
  title: 'Lo que no tiene nombre',
  subtitle: null,
  authors: ['Piedad Bonnett'],
  publisher: 'Alfaguara',
  publishedYear: 2013,
  pageCount: 136,
  coverUrl: 'https://books.google.com/cover.jpg',
  language: 'es',
};

beforeEach(() => {
  mockInvoke.mockReset();
  mockTrack.mockReset();
  mockConfigured = true;
});

describe('lookupIsbn', () => {
  it('sends the normalized ISBN-13 to catalog-lookup and returns the Libro and its source', async () => {
    mockInvoke.mockResolvedValue({ data: { book: BOOK, source: 'google' }, error: null });
    const result = await lookupIsbn('958-42-7113-X');
    expect(mockInvoke).toHaveBeenCalledWith(CATALOG_LOOKUP_FUNCTION, {
      body: { isbn: '9789584271136' },
      timeout: CATALOG_LOOKUP_TIMEOUT_MS,
    });
    expect(CATALOG_LOOKUP_TIMEOUT_MS).toBeGreaterThanOrEqual(12_000);
    expect(result).toEqual({ ok: true, value: { book: BOOK, source: 'google' } });
  });

  it('records catalog_lookup_completed with source and duration only (no ISBN, no title)', async () => {
    mockInvoke.mockResolvedValue({ data: { book: BOOK, source: 'cache' }, error: null });
    await lookupIsbn('9789584271136');
    expect(mockTrack).toHaveBeenCalledTimes(1);
    expect(mockTrack).toHaveBeenCalledWith('catalog_lookup_completed', {
      source: 'cache',
      duration_ms: expect.any(Number),
      trigger: 'typed',
    });
    const sent = JSON.stringify(mockTrack.mock.calls);
    expect(sent).not.toContain('9789584271136');
    expect(sent).not.toContain('Lo que no tiene nombre');
  });

  it.each(['', '978-958-42-7113-7', 'cien años', '958-04-2010-X'])(
    'rejects «%s» as catalog_invalid_isbn without calling the network',
    async (raw) => {
      const result = await lookupIsbn(raw);
      expect(result).toEqual({ ok: false, error: { code: 'catalog_invalid_isbn' } });
      expect(mockInvoke).not.toHaveBeenCalled();
      expect(mockTrack).not.toHaveBeenCalled();
    },
  );

  it('maps the not-found answer to catalog_not_found and records source none', async () => {
    mockInvoke.mockResolvedValue({
      data: { book: null, source: 'none', code: 'catalog_not_found' },
      error: null,
    });
    const result = await lookupIsbn('9789584271136');
    expect(result).toEqual({ ok: false, error: { code: 'catalog_not_found' } });
    expect(mockTrack).toHaveBeenCalledWith('catalog_lookup_completed', {
      source: 'none',
      duration_ms: expect.any(Number),
      error_code: 'catalog_not_found',
      trigger: 'typed',
    });
  });

  it('maps a network failure to catalog_network', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: new FunctionsFetchError(new TypeError('offline')) });
    const result = await lookupIsbn('9789584271136');
    expect(result.ok || result.error.code).toBe('catalog_network');
  });

  it('maps a thrown network error (session refresh offline) to catalog_network', async () => {
    mockInvoke.mockRejectedValue(new TypeError('Network request failed'));
    const result = await lookupIsbn('9789584271136');
    expect(result.ok || result.error.code).toBe('catalog_network');
  });

  it.each([502, 500, 400])('maps an HTTP %s of the function to catalog_unknown', async (status) => {
    mockInvoke.mockResolvedValue({ data: null, error: new FunctionsHttpError(new Response(null, { status })) });
    const result = await lookupIsbn('9789584271136');
    expect(result.ok || result.error.code).toBe('catalog_unknown');
  });

  it('maps a 401 (session no longer valid) to catalog_session', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: new FunctionsHttpError(new Response(null, { status: 401 })) });
    const result = await lookupIsbn('9789584271136');
    expect(result.ok || result.error.code).toBe('catalog_session');
    expect(mockTrack).toHaveBeenCalledWith('catalog_lookup_completed', {
      source: 'none',
      duration_ms: expect.any(Number),
      error_code: 'catalog_session',
      trigger: 'typed',
    });
  });

  it('says the Escáner started the lookup when it did', async () => {
    mockInvoke.mockResolvedValue({ data: { book: BOOK, source: 'cache' }, error: null });
    await lookupIsbn('9789584271136', { trigger: 'scan' });
    expect(mockTrack).toHaveBeenCalledWith('catalog_lookup_completed', {
      source: 'cache',
      duration_ms: expect.any(Number),
      trigger: 'scan',
    });
  });

  it.each([
    ['no body', null],
    ['a book without id', { book: { ...BOOK, id: 'x' }, source: 'google' }],
    ['an unknown source', { book: BOOK, source: 'amazon' }],
    ['a book without title', { book: { ...BOOK, title: ' ' }, source: 'cache' }],
  ])('maps an unexpected answer (%s) to catalog_unknown', async (_name, data) => {
    mockInvoke.mockResolvedValue({ data, error: null });
    const result = await lookupIsbn('9789584271136');
    expect(result.ok || result.error.code).toBe('catalog_unknown');
  });

  it('drops a cover that is not https and keeps the rest', async () => {
    mockInvoke.mockResolvedValue({
      data: { book: { ...BOOK, coverUrl: 'http://example.com/c.jpg', authors: ['A', 3, ''] }, source: 'google' },
      error: null,
    });
    const result = await lookupIsbn('9789584271136');
    expect(result.ok && result.value.book.coverUrl).toBeNull();
    expect(result.ok && result.value.book.authors).toEqual(['A']);
  });

  it('returns catalog_unknown when Supabase is not configured', async () => {
    mockConfigured = false;
    const result = await lookupIsbn('9789584271136');
    expect(result.ok || result.error.code).toBe('catalog_unknown');
    expect(mockInvoke).not.toHaveBeenCalled();
  });
});

describe('lookupIsbn with a signal', () => {
  it('passes it; once aborted it answers catalog_aborted and records nothing', async () => {
    const controller = new AbortController();
    mockInvoke.mockImplementation(async (_name: string, options: { signal?: AbortSignal }) => {
      expect(options.signal).toBe(controller.signal);
      controller.abort();
      return { data: null, error: new FunctionsFetchError(new DOMException('aborted', 'AbortError')) };
    });
    const result = await lookupIsbn('9789584271136', { signal: controller.signal });
    expect(result.ok || result.error.code).toBe('catalog_aborted');
    expect(mockTrack).not.toHaveBeenCalled();
  });
});

describe('searchCatalog', () => {
  const EXTERNAL = {
    isbn13: '9780306406157',
    title: 'Cien años de soledad',
    subtitle: null,
    authors: ['Gabriel García Márquez', 42, ''],
    publisher: 'Sudamericana',
    publishedYear: 1967,
    pageCount: 471,
    coverUrl: 'http://insecure.example/cover.jpg',
    language: 'es',
    source: 'google',
  };
  const FROM_CATALOG = {
    isbn13: null,
    title: 'Cartas a un joven',
    subtitle: null,
    authors: ['Ana Pérez'],
    publisher: null,
    publishedYear: null,
    pageCount: null,
    coverUrl: 'https://covers.example/c.jpg',
    language: null,
    source: 'catalog',
    bookId: '0191f0a0-0000-7000-8000-000000000001',
  };

  it('sends the cleaned text and maps the results (no ISBN in a Libro of the Catálogo is fine)', async () => {
    mockInvoke.mockResolvedValue({
      data: { results: [FROM_CATALOG, EXTERNAL], sources: ['catalog', 'google', 'nope'] },
      error: null,
    });
    const result = await searchCatalog('  Cien   años ');
    expect(mockInvoke).toHaveBeenCalledWith(CATALOG_LOOKUP_FUNCTION, {
      body: { query: 'Cien años' },
      timeout: CATALOG_SEARCH_TIMEOUT_MS,
    });
    expect(result).toEqual({
      ok: true,
      value: {
        results: [
          { ...FROM_CATALOG },
          {
            ...EXTERNAL,
            authors: ['Gabriel García Márquez'],
            // Only https covers.
            coverUrl: null,
            bookId: null,
          },
        ],
        sources: ['catalog', 'google'],
      },
    });
  });

  it('drops unusable results: external without ISBN, Catálogo without id, unknown source, no title', async () => {
    mockInvoke.mockResolvedValue({
      data: {
        results: [
          { ...EXTERNAL, isbn13: null },
          { ...EXTERNAL, isbn13: '9780306406158' },
          { ...FROM_CATALOG, bookId: 'not-a-uuid' },
          { ...EXTERNAL, source: 'amazon' },
          { ...EXTERNAL, title: '  ' },
          // An external result never carries a bookId into the app.
          { ...EXTERNAL, bookId: FROM_CATALOG.bookId },
          'garbage',
        ],
        sources: ['google'],
      },
      error: null,
    });
    const result = await searchCatalog('cien');
    expect(result.ok && result.value.results.map((r) => [r.source, r.bookId])).toEqual([['google', null]]);
  });

  it('records catalog_search_completed with count, duration and sources only (never the text)', async () => {
    mockInvoke.mockResolvedValue({ data: { results: [EXTERNAL], sources: ['catalog', 'google', 'openlibrary'] }, error: null });
    await searchCatalog('García');
    expect(mockTrack).toHaveBeenCalledTimes(1);
    expect(mockTrack).toHaveBeenCalledWith('catalog_search_completed', {
      result_count: 1,
      duration_ms: expect.any(Number),
      sources: 'catalog,google,openlibrary',
    });
    const sent = JSON.stringify(mockTrack.mock.calls);
    expect(sent).not.toContain('García');
    expect(sent).not.toContain('Cien');
  });

  it.each(['', ' a ', 'x'.repeat(201)])('rejects «%s» as catalog_invalid_query without calling the network', async (raw) => {
    const result = await searchCatalog(raw);
    expect(result).toEqual({ ok: false, error: { code: 'catalog_invalid_query' } });
    expect(mockInvoke).not.toHaveBeenCalled();
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it('maps a network failure to catalog_network and records it', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: new FunctionsFetchError(new TypeError('offline')) });
    const result = await searchCatalog('cien años');
    expect(result.ok || result.error.code).toBe('catalog_network');
    expect(mockTrack).toHaveBeenCalledWith('catalog_search_completed', {
      result_count: 0,
      duration_ms: expect.any(Number),
      sources: '',
      error_code: 'catalog_network',
    });
  });

  it('maps a thrown network failure to catalog_network', async () => {
    mockInvoke.mockRejectedValue(new TypeError('Network request failed'));
    const result = await searchCatalog('cien años');
    expect(result.ok || result.error.code).toBe('catalog_network');
  });

  it('maps 401 to catalog_session, 502 and odd answers to catalog_unknown', async () => {
    mockInvoke.mockResolvedValue({
      data: null,
      error: new FunctionsHttpError(new Response('{}', { status: 401 })),
    });
    expect(await searchCatalog('cien años')).toMatchObject({ ok: false, error: { code: 'catalog_session' } });
    mockInvoke.mockResolvedValue({
      data: null,
      error: new FunctionsHttpError(new Response('{"error":"sources_unavailable"}', { status: 502 })),
    });
    expect(await searchCatalog('cien años')).toMatchObject({ ok: false, error: { code: 'catalog_unknown' } });
    mockInvoke.mockResolvedValue({ data: { book: null }, error: null });
    expect(await searchCatalog('cien años')).toMatchObject({ ok: false, error: { code: 'catalog_unknown' } });
  });

  it('passes the signal; once aborted it answers catalog_aborted and records nothing', async () => {
    const controller = new AbortController();
    mockInvoke.mockImplementation(async (_name: string, options: { signal?: AbortSignal }) => {
      expect(options.signal).toBe(controller.signal);
      controller.abort();
      return { data: null, error: new FunctionsFetchError(new DOMException('aborted', 'AbortError')) };
    });
    const result = await searchCatalog('cien años', { signal: controller.signal });
    expect(result.ok || result.error.code).toBe('catalog_aborted');
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it('does not call the network with a signal already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const result = await searchCatalog('cien años', { signal: controller.signal });
    expect(result.ok || result.error.code).toBe('catalog_aborted');
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('records catalog_unknown when Supabase is not configured', async () => {
    mockConfigured = false;
    const result = await searchCatalog('cien años');
    expect(result.ok || result.error.code).toBe('catalog_unknown');
    expect(mockTrack).toHaveBeenCalledWith('catalog_search_completed', {
      result_count: 0,
      duration_ms: expect.any(Number),
      sources: '',
      error_code: 'catalog_unknown',
    });
  });

  it('cleanSearchQuery collapses spaces', () => {
    expect(cleanSearchQuery('  a   b\n c ')).toBe('a b c');
  });
});
