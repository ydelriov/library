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
import { pullUserBooks, readCursor } from '../pull';

jest.mock('../../supabase/client', () => ({ getSupabase: () => null }));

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
  values: { status?: string; deleted_at?: string | null; clock?: string } = {},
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
        value: { pulled: 5 },
      });
    } finally {
      for (const off of offs) off();
    }
    expect(cursors).toEqual([null]);
    expect(remote.userBookReads).toEqual([
      [0, 2],
      [2, 2],
      [4, 2],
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
    expect(await pull()).toEqual({ ok: true, value: { pulled: 0 } });
    expect(remote.userBookReads).toEqual([[1, 100]]);
    serverRow(remote, 2);
    expect(await pull()).toEqual({ ok: true, value: { pulled: 1 } });
    expect(await readCursor(db)).toBe(2);
  });

  it('marks the first download even when the server has nothing', async () => {
    expect(await readCursor(db)).toBeNull();
    const cursors: (number | null)[] = [];
    expect(await pull({ onCursorRead: (cursor) => cursors.push(cursor) })).toEqual({ ok: true, value: { pulled: 0 } });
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
    await repository().setStatus(bookId(2), 'own');
    const row = remote.rows.get(second)!;
    row.server_seq = ++remote.seq;
    const deleted = remote.rows.get(first)!;
    deleted.deleted_at = '2026-12-31T08:00:00+00:00';
    deleted.server_seq = ++remote.seq;
    await pull();
    const after = await repository().listLibrary();
    expect(after.ok && after.value.map((entry) => entry.userBook.id)).toEqual([second]);
  });

  it('does not ask again for a Libro already on the phone, unless its authors are missing', async () => {
    await repository().saveBook(catalogBook(1), 'want');
    serverRow(remote, 1);
    serverRow(remote, 2);
    serverRow(remote, 3);
    // Libro 3 is on the phone without authors.
    await db.runAsync("INSERT INTO books (id, title) VALUES (?, 'Libro 3')", [bookId(3)]);
    await pull();
    expect(remote.bookReads).toEqual([[bookId(2), bookId(3)]]);
    const library = await repository().listLibrary();
    expect(library.ok && library.value.find((entry) => entry.title === 'Libro 3')?.authors).toEqual([
      'Autora 3',
      'Coautor',
    ]);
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

    expect(await pull({ pageSize: 2, source: flaky })).toEqual({ ok: true, value: { pulled: 2 } });
    expect(remote.userBookReads.at(-2)).toEqual([2, 2]);
    expect(await readCursor(db)).toBe(4);
  });

  it('does not move the cursor when the page cannot be written', async () => {
    serverRow(remote, 1);
    const fetchBooks = remote.source.fetchBooks;
    const broken = {
      ...remote.source,
      // A Libro the local copy refuses (no title): the transaction fails as a whole.
      fetchBooks: async (ids: string[]) => {
        const answer = await fetchBooks(ids);
        return answer.ok ? { ok: true as const, value: answer.value.map((row) => ({ ...(row as object), title: 7 })) } : answer;
      },
    };
    // An invalid Libro is skipped; the row is still merged.
    expect(await pull({ source: broken })).toEqual({ ok: true, value: { pulled: 1 } });

    serverRow(remote, 2);
    const failing = (async () => ({ ok: false, error: { code: 'db_write_failed' } })) as unknown as typeof enqueueWrite;
    let calls = 0;
    const partlyBroken = ((target: NodeTestDatabase, mutation: Parameters<typeof enqueueWrite>[1]) => {
      calls += 1;
      // Reading the cursor and the missing Libros works; writing the page fails.
      return calls >= 3 ? failing(target, mutation) : enqueueWrite(target, mutation);
    }) as typeof enqueueWrite;
    const failed = await pull({ enqueueWrite: partlyBroken });
    expect(failed.ok).toBe(false);
    expect(!failed.ok && failed.error.code).toBe('db_unavailable');
    expect(await readCursor(db)).toBe(1);
  });

  it('skips rows that are not valid, and still moves past them', async () => {
    serverRow(remote, 1);
    const id = serverRow(remote, 2);
    remote.rows.get(id)!.status = 'Quiero';
    expect(await pull()).toEqual({ ok: true, value: { pulled: 1 } });
    expect(await readCursor(db)).toBe(2);
  });

  it('reports the server’s failures with the sync codes', async () => {
    remote.offline = true;
    expect(await pull()).toEqual({ ok: false, error: { code: 'sync_network' } });
    expect(await readCursor(db)).toBeNull();
  });
});
