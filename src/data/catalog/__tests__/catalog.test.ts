import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';

import { CATALOG_LOOKUP_FUNCTION, CATALOG_LOOKUP_TIMEOUT_MS, lookupIsbn } from '../catalog';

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
