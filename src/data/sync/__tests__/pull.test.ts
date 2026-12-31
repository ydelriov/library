// The download (Historia 2.5) over a real SQLite database (node:sqlite adapter), with both variants
// of the write queue. The server is the fake of repositories/__tests__/fake-remote.ts: LWW per
// column and a global server_seq, read by server_seq as PostgREST with RLS would.
import { userBookId } from '@/domain/ids';

import { onTableChange } from '../../db/change-bus';
import { openNodeDatabase, type NodeTestDatabase } from '../../db/__tests__/node-database';
import { migrate } from '../../db/migrate';
import { enqueueWrite as nativeEnqueueWrite } from '../../db/write-queue';
import { enqueueWrite as webEnqueueWrite } from '../../db/write-queue.web';
import { createFakeRemote, type FakeRemote } from '../../repositories/__tests__/fake-remote';
import { createLocalUserBookRepository } from '../../repositories/user-book-repository';
import { PULL_BOOK_COLUMNS, PULL_USER_BOOK_COLUMNS, pullUserBooks, readCursor, supabasePullSource } from '../pull';
import { SYNC_SCHEMA_VERSION } from '../schema-version';

const mockSupabase: { client: unknown } = { client: null };
jest.mock('../../supabase/client', () => ({ getSupabase: () => mockSupabase.client }));

const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

const VARIANTS = [
  ['native (withExclusiveTransactionAsync)', nativeEnqueueWrite],
  ['web (in-memory queue + withTransactionAsync)', webEnqueueWrite],
] as const;

