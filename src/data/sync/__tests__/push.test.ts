import { pushEntry } from '../entry';
import { parsePushResponse, pushBatch, SYNC_PUSH_RPC } from '../push';
import { SYNC_SCHEMA_VERSION } from '../schema-version';

const mockRpc = jest.fn();

jest.mock('../../supabase/client', () => ({
  getSupabase: () => ({ rpc: (...args: unknown[]) => mockRpc(...args) }),
}));

function answer(value: { data: unknown; error: unknown; status: number } | Error) {
  return {
    abortSignal: () => (value instanceof Error ? Promise.reject(value) : Promise.resolve(value)),
  };
}

const ENTRY = pushEntry({
  seq: 4,
  table: 'user_books',
  rowId: 'r',
  op: 'upsert',
  columns: { status: 'own', deleted_at: null },
  createdAt: '2026-12-31T10:00:00.000Z',
});

beforeEach(() => mockRpc.mockReset());

describe('pushEntry', () => {
  it('gives every column the clock of its write', () => {
    expect(ENTRY).toEqual({
      seq: 4,
      table: 'user_books',
      row_id: 'r',
      op: 'upsert',
      columns: { status: 'own', deleted_at: null },
      field_clock: { status: '2026-12-31T10:00:00.000Z', deleted_at: '2026-12-31T10:00:00.000Z' },
    });
  });
});

describe('parsePushResponse', () => {
  it('reads results and the whole-call codes', () => {
    expect(
      parsePushResponse({
        results: [
          { seq: 1, status: 'applied' },
          { seq: 2, status: 'stale' },
          { seq: 3, status: 'rejected', code: 'invalid_value' },
        ],
      }),
    ).toEqual({
      kind: 'results',
      results: [
        { seq: 1, status: 'applied' },
        { seq: 2, status: 'stale' },
        { seq: 3, status: 'rejected', code: 'invalid_value' },
      ],
    });
    expect(parsePushResponse({ code: 'app_outdated' })).toEqual({ kind: 'app_outdated' });
    expect(parsePushResponse({ code: 'account_deleted' })).toEqual({ kind: 'account_deleted' });
  });

  it.each([null, {}, { code: 'schema_unsupported' }, { results: [{ seq: 1, status: 'done' }] }, { results: [{ seq: 1, status: 'rejected' }] }])(
    'refuses %j',
    (data) => {
      expect(parsePushResponse(data)).toBeNull();
    },
  );
});

describe('pushBatch', () => {
  it('calls sync_push with this app’s schema_version and the entries', async () => {
    mockRpc.mockReturnValue(answer({ data: { results: [{ seq: 4, status: 'applied' }] }, error: null, status: 200 }));
    expect(await pushBatch([ENTRY])).toEqual({
      ok: true,
      value: { kind: 'results', results: [{ seq: 4, status: 'applied' }] },
    });
    expect(mockRpc).toHaveBeenCalledWith(SYNC_PUSH_RPC, { p_schema_version: SYNC_SCHEMA_VERSION, p_entries: [ENTRY] });
  });

  it.each([
    ['no answer (status 0)', answer({ data: null, error: { message: 'Failed to fetch' }, status: 0 }), 'sync_network'],
    ['a 5xx', answer({ data: null, error: { message: 'boom' }, status: 503 }), 'sync_unknown'],
    ['a thrown TypeError', answer(new TypeError('Failed to fetch')), 'sync_network'],
    ['an unknown answer', answer({ data: { code: 'schema_unsupported' }, error: null, status: 200 }), 'sync_unknown'],
    ['a 401', answer({ data: null, error: { message: 'Unauthorized' }, status: 401 }), 'sync_session'],
    ['an expired JWT', answer({ data: null, error: { code: 'PGRST303', message: 'JWT expired' }, status: 401 }), 'sync_session'],
    ['a JWT error without 401', answer({ data: null, error: { code: 'PGRST301', message: 'JWT invalid' }, status: 400 }), 'sync_session'],
  ])('fails on %s', async (_name, value, code) => {
    mockRpc.mockReturnValue(value);
    expect(await pushBatch([ENTRY])).toMatchObject({ ok: false, error: { code } });
  });
});
