// Test helper: a tiny stand-in for the Supabase client as the online Biblioteca uses it
// (`from('user_books')…` reads and `rpc('sync_push')`), with a server that keeps `user_books` and
// applies entries with LWW per column like the real `sync_push`. Not a test file itself.
import type { PushEntry } from '../../sync/entry';
import { parsePushResponse, type PushBatch } from '../../sync/push';

export interface RemoteBook {
  id: string;
  title: string;
  published_year: number | null;
  cover_url: string | null;
  language: string | null;
  authors: string[];
}

type Row = Record<string, unknown> & { id: string; field_clock: Record<string, string> };

export interface FakeRemote {
  rows: Map<string, Row>;
  books: Map<string, RemoteBook>;
  /** No network: every call fails as supabase-js reports it (status 0). */
  offline: boolean;
  /** Answers every sync_push with this code instead of applying it. */
  code: 'app_outdated' | 'account_deleted' | null;
  /** Rejects every entry with this code. */
  reject: string | null;
  pushes: PushEntry[][];
  client: unknown;
  /** sync_push as the engine calls it (pushBatch over this fake). */
  push: PushBatch;
}

type Answer = { data: unknown; error: unknown; status: number };

export function createFakeRemote(userId: string): FakeRemote {
  const remote: FakeRemote = {
    rows: new Map(),
    books: new Map(),
    offline: false,
    code: null,
    reject: null,
    pushes: [],
    client: null,
    push: async () => {
      throw new Error('not ready');
    },
  };
  const offlineAnswer: Answer = { data: null, error: { message: 'TypeError: Failed to fetch' }, status: 0 };

  function project(row: Row, columns: string): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const part of columns.split(/,(?![^(]*\))/).map((item) => item.trim())) {
      if (part.startsWith('books(')) {
        const book = remote.books.get(row.book_id as string);
        out.books = book
          ? {
              title: book.title,
              published_year: book.published_year,
              cover_url: book.cover_url,
              language: book.language,
              book_authors: book.authors.map((name, position) => ({ position, authors: { name } })).reverse(),
            }
          : null;
      } else {
        out[part] = row[part] ?? null;
      }
    }
    return out;
  }

  function query(columns: string) {
    const filters: ((row: Row) => boolean)[] = [(row) => row.user_id === userId];
    let single = false;
    const builder = {
      eq(column: string, value: unknown) {
        filters.push((row) => row[column] === value);
        return builder;
      },
      is(column: string, value: null) {
        filters.push((row) => (row[column] ?? null) === value);
        return builder;
      },
      order() {
        return builder;
      },
      abortSignal() {
        return builder;
      },
      maybeSingle() {
        single = true;
        return builder;
      },
      then(resolve: (answer: Answer) => unknown, reject?: (cause: unknown) => unknown) {
        if (remote.offline) return Promise.resolve(offlineAnswer).then(resolve, reject);
        const rows = [...remote.rows.values()]
          .filter((row) => filters.every((filter) => filter(row)))
          .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
          .map((row) => project(row, columns));
        const data = single ? (rows[0] ?? null) : rows;
        return Promise.resolve({ data, error: null, status: 200 }).then(resolve, reject);
      },
    };
    return builder;
  }

  function apply(entry: PushEntry): { seq: number; status: string; code?: string } {
    if (remote.reject) return { seq: entry.seq, status: 'rejected', code: remote.reject };
    const existing = remote.rows.get(entry.row_id);
    if (!existing) {
      remote.rows.set(entry.row_id, {
        id: entry.row_id,
        user_id: userId,
        book_id: entry.columns.book_id,
        status: entry.columns.status,
        created_at: entry.columns.created_at,
        client_updated_at: entry.field_clock.status,
        field_clock: { ...entry.field_clock },
        server_seq: remote.rows.size + 1,
        deleted_at: entry.columns.deleted_at ?? null,
      });
      return { seq: entry.seq, status: 'applied' };
    }
    let applied = false;
    for (const name of ['status', 'deleted_at']) {
      if (!(name in entry.columns)) continue;
      const stored = existing.field_clock[name];
      if (!stored || entry.field_clock[name] > stored) {
        existing[name] = entry.columns[name];
        existing.field_clock = { ...existing.field_clock, [name]: entry.field_clock[name] };
        applied = true;
      }
    }
    return { seq: entry.seq, status: applied ? 'applied' : 'stale' };
  }

  remote.client = {
    from: (table: string) => {
      if (table !== 'user_books') throw new Error(`unexpected table ${table}`);
      return { select: (columns: string) => query(columns) };
    },
    rpc: (name: string, args: { p_schema_version: number; p_entries: PushEntry[] }) => {
      if (name !== 'sync_push') throw new Error(`unexpected rpc ${name}`);
      const run = (): Answer => {
        if (remote.offline) return offlineAnswer;
        remote.pushes.push(args.p_entries);
        if (remote.code) return { data: { code: remote.code }, error: null, status: 200 };
        return { data: { results: args.p_entries.map(apply) }, error: null, status: 200 };
      };
      return {
        abortSignal: () => ({
          then: (resolve: (answer: Answer) => unknown, reject?: (cause: unknown) => unknown) =>
            Promise.resolve().then(run).then(resolve, reject),
        }),
      };
    },
  };
  remote.push = async (entries) => {
    const answer = await (remote.client as {
      rpc: (name: string, args: unknown) => { abortSignal: () => PromiseLike<Answer> };
    })
      .rpc('sync_push', { p_schema_version: 1, p_entries: entries })
      .abortSignal();
    if (answer.error) return { ok: false, error: { code: answer.status === 0 ? 'sync_network' : 'sync_unknown' } };
    const response = parsePushResponse(answer.data);
    return response ? { ok: true, value: response } : { ok: false, error: { code: 'sync_unknown' } };
  };
  return remote;
}