function bookId(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

function catalogBook(n: number) {
  return {
    id: bookId(n),
    isbn13: null,
    title: `Libro ${n}`,
    subtitle: null,
    authors: [`Autora ${n}`, 'Coautor'],
    publisher: null,
    publishedYear: 2000 + n,
    pageCount: null,
    coverUrl: null,
    language: 'es',
  };
}

async function database(): Promise<NodeTestDatabase> {
  const db = openNodeDatabase();
  await migrate(db);
  return db;
}

/** A row the server already has (saved from another phone), with its Libro in the Catálogo. */
function serverRow(
  remote: FakeRemote,
  n: number,
  values: { status?: string; deleted_at?: string | null; clock?: string; loaned_to?: string; loaned_since?: string } = {},
) {
  const clock = values.clock ?? `2026-12-30T10:00:${String(n).padStart(2, '0')}.000Z`;
  const id = userBookId(USER, bookId(n));
  remote.books.set(bookId(n), {
    id: bookId(n),
    title: `Libro ${n}`,
    published_year: 2000 + n,
    cover_url: null,
    language: 'es',
    authors: [`Autora ${n}`, 'Coautor'],
  });
  remote.rows.set(id, {
    id,
    user_id: USER,
    book_id: bookId(n),
    status: values.status ?? 'want',
    // As PostgREST sends timestamptz.
    created_at: clock.replace('Z', '+00:00'),
    client_updated_at: clock.replace('Z', '+00:00'),
    field_clock: { book_id: clock, created_at: clock, status: clock },
    server_seq: ++remote.seq,
    deleted_at: values.deleted_at ?? null,
    loaned_to: values.loaned_to ?? null,
    loaned_since: values.loaned_since ?? null,
  });
  return id;
}

describe.each(VARIANTS)('download of user_books, %s', (_name, enqueueWrite) => {
  let db: NodeTestDatabase;
  let remote: FakeRemote;

  beforeEach(async () => {
    db = await database();
    remote = createFakeRemote(USER);
  });

  const pull = (options: Partial<Parameters<typeof pullUserBooks>[0]> = {}) =>
    pullUserBooks({ db, userId: USER, enqueueWrite, source: remote.source, ...options });

  const repository = () => createLocalUserBookRepository(db, USER, enqueueWrite);

  async function outboxCount(): Promise<number> {
    return Number((await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM outbox', []))!.n);
  }

  it('brings a Libro created by hand as pending and the Reader’s; once approved it replaces it (2.9)', async () => {
    serverRow(remote, 1);
    remote.books.set(bookId(1), { ...remote.books.get(bookId(1))!, moderation_status: 'pending', created_by: USER.toUpperCase() });
    expect(await pull()).toMatchObject({ ok: true });
    expect(await repository().getCatalogBook(bookId(1))).toMatchObject({
      ok: true,
      value: { moderationStatus: 'pending', createdBy: USER },
    });
    // Reviewed on the server: the next download asks for it again and keeps the new moderation.
    remote.books.set(bookId(1), { ...remote.books.get(bookId(1))!, moderation_status: 'approved', created_by: USER });
    expect(await pull()).toMatchObject({ ok: true });
    expect(await repository().getCatalogBook(bookId(1))).toMatchObject({ ok: true, value: { moderationStatus: 'approved' } });
    // Approved: never asked again.
    const reads = remote.bookReads.length;
    await pull();
    expect(remote.bookReads.length).toBe(reads);
  });

  it('brings a whole Biblioteca to a new phone, page by page, with its Libros and authors', async () => {
    for (let n = 1; n <= 5; n += 1) serverRow(remote, n, { status: n === 3 ? 'read' : 'want' });
    const heard: string[] = [];
    const offs = [
      onTableChange('user_books', () => heard.push('user_books')),
      onTableChange('books', () => heard.push('books')),
    ];
    const cursors: (number | null)[] = [];
    try {
      expect(await pull({ pageSize: 2, onCursorRead: (cursor) => cursors.push(cursor) })).toEqual({
        ok: true,
        value: { pulled: 5, skipped: 0 },
      });
    } finally {
      for (const off of offs) off();
    }
    expect(cursors).toEqual([null]);
    expect(remote.userBookReads).toEqual([
      [0, 2],
      [2, 2],
      [4, 2],
      [5, 2],
    ]);
    expect(await readCursor(db)).toBe(5);
    expect(await outboxCount()).toBe(0);
    expect(heard).toEqual(expect.arrayContaining(['user_books', 'books']));

    const library = await repository().listLibrary();
    expect(library.ok && library.value.map((entry) => entry.title).sort()).toEqual(
      ['Libro 1', 'Libro 2', 'Libro 3', 'Libro 4', 'Libro 5'],
    );
    const third = library.ok ? library.value.find((entry) => entry.title === 'Libro 3') : undefined;
    expect(third).toMatchObject({ authors: ['Autora 3', 'Coautor'], publishedYear: 2003 });
    expect(third?.userBook).toMatchObject({
      status: 'read',
      serverSeq: 3,
      createdAt: '2026-12-30T10:00:03.000Z',
      fieldClock: { status: '2026-12-30T10:00:03.000Z' },
    });
  });

  it('asks only for what changed since the cursor the next time', async () => {
    serverRow(remote, 1);
    await pull();
    remote.userBookReads.length = 0;
    expect(await pull()).toEqual({ ok: true, value: { pulled: 0, skipped: 0 } });
    expect(remote.userBookReads).toEqual([[1, 100]]);
    serverRow(remote, 2);
    expect(await pull()).toEqual({ ok: true, value: { pulled: 1, skipped: 0 } });
    expect(await readCursor(db)).toBe(2);
  });

  it('marks the first download even when the server has nothing', async () => {
    expect(await readCursor(db)).toBeNull();
    const cursors: (number | null)[] = [];
    expect(await pull({ onCursorRead: (cursor) => cursors.push(cursor) })).toEqual({
      ok: true,
      value: { pulled: 0, skipped: 0 },
    });
    expect(await readCursor(db)).toBe(0);
    await pull({ onCursorRead: (cursor) => cursors.push(cursor) });
    expect(cursors).toEqual([null, 0]);
  });

  it('keeps a column with a pending change and takes the others from the server', async () => {
    const id = serverRow(remote, 1);
    await pull();
    // Here: the Estado changes (pending in the outbox). There: newer Estado and a delete.
    await repository().setStatus(bookId(1), 'reading');
    const row = remote.rows.get(id)!;
    row.status = 'abandoned';
    row.deleted_at = '2026-12-31T09:00:00+00:00';
    row.field_clock = { ...row.field_clock, status: '2026-12-31T09:00:00.000Z', deleted_at: '2026-12-31T09:00:00.000Z' };
    row.server_seq = ++remote.seq;

    await pull();
    const local = await db.getFirstAsync<Record<string, unknown>>('SELECT * FROM user_books WHERE id = ?', [id]);
    expect(local).toMatchObject({ status: 'reading', deleted_at: '2026-12-31T09:00:00.000Z', server_seq: 2 });
    const clock = JSON.parse(local!.field_clock as string) as Record<string, string>;
    expect(clock.deleted_at).toBe('2026-12-31T09:00:00.000Z');
    expect(clock.status).not.toBe('2026-12-31T09:00:00.000Z');
    // The download wrote no outbox entry: only the local change waits.
    expect(await outboxCount()).toBe(1);
  });

  it('brings the Prestado of another phone, and keeps a Prestado pending here (Historia 3.1)', async () => {
    const id = serverRow(remote, 1, { status: 'read', loaned_to: 'Ana', loaned_since: '2026-12-29' });
    await pull();
    expect(await repository().getByBookId(bookId(1))).toMatchObject({
      ok: true,
      value: { status: 'read', loan: { to: 'Ana', since: '2026-12-29' } },
    });
    // There: changed to Ana María. Here: returned (pending) — that one stays until the upload.
    await repository().clearLoan(bookId(1));
    const row = remote.rows.get(id)!;
    row.loaned_to = 'Ana María';
    row.field_clock = { ...row.field_clock, loaned_to: '2026-12-31T09:00:00.000Z', loaned_since: '2026-12-31T09:00:00.000Z' };
    row.server_seq = ++remote.seq;
    await pull();
    expect(await repository().getByBookId(bookId(1))).toMatchObject({ ok: true, value: { loan: null } });
    // Without anything pending, the server's Prestado (cleared there) wins as a whole.
    await db.runAsync('DELETE FROM outbox', []);
    row.loaned_to = null;
    row.loaned_since = null;
    row.server_seq = ++remote.seq;
    remote.rows.set(id, { ...row });
    await pull();
    const local = await db.getFirstAsync<Record<string, unknown>>(
      'SELECT loaned_to, loaned_since, field_clock FROM user_books WHERE id = ?',
      [id],
    );
    expect(local).toMatchObject({ loaned_to: null, loaned_since: null });
    expect(JSON.parse(local!.field_clock as string)).toMatchObject({ loaned_to: '2026-12-31T09:00:00.000Z' });
  });

  it('applies a remote delete (the Libro leaves the Biblioteca), unless a restore waits here', async () => {
    const first = serverRow(remote, 1);
    const second = serverRow(remote, 2, { deleted_at: '2026-12-29T10:00:00+00:00' });
    await pull();
    const library = await repository().listLibrary();
    expect(library.ok && library.value.map((entry) => entry.userBook.id)).toEqual([first]);
    expect(
      (await db.getFirstAsync<{ deleted_at: string }>('SELECT deleted_at FROM user_books WHERE id = ?', [second]))!
        .deleted_at,
    ).toBe('2026-12-29T10:00:00.000Z');

    // Saved again here (a restore, pending), while the server deletes the first one too.
    await repository().saveBook(catalogBook(2), 'own');
    const row = remote.rows.get(second)!;
    row.server_seq = ++remote.seq;
    const deleted = remote.rows.get(first)!;
    deleted.deleted_at = '2026-12-31T08:00:00+00:00';
    deleted.server_seq = ++remote.seq;
    await pull();
    const after = await repository().listLibrary();
    expect(after.ok && after.value.map((entry) => entry.userBook.id)).toEqual([second]);
  });

  it('does not ask again for a Libro already on the phone, even one without authors', async () => {
    await repository().saveBook(catalogBook(1), 'want');
    serverRow(remote, 1);
    serverRow(remote, 2);
    serverRow(remote, 3);
    // Libro 3 is on the phone without authors (a Libro may have none).
    await db.runAsync("INSERT INTO books (id, title) VALUES (?, 'Libro 3')", [bookId(3)]);
    await pull();
    expect(remote.bookReads).toEqual([[bookId(2)]]);
    await pull();
    expect(remote.bookReads).toEqual([[bookId(2)]]);
  });

  it('asks again on later downloads for a Libro that did not arrive, until it does', async () => {
    const id = serverRow(remote, 1);
    const kept = remote.books.get(bookId(1))!;
    remote.books.delete(bookId(1));
    expect(await pull()).toEqual({ ok: true, value: { pulled: 1, skipped: 0 } });
    let library = await repository().listLibrary();
    expect(library.ok && library.value).toEqual([]);
    remote.books.set(bookId(1), kept);
    // Nothing new on the server: the stranded row's Libro is still asked for.
    await pull();
    expect(remote.bookReads).toEqual([[bookId(1)], [bookId(1)]]);
    library = await repository().listLibrary();
    expect(library.ok && library.value.map((entry) => entry.userBook.id)).toEqual([id]);
  });

  it('keeps what earlier pages committed when a later one fails, and goes on from the cursor', async () => {
    for (let n = 1; n <= 4; n += 1) serverRow(remote, n);
    const fetchUserBooks = remote.source.fetchUserBooks;
    let calls = 0;
    const flaky = {
      ...remote.source,
      fetchUserBooks: async (user: string, after: number, limit: number) => {
        calls += 1;
        if (calls === 2) return { ok: false as const, error: { code: 'sync_network' as const } };
        return fetchUserBooks(user, after, limit);
      },
    };
    expect(await pull({ pageSize: 2, source: flaky })).toEqual({ ok: false, error: { code: 'sync_network' } });
    expect(await readCursor(db)).toBe(2);
    expect(Number((await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM user_books', []))!.n)).toBe(2);

    expect(await pull({ pageSize: 2, source: flaky })).toEqual({ ok: true, value: { pulled: 2, skipped: 0 } });
    expect(remote.userBookReads.at(-2)).toEqual([2, 2]);
    expect(await readCursor(db)).toBe(4);
  });

  it('does not move the cursor when the page cannot be written', async () => {
    serverRow(remote, 1);
    const fetchBooks = remote.source.fetchBooks;
    const broken = {
      ...remote.source,
      // A Libro this app cannot read (no title) is passed over.
      fetchBooks: async (ids: string[]) => {
        const answer = await fetchBooks(ids);
        return answer.ok ? { ok: true as const, value: answer.value.map((row) => ({ ...(row as object), title: 7 })) } : answer;
      },
    };
    expect(await pull({ source: broken })).toEqual({ ok: true, value: { pulled: 1, skipped: 0 } });

    serverRow(remote, 2);
    const failing = (async () => ({ ok: false, error: { code: 'db_write_failed' } })) as unknown as typeof enqueueWrite;
    expect(await pull({ enqueueWrite: failing })).toEqual({ ok: false, error: { code: 'db_unavailable' } });
    expect(await readCursor(db)).toBe(1);
  });

  it('skips rows that are not valid, and still moves past them', async () => {
    serverRow(remote, 1);
    const id = serverRow(remote, 2);
    remote.rows.get(id)!.status = 'Quiero';
    expect(await pull()).toEqual({ ok: true, value: { pulled: 1, skipped: 1 } });
    expect(await readCursor(db)).toBe(2);
  });

  it('starts over from 0 when the cursor was written by another protocol version', async () => {
    serverRow(remote, 1);
    await db.runAsync("INSERT INTO sync_cursors (table_name, cursor, schema_version) VALUES ('user_books', 9, 0)", []);
    expect(await readCursor(db)).toBe(0);
    expect(await pull()).toEqual({ ok: true, value: { pulled: 1, skipped: 0 } });
    expect(remote.userBookReads[0]).toEqual([0, 100]);
    expect(
      await db.getFirstAsync('SELECT cursor, schema_version FROM sync_cursors', []),
    ).toEqual({ cursor: 1, schema_version: SYNC_SCHEMA_VERSION });
  });

  it('fails with sync_unknown when a page does not move the cursor forward (never loops)', async () => {
    const stuck = {
      ...remote.source,
      fetchUserBooks: async () => ({ ok: true as const, value: [{ id: 'x', server_seq: 0 }] }),
    };
    const answer = await pull({ source: stuck });
    expect(!answer.ok && answer.error.code).toBe('sync_unknown');
  });

  it('keeps going past a row that clashes with another local row for the same Libro', async () => {
    await db.runAsync(
      `INSERT INTO user_books (id, user_id, book_id, status, created_at, client_updated_at)
       VALUES ('other-id', ?, ?, 'own', 'x', 'x')`,
      [USER, bookId(1)],
    );
    serverRow(remote, 1);
    serverRow(remote, 2);
    expect(await pull()).toEqual({ ok: true, value: { pulled: 1, skipped: 1 } });
    expect(await readCursor(db)).toBe(2);
    const rows = await db.getAllAsync<{ id: string }>('SELECT id FROM user_books ORDER BY id', []);
    expect(rows.map((row) => row.id)).toEqual([userBookId(USER, bookId(2)), 'other-id'].sort());
  });

  it('keeps the local book_id when the server’s would clash with another local row', async () => {
    const first = serverRow(remote, 1);
    serverRow(remote, 2);
    await pull();
    const row = remote.rows.get(first)!;
    row.book_id = bookId(2);
    row.status = 'read';
    row.server_seq = ++remote.seq;
    expect(await pull()).toEqual({ ok: true, value: { pulled: 1, skipped: 0 } });
    expect(await db.getFirstAsync('SELECT book_id, status FROM user_books WHERE id = ?', [first])).toEqual({
      book_id: bookId(1),
      status: 'read',
    });
  });

  it('reports the server’s failures with the sync codes', async () => {
    remote.offline = true;
    expect(await pull()).toEqual({ ok: false, error: { code: 'sync_network' } });
    expect(await readCursor(db)).toBeNull();
  });
});

describe('download over Supabase (PostgREST)', () => {
  afterEach(() => {
    mockSupabase.client = null;
  });

  /** A PostgREST query builder that records its calls and answers `answer`. */
  function client(answer: { data: unknown; error: unknown; status: number } | Error) {
    const calls: [string, ...unknown[]][] = [];
    const builder: Record<string, unknown> = {};
    for (const name of ['select', 'eq', 'gt', 'order', 'limit', 'in', 'abortSignal']) {
      builder[name] = (...args: unknown[]) => {
        calls.push([name, ...args]);
        return builder;
      };
    }
    builder.then = (resolve: (value: unknown) => unknown, reject: (cause: unknown) => unknown) =>
      answer instanceof Error ? Promise.reject(answer).then(resolve, reject) : Promise.resolve(answer).then(resolve, reject);
    mockSupabase.client = {
      from: (table: string) => {
        calls.push(['from', table]);
        return builder;
      },
    };
    return calls;
  }

  it('asks for the Reader’s rows after the cursor, in server_seq order, with a limit', async () => {
    const calls = client({ data: [{ id: 'a' }], error: null, status: 200 });
    expect(await supabasePullSource.fetchUserBooks(USER, 7, 50)).toEqual({ ok: true, value: [{ id: 'a' }] });
    expect(calls.filter(([name]) => name !== 'abortSignal' && name !== 'select')).toEqual([
      ['from', 'user_books'],
      ['eq', 'user_id', USER],
      ['gt', 'server_seq', 7],
      ['order', 'server_seq', { ascending: true }],
      ['limit', 50],
    ]);
  });

  it('asks for the Prestado columns too (Historia 3.1)', () => {
    expect(PULL_USER_BOOK_COLUMNS).toContain('loaned_to');
    expect(PULL_USER_BOOK_COLUMNS).toContain('loaned_since');
  });

  it('asks for the Libros by id with their authors in order', async () => {
    const calls = client({ data: [], error: null, status: 200 });
    await supabasePullSource.fetchBooks(['b1', 'b2']);
    expect(calls).toContainEqual(['from', 'books']);
    expect(calls).toContainEqual(['select', PULL_BOOK_COLUMNS]);
    expect(PULL_BOOK_COLUMNS).toContain('book_authors(position, authors(name))');
    expect(calls).toContainEqual(['in', 'id', ['b1', 'b2']]);
  });

  it('sorts failures into sync codes: 401 → sync_session, no answer → sync_network, else sync_unknown', async () => {
    client({ data: null, error: { message: 'JWT expired' }, status: 401 });
    expect(await supabasePullSource.fetchUserBooks(USER, 0, 1)).toMatchObject({ ok: false, error: { code: 'sync_session' } });
    client({ data: null, error: { message: 'Failed to fetch' }, status: 0 });
    expect(await supabasePullSource.fetchBooks(['b'])).toMatchObject({ ok: false, error: { code: 'sync_network' } });
    client(new TypeError('Failed to fetch'));
    expect(await supabasePullSource.fetchUserBooks(USER, 0, 1)).toMatchObject({ ok: false, error: { code: 'sync_network' } });
    client({ data: null, error: { message: 'boom' }, status: 500 });
    expect(await supabasePullSource.fetchUserBooks(USER, 0, 1)).toMatchObject({ ok: false, error: { code: 'sync_unknown' } });
    client({ data: { not: 'a list' }, error: null, status: 200 });
    expect(await supabasePullSource.fetchUserBooks(USER, 0, 1)).toMatchObject({ ok: false, error: { code: 'sync_unknown' } });
  });

  it('answers sync_unknown without Supabase configured', async () => {
    expect(await supabasePullSource.fetchBooks(['b'])).toMatchObject({ ok: false, error: { code: 'sync_unknown' } });
  });
});
