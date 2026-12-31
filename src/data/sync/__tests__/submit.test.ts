import { BOOK_SUBMIT_FUNCTION, submitBook, submitColumns, submitRequestFromColumns, submittedBookFrom } from '../submit';

const mockInvoke = jest.fn();

jest.mock('../../supabase/client', () => ({
  getSupabase: () => ({ functions: { invoke: (...args: unknown[]) => mockInvoke(...args) } }),
}));

const ID = '21e40ed4-41f9-5204-bf8f-3df128377764';
const REQUEST = {
  id: ID,
  isbn: '9786287641013',
  title: 'Cartas',
  authors: ['Ana Pérez', 'Luis'],
  publisher: null,
  pageCount: 210,
  hasCover: true,
};

function httpError(status: number, body: unknown) {
  return { name: 'FunctionsHttpError', context: { status, json: async () => body } };
}

beforeEach(() => mockInvoke.mockReset());

describe('submit entry columns', () => {
  it('freeze the request and read it back', () => {
    const columns = submitColumns(REQUEST);
    expect(columns).toEqual({
      isbn13: '9786287641013',
      title: 'Cartas',
      authors: '["Ana Pérez","Luis"]',
      publisher: null,
      page_count: 210,
      has_cover: 1,
    });
    expect(submitRequestFromColumns(ID, JSON.parse(JSON.stringify(columns)))).toEqual(REQUEST);
  });

  it('are unreadable without a title or with broken authors', () => {
    expect(submitRequestFromColumns(ID, {})).toBeNull();
    expect(submitRequestFromColumns(ID, { title: 'x', authors: 'nope' })).toBeNull();
    expect(submitRequestFromColumns(ID, { title: 'x', authors: '[1]' })).toBeNull();
  });
});

describe('submittedBookFrom', () => {
  it('reads the Libro with its moderation and creator', () => {
    expect(
      submittedBookFrom({
        id: ID.toUpperCase(),
        isbn13: '9786287641013',
        title: 'Cartas',
        authors: ['Ana', ''],
        coverUrl: 'http://insecure',
        moderationStatus: 'pending',
        createdBy: 'ABC',
      }),
    ).toMatchObject({ id: ID, authors: ['Ana'], coverUrl: null, moderationStatus: 'pending', createdBy: 'abc' });
    expect(submittedBookFrom({ id: 'x', title: 'y' })).toBeNull();
  });
});

describe('submitBook', () => {
  it('calls book-submit and answers accepted', async () => {
    mockInvoke.mockResolvedValue({ data: { book: { id: ID, title: 'Cartas', moderationStatus: 'pending' } }, error: null });
    expect(await submitBook(REQUEST)).toMatchObject({ ok: true, value: { kind: 'accepted', book: { id: ID } } });
    expect(mockInvoke).toHaveBeenCalledWith(BOOK_SUBMIT_FUNCTION, expect.objectContaining({ body: REQUEST }));
  });

  it('answers rejected (permanent) for 400 and 409 with the function’s code', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: httpError(409, { error: 'book_unavailable' }) });
    expect(await submitBook(REQUEST)).toEqual({ ok: true, value: { kind: 'rejected', code: 'book_unavailable' } });
    mockInvoke.mockResolvedValue({ data: null, error: httpError(400, null) });
    expect(await submitBook(REQUEST)).toEqual({ ok: true, value: { kind: 'rejected', code: 'invalid_book' } });
    for (const status of [403, 404, 413]) {
      mockInvoke.mockResolvedValue({ data: null, error: httpError(status, null) });
      expect(await submitBook(REQUEST)).toMatchObject({ ok: true, value: { kind: 'rejected' } });
    }
  });

  it('answers waiting for book_in_review and 429 (not permanent, not retried in the loop)', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: httpError(409, { error: 'book_in_review' }) });
    expect(await submitBook(REQUEST)).toEqual({ ok: true, value: { kind: 'waiting', code: 'book_in_review' } });
    mockInvoke.mockResolvedValue({ data: null, error: httpError(429, { error: 'rate_limited' }) });
    expect(await submitBook(REQUEST)).toEqual({ ok: true, value: { kind: 'waiting', code: 'rate_limited' } });
  });

  it('fails with the transient codes the engine retries', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: { name: 'FunctionsFetchError' } });
    expect(await submitBook(REQUEST)).toMatchObject({ ok: false, error: { code: 'sync_network' } });
    mockInvoke.mockResolvedValue({ data: null, error: httpError(401, { error: 'unauthorized' }) });
    expect(await submitBook(REQUEST)).toMatchObject({ ok: false, error: { code: 'sync_session' } });
    mockInvoke.mockResolvedValue({ data: null, error: httpError(500, { error: 'save_failed' }) });
    expect(await submitBook(REQUEST)).toMatchObject({ ok: false, error: { code: 'sync_unknown' } });
    mockInvoke.mockResolvedValue({ data: { book: null }, error: null });
    expect(await submitBook(REQUEST)).toMatchObject({ ok: false, error: { code: 'sync_unknown' } });
    mockInvoke.mockRejectedValue(new TypeError('Network request failed'));
    expect(await submitBook(REQUEST)).toMatchObject({ ok: false, error: { code: 'sync_network' } });
  });
});
