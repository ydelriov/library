// Test helper: a tiny stand-in for the Supabase client as the online Biblioteca and Listas use it
// (`from('user_books')…`, `from('lists')…` reads and `rpc('sync_push')`), with a server that keeps
// `user_books` and `lists` and applies entries with LWW per column like the real `sync_push`. Not
// a test file itself.
import { foldListName } from '@/domain/list';

import type { PushEntry } from '../../sync/entry';
import type { ListPullSource, PullSource } from '../../sync/pull';
import { parsePushResponse, type PushBatch } from '../../sync/push';
import { SYNC_SCHEMA_VERSION } from '../../sync/schema-version';

export interface RemoteBook {
  id: string;
  title: string;
  published_year: number | null;
  cover_url: string | null;
  language: string | null;
  authors: string[];
  isbn13?: string | null;
  subtitle?: string | null;
  publisher?: string | null;
  page_count?: number | null;
  moderation_status?: string;
  created_by?: string | null;
}

type Row = Record<string, unknown> & { id: string; field_clock: Record<string, string> };

export interface FakeRemote {
  rows: Map<string, Row>;
  /** The Reader's Listas (Historia 3.2), with the server's checks (`duplicate_name`). */
  lists: Map<string, Row>;
  books: Map<string, RemoteBook>;
  /** No network: every call fails as supabase-js reports it (status 0). */
  offline: boolean;
  /** Answers every sync_push with this code instead of applying it. */
  code: 'app_outdated' | 'account_deleted' | null;
  /** Rejects every entry with this code. */
  reject: string | null;
  /** Rejects only the entry with this `seq` of each batch (`book_not_found`). */
  rejectSeq: number | null;
  /**
   * Child tables of `user_books` (Listas, Prestado… in later épicas): rows by id, read with
   * `from(table)` (`eq`, `is`) and written by sync_push entries of that table.
   */
  children: Map<string, Map<string, Row>>;
  pushes: PushEntry[][];
  client: unknown;
  /** sync_push as the engine calls it (pushBatch over this fake). */
  push: PushBatch;
  /** The download's reads (Historia 2.5) over this server: by `server_seq`, as PostgREST with RLS. */
  source: PullSource;
  /** Pages read with `range` (the online Listas). */
  listPages: number;
  /** The download of `lists` over this server. */
  listSource: ListPullSource;
  /** The last `server_seq` given (global, as the `assign_server_seq` trigger). */
  seq: number;
  /** Every `fetchUserBooks` call: `[after, limit]`. */
  userBookReads: [number, number][];
  /** Every `fetchBooks` call: the ids asked for. */
  bookReads: string[][];
}

type Answer = { data: unknown; error: unknown; status: number };

export function createFakeRemote(userId: string): FakeRemote {
  // The download's reads, over `remote` below (called only once it exists).
  const offlineError = { ok: false as const, error: { code: 'sync_network' as const } };
  const source: PullSource = {
    async fetchUserBooks(user, after, limit) {
      remote.userBookReads.push([after, limit]);
      if (remote.offline) return offlineError;
      const rows = [...remote.rows.values()]
        .filter((row) => row.user_id === user && Number(row.server_seq) > after)
        .sort((a, b) => Number(a.server_seq) - Number(b.server_seq))
        .slice(0, limit)
        .map((row) => ({ ...row, field_clock: { ...row.field_clock } }));
      return { ok: true, value: rows };
    },
    async fetchBooks(ids) {
      remote.bookReads.push(ids);
      if (remote.offline) return offlineError;
      const rows = ids.flatMap((id) => {
        const book = remote.books.get(id);
        return book
          ? [
              {
                id: book.id,
                isbn13: null,
                title: book.title,
                subtitle: null,
                publisher: null,
                published_year: book.published_year,
                page_count: null,
                cover_url: book.cover_url,
                language: book.language,
                moderation_status: book.moderation_status ?? 'approved',
                created_by: book.created_by ?? null,
                book_authors: book.authors.map((name, position) => ({ position, authors: { name } })).reverse(),
              },
            ]
          : [];
      });
      return { ok: true, value: rows };
    },
  };
  const listSource: ListPullSource = {
    async fetchLists(user, after, limit) {
      if (remote.offline) return offlineError;
      const rows = [...remote.lists.values()]
        .filter((row) => row.user_id === user && Number(row.server_seq) > after)
        .sort((a, b) => Number(a.server_seq) - Number(b.server_seq))
        .slice(0, limit)
        .map((row) => ({ ...row, field_clock: { ...row.field_clock } }));
      return { ok: true, value: rows };
    },
  };
  const remote: FakeRemote = {
    rows: new Map(),
    lists: new Map(),
    books: new Map(),
    offline: false,
    code: null,
    reject: null,
    rejectSeq: null,
    children: new Map(),
    pushes: [],
    client: null,
    push: async () => {
      throw new Error('not ready');
    },
    source,
    listSource,
    listPages: 0,
    seq: 0,
    userBookReads: [],
    bookReads: [],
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

  function query(columns: string, source: Map<string, Row> = remote.rows) {
    const filters: ((row: Row) => boolean)[] = [(row) => row.user_id === userId];
    let single = false;
    let range: [number, number] | null = null;
    const builder = {
      /** As PostgREST's `range` (pages read in id order here). */
      range(from: number, to: number) {
        range = [from, to];
        return builder;
      },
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
        const rows = [...source.values()]
          .filter((row) => filters.every((filter) => filter(row)))
          .sort((a, b) =>
            range ? a.id.localeCompare(b.id) : String(b.created_at).localeCompare(String(a.created_at)),
          )
          .slice(range ? range[0] : 0, range ? range[1] + 1 : undefined)
          .map((row) => project(row, columns));
        remote.listPages += range ? 1 : 0;
        const data = single ? (rows[0] ?? null) : rows;
        return Promise.resolve({ data, error: null, status: 200 }).then(resolve, reject);
      },
    };
    return builder;
  }

  /** `sync_apply_list`: LWW on name and deleted_at, one live name per Reader. */
  function applyList(entry: PushEntry): { seq: number; status: string; code?: string } {
    const existing = remote.lists.get(entry.row_id);
    const name = entry.columns.name;
    const clash = (id: string, value: unknown) =>
      typeof value === 'string' &&
      [...remote.lists.values()].some(
        (row) =>
          row.id !== id && row.user_id === userId && row.deleted_at === null && foldListName(String(row.name)) === foldListName(value),
      );
    if (!existing) {
      if (entry.op === 'delete') return { seq: entry.seq, status: 'applied' };
      if (typeof name !== 'string') return { seq: entry.seq, status: 'rejected', code: 'row_not_found' };
      if (clash(entry.row_id, name)) return { seq: entry.seq, status: 'rejected', code: 'duplicate_name' };
      remote.lists.set(entry.row_id, {
        id: entry.row_id,
        user_id: userId,
        name,
        created_at: entry.columns.created_at ?? entry.field_clock.name,
        client_updated_at: entry.field_clock.name,
        field_clock: { ...entry.field_clock },
        server_seq: ++remote.seq,
        deleted_at: null,
      });
      return { seq: entry.seq, status: 'applied' };
    }
    const next = { ...existing };
    let applied = false;
    for (const column of ['name', 'deleted_at']) {
      if (!(column in entry.columns)) continue;
      const stored = existing.field_clock[column];
      if (!stored || entry.field_clock[column] > stored) {
        next[column] = entry.columns[column];
        next.field_clock = { ...next.field_clock, [column]: entry.field_clock[column] };
        applied = true;
      }
    }
    if (!applied) return { seq: entry.seq, status: 'stale' };
    if (next.deleted_at === null && clash(entry.row_id, next.name)) {
      return { seq: entry.seq, status: 'rejected', code: 'duplicate_name' };
    }
    next.server_seq = ++remote.seq;
    remote.lists.set(entry.row_id, next);
    return { seq: entry.seq, status: 'applied' };
  }

  function apply(entry: PushEntry): { seq: number; status: string; code?: string } {
    if (remote.reject) return { seq: entry.seq, status: 'rejected', code: remote.reject };
    if (remote.rejectSeq === entry.seq) return { seq: entry.seq, status: 'rejected', code: 'book_not_found' };
    if (entry.table === 'lists') return applyList(entry);
    const table = entry.table === 'user_books' ? remote.rows : remote.children.get(entry.table);
    if (!table) return { seq: entry.seq, status: 'rejected', code: 'unknown_table' };
    const existing = table.get(entry.row_id);
    if (!existing) {
      table.set(entry.row_id, {
        id: entry.row_id,
        user_id: userId,
        book_id: entry.columns.book_id,
        status: entry.columns.status,
        created_at: entry.columns.created_at,
        client_updated_at: entry.field_clock.status,
        field_clock: { ...entry.field_clock },
        server_seq: ++remote.seq,
        deleted_at: entry.columns.deleted_at ?? null,
        loaned_to: entry.columns.loaned_to ?? null,
        loaned_since: entry.columns.loaned_since ?? null,
      });
      return { seq: entry.seq, status: 'applied' };
    }
    let applied = false;
    for (const name of ['status', 'deleted_at', 'loaned_to', 'loaned_since']) {
      if (!(name in entry.columns)) continue;
      const stored = existing.field_clock[name];
      if (!stored || entry.field_clock[name] > stored) {
        existing[name] = entry.columns[name];
        existing.field_clock = { ...existing.field_clock, [name]: entry.field_clock[name] };
        applied = true;
      }
    }
    if (applied) existing.server_seq = ++remote.seq;
    return { seq: entry.seq, status: applied ? 'applied' : 'stale' };
  }

  /** `from('books')`: the Catálogo by id, with its authors (every Libro here is readable). */
  function bookQuery() {
    let id: unknown = null;
    const builder = {
      eq(column: string, value: unknown) {
        if (column === 'id') id = value;
        return builder;
      },
      abortSignal() {
        return builder;
      },
      maybeSingle() {
        return builder;
      },
      then(resolve: (answer: Answer) => unknown, reject?: (cause: unknown) => unknown) {
        if (remote.offline) return Promise.resolve(offlineAnswer).then(resolve, reject);
        const book = typeof id === 'string' ? remote.books.get(id) : undefined;
        const data = book
          ? {
              id: book.id,
              isbn13: book.isbn13 ?? null,
              title: book.title,
              subtitle: book.subtitle ?? null,
              publisher: book.publisher ?? null,
              published_year: book.published_year,
              page_count: book.page_count ?? null,
              cover_url: book.cover_url,
              language: book.language,
              book_authors: book.authors.map((name, position) => ({ position, authors: { name } })).reverse(),
            }
          : null;
        return Promise.resolve({ data, error: null, status: 200 }).then(resolve, reject);
      },
    };
    return builder;
  }

  remote.client = {
    from: (table: string) => {
      if (table === 'books') return { select: () => bookQuery() };
      if (table === 'lists') return { select: (columns: string) => query(columns, remote.lists) };
      const children = remote.children.get(table);
      if (children) return { select: (columns: string) => query(columns, children) };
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
      .rpc('sync_push', { p_schema_version: SYNC_SCHEMA_VERSION, p_entries: entries })
      .abortSignal();
    if (answer.error) return { ok: false, error: { code: answer.status === 0 ? 'sync_network' : 'sync_unknown' } };
    const response = parsePushResponse(answer.data);
    return response ? { ok: true, value: response } : { ok: false, error: { code: 'sync_unknown' } };
  };
  return remote;
}
