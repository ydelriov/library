// The online Biblioteca (browsers without crossOriginIsolated): reads user_books from Supabase and
// writes through sync_push with the same entry the outbox would send. Supabase is a fake server
// (fake-remote.ts) that applies entries with LWW per column.
import type { CatalogBook } from '@/domain/catalog';
import { userBookId } from '@/domain/ids';

import { onTableChange } from '../../db/change-bus';
import type { SyncedTable } from '../../db/write-queue-core';
import { getSyncFlags, onAccountDeleted, resetSyncFlags } from '../../sync/status';
import type { SubmitBook } from '../../sync/submit';
import { createOnlineUserBookRepository } from '../user-book-repository.online';
import { createFakeRemote, type FakeRemote } from './fake-remote';

const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

const mockSupabase: { remote: FakeRemote | null } = { remote: null };

jest.mock('../../supabase/client', () => ({
  getSupabase: () => mockSupabase.remote?.client ?? null,
}));

const BOOK: CatalogBook = {
  id: '41149475-6937-55D4-8678-44AAEA2D66B2',
  isbn13: '9789584271136',
  title: 'Lo que no tiene nombre',
  subtitle: null,
  authors: ['Piedad Bonnett'],
  publisher: 'Alfaguara',
  publishedYear: 2013,
  pageCount: 136,
  coverUrl: null,
  language: 'es',
};
const BOOK_ID = BOOK.id.toLowerCase();
const ROW = userBookId(USER, BOOK_ID);

let remote: FakeRemote;
let clock: number;

beforeEach(() => {
  remote = createFakeRemote(USER);
  remote.books.set(BOOK_ID, {
    id: BOOK_ID,
    title: BOOK.title,
    published_year: 2013,
    cover_url: 'https://books.example/c.jpg',
    language: 'es',
    authors: ['Héctor Abad Faciolince', 'Piedad Bonnett'],
  });
  mockSupabase.remote = remote;
  clock = Date.parse('2026-12-31T10:00:00.000Z');
  resetSyncFlags();
});

function repository() {
  return createOnlineUserBookRepository(USER, { now: () => clock });
}

describe('createOnlineUserBookRepository', () => {
  it('saves a new Libro with one sync_push entry, like the outbox, and lists it from the server', async () => {
    const heard: string[] = [];
    const off = onTableChange('user_books', () => heard.push('user_books'));
    try {
      const saved = await repository().saveBook(BOOK, 'own');
      expect(saved).toEqual({ ok: true, value: { userBookId: ROW, change: 'created' } });
      expect(heard).toEqual(['user_books']);
    } finally {
      off();
    }
    const at = '2026-12-31T10:00:00.000Z';
    expect(remote.pushes).toEqual([
      [
        {
          seq: 1,
          table: 'user_books',
          row_id: ROW,
          op: 'upsert',
          columns: { user_id: USER, book_id: BOOK_ID, created_at: at, status: 'own' },
          field_clock: { user_id: at, book_id: at, created_at: at, status: at },
        },
      ],
    ]);
    const library = await repository().listLibrary();
    expect(library).toEqual({
      ok: true,
      value: [
        expect.objectContaining({
          title: 'Lo que no tiene nombre',
          authors: ['Héctor Abad Faciolince', 'Piedad Bonnett'],
          publishedYear: 2013,
          coverUrl: 'https://books.example/c.jpg',
          language: 'es',
          userBook: expect.objectContaining({ id: ROW, status: 'own', bookId: BOOK_ID }),
        }),
      ],
    });
    expect(await repository().getByBookId(BOOK.id)).toMatchObject({ ok: true, value: { status: 'own' } });
  });

  it('changes only the Estado, says unchanged without a call, and restores a removed Libro', async () => {
    const repo = repository();
    await repo.saveBook(BOOK, 'want');
    clock += 1000;
    expect(await repo.setStatus(BOOK.id, 'read')).toMatchObject({ ok: true, value: { change: 'status' } });
    expect(remote.pushes[1][0]).toMatchObject({ op: 'upsert', columns: { status: 'read' } });
    expect(await repo.saveBook(BOOK, 'read')).toMatchObject({ ok: true, value: { change: 'unchanged' } });
    expect(remote.pushes).toHaveLength(2);

    remote.rows.get(ROW)!.deleted_at = '2026-12-31T11:00:00.000Z';
    expect(await repo.getByBookId(BOOK.id)).toEqual({ ok: true, value: null });
    // setStatus never restores (nor creates): only an existing row changes.
    expect(await repo.setStatus(BOOK.id, 'own')).toMatchObject({ ok: false, error: { code: 'library_row_missing' } });
    expect(remote.pushes).toHaveLength(2);
    clock += 1000;
    expect(await repo.saveBook(BOOK, 'own')).toMatchObject({ ok: true, value: { change: 'restored' } });
    expect(remote.pushes[2][0]).toMatchObject({ op: 'restore', columns: { status: 'own', deleted_at: null } });
  });

  it('removes a Libro with one delete entry (Historia 2.8), and adding it again restores the same row', async () => {
    const repo = repository();
    await repo.saveBook(BOOK, 'read');
    clock += 1000;
    const heard: string[] = [];
    const off = onTableChange('user_books', () => heard.push('user_books'));
    try {
      expect(await repo.removeFromLibrary(BOOK.id)).toEqual({ ok: true, value: { userBookId: ROW, change: 'removed' } });
    } finally {
      off();
    }
    expect(heard).toEqual(['user_books']);
    const at = '2026-12-31T10:00:01.000Z';
    expect(remote.pushes[1]).toEqual([
      { seq: 1, table: 'user_books', row_id: ROW, op: 'delete', columns: { deleted_at: at }, field_clock: { deleted_at: at } },
    ]);
    expect(remote.rows.get(ROW)!.deleted_at).toBe(at);
    expect(await repo.getByBookId(BOOK.id)).toEqual({ ok: true, value: null });
    expect(await repo.listLibrary()).toEqual({ ok: true, value: [] });
    // Already removed: nothing is sent.
    expect(await repo.removeFromLibrary(BOOK.id)).toMatchObject({ ok: false, error: { code: 'library_row_missing' } });
    expect(remote.pushes).toHaveLength(2);

    clock += 1000;
    expect(await repo.saveBook(BOOK, 'want')).toEqual({ ok: true, value: { userBookId: ROW, change: 'restored' } });
    expect(remote.pushes[2]).toEqual([
      expect.objectContaining({
        row_id: ROW,
        op: 'restore',
        columns: { status: 'want', deleted_at: null, loaned_to: null, loaned_since: null },
      }),
    ]);
    expect(remote.rows.size).toBe(1);
    expect(await repo.getByBookId(BOOK.id)).toMatchObject({ ok: true, value: { id: ROW, status: 'want' } });
  });

  it('removing fails with sync_network without connection, and the Libro stays', async () => {
    await repository().saveBook(BOOK, 'own');
    remote.offline = true;
    expect(await repository().removeFromLibrary(BOOK.id)).toMatchObject({ ok: false, error: { code: 'sync_network' } });
    remote.offline = false;
    expect(remote.rows.get(ROW)!.deleted_at).toBeNull();
  });

  it('removes the live children in the same batch, first; a rejected entry fails the removal', async () => {
    const CHILD = 'test_children' as SyncedTable;
    const children = new Map<string, { id: string; field_clock: Record<string, string> } & Record<string, unknown>>();
    remote.children.set(CHILD, children);
    const repo = createOnlineUserBookRepository(USER, { now: () => clock, childTables: [CHILD] });
    await repo.saveBook(BOOK, 'own');
    children.set('child-live', { id: 'child-live', user_id: USER, user_book_id: ROW, deleted_at: null, field_clock: {} });
    children.set('child-gone', { id: 'child-gone', user_id: USER, user_book_id: ROW, deleted_at: 'x', field_clock: {} });
    const heard: string[] = [];
    const offs = [
      onTableChange('user_books', () => heard.push('user_books')),
      onTableChange(CHILD as never, () => heard.push(CHILD)),
    ];
    clock += 1000;
    remote.rejectSeq = 2;
    try {
      expect(await repo.removeFromLibrary(BOOK.id)).toMatchObject({ ok: false, error: { code: 'sync_rejected' } });
    } finally {
      for (const off of offs) off();
    }
    expect(remote.pushes[1].map((entry) => [entry.seq, entry.table, entry.row_id, entry.op])).toEqual([
      [1, CHILD, 'child-live', 'delete'],
      [2, 'user_books', ROW, 'delete'],
    ]);
    expect(remote.rows.get(ROW)!.deleted_at).toBeNull();
    // The child's removal may have landed: every table of the batch is read again.
    expect(heard.sort()).toEqual([CHILD, 'user_books']);

    remote.rejectSeq = null;
    clock += 1000;
    expect(await repo.removeFromLibrary(BOOK.id)).toMatchObject({ ok: true, value: { change: 'removed' } });
    // The child removed earlier was already gone: only the row goes this time.
    expect(remote.pushes[2].map((entry) => [entry.table, entry.row_id])).toEqual([['user_books', ROW]]);
    expect(remote.rows.get(ROW)!.deleted_at).toBe(remote.pushes[2][0].columns.deleted_at);
  });

  it('a link that is not an id reads as nothing, without asking the server', async () => {
    expect(await repository().getByBookId('not:an-id')).toEqual({ ok: true, value: null });
    expect(await repository().removeFromLibrary('')).toMatchObject({ ok: false, error: { code: 'library_row_missing' } });
    expect(remote.pushes).toHaveLength(0);
  });

  it('reads a Libro of the Catálogo from the server, or null', async () => {
    expect(await repository().getCatalogBook(BOOK.id)).toEqual({
      ok: true,
      value: {
        id: BOOK_ID,
        isbn13: null,
        title: BOOK.title,
        subtitle: null,
        authors: ['Héctor Abad Faciolince', 'Piedad Bonnett'],
        publisher: null,
        publishedYear: 2013,
        pageCount: null,
        coverUrl: 'https://books.example/c.jpg',
        language: 'es',
        moderationStatus: null,
        createdBy: null,
      },
    });
    expect(await repository().getCatalogBook('00000000-0000-5000-8000-000000000000')).toEqual({ ok: true, value: null });
  });

  it('fails with sync_network without connection, and writes nothing', async () => {
    remote.offline = true;
    expect(await repository().saveBook(BOOK, 'own')).toMatchObject({ ok: false, error: { code: 'sync_network' } });
    expect(await repository().listLibrary()).toMatchObject({ ok: false, error: { code: 'sync_network' } });
    remote.offline = false;
    expect(remote.rows.size).toBe(0);
  });

  it('fails with sync_rejected when the server refuses the change', async () => {
    remote.reject = 'book_not_found';
    expect(await repository().saveBook(BOOK, 'own')).toMatchObject({ ok: false, error: { code: 'sync_rejected' } });
  });

  it('says the change did not land when the server answers stale, and the hooks read again', async () => {
    await repository().saveBook(BOOK, 'want');
    // Another phone wrote a newer Estado meanwhile.
    remote.rows.get(ROW)!.field_clock = { status: '2027-01-01T00:00:00.000Z' };
    const heard: string[] = [];
    const off = onTableChange('user_books', () => heard.push('user_books'));
    try {
      clock += 1000;
      expect(await repository().setStatus(BOOK.id, 'read')).toMatchObject({
        ok: false,
        error: { code: 'sync_rejected' },
      });
    } finally {
      off();
    }
    expect(heard).toEqual(['user_books']);
    expect(remote.rows.get(ROW)!.status).toBe('want');
  });

  it('marks the app outdated on app_outdated', async () => {
    remote.code = 'app_outdated';
    expect(await repository().saveBook(BOOK, 'own')).toMatchObject({ ok: false, error: { code: 'app_outdated' } });
    expect(getSyncFlags().appOutdated).toBe(true);
  });

  it('reports the deleted account on account_deleted', async () => {
    remote.code = 'account_deleted';
    const deleted: string[] = [];
    const off = onAccountDeleted((userId) => deleted.push(userId));
    try {
      expect(await repository().saveBook(BOOK, 'own')).toMatchObject({
        ok: false,
        error: { code: 'account_deleted' },
      });
    } finally {
      off();
    }
    expect(deleted).toEqual([USER]);
  });
});

describe('Prestado online (Historia 3.1)', () => {
  const ANA = { to: 'Ana', since: '2026-12-30' };
  const lastColumns = () => remote.pushes.at(-1)?.[0].columns;

  it('marks, changes and returns through sync_push with both columns in one entry', async () => {
    await repository().saveBook(BOOK, 'read');
    clock += 1000;
    expect(await repository().setLoan(BOOK_ID, ANA)).toEqual({
      ok: true,
      value: { userBookId: ROW, change: 'loaned', previous: null },
    });
    expect(lastColumns()).toEqual({ loaned_to: 'Ana', loaned_since: '2026-12-30' });
    expect(remote.pushes.at(-1)?.[0].field_clock).toEqual({
      loaned_to: '2026-12-31T10:00:01.000Z',
      loaned_since: '2026-12-31T10:00:01.000Z',
    });
    expect(await repository().getByBookId(BOOK_ID)).toMatchObject({ ok: true, value: { loan: ANA } });
    const pushes = remote.pushes.length;
    expect(await repository().setLoan(BOOK_ID, ANA)).toMatchObject({ ok: true, value: { change: 'unchanged' } });
    expect(remote.pushes.length).toBe(pushes);
    clock += 1000;
    expect(await repository().clearLoan(BOOK_ID)).toMatchObject({ ok: true, value: { change: 'returned', previous: ANA } });
    expect(lastColumns()).toEqual({ loaned_to: null, loaned_since: null });
    const library = await repository().listLibrary();
    expect(library.ok && library.value[0].userBook.loan).toBeNull();
  });

  it('refuses in Quiero (loan_not_allowed) or an invalid one (loan_invalid), without a call', async () => {
    await repository().saveBook(BOOK, 'want');
    const pushes = remote.pushes.length;
    expect(await repository().setLoan(BOOK_ID, ANA)).toMatchObject({ ok: false, error: { code: 'loan_not_allowed' } });
    expect(await repository().setLoan(BOOK_ID, { to: '', since: ANA.since })).toMatchObject({
      ok: false,
      error: { code: 'loan_invalid' },
    });
    expect(remote.pushes.length).toBe(pushes);
  });

  it('moving to Abandonado clears the Prestado in the same entry, and the undo writes both back', async () => {
    await repository().saveBook(BOOK, 'own');
    clock += 1000;
    await repository().setLoan(BOOK_ID, ANA);
    clock += 1000;
    expect(await repository().setStatus(BOOK_ID, 'abandoned')).toEqual({
      ok: true,
      value: { userBookId: ROW, change: 'status', clearedLoan: ANA },
    });
    expect(lastColumns()).toEqual({ status: 'abandoned', loaned_to: null, loaned_since: null });
    clock += 1000;
    expect(await repository().setStatus(BOOK_ID, 'own', { restoreLoan: ANA })).toEqual({ ok: true, value: { userBookId: ROW, change: 'status' } });
    expect(lastColumns()).toEqual({ status: 'own', loaned_to: 'Ana', loaned_since: '2026-12-30' });
    expect(await repository().getByBookId(BOOK_ID)).toMatchObject({ ok: true, value: { status: 'own', loan: ANA } });
  });

  it('removing clears the Prestado in the same entry; coming back in Tengo or Quiero brings none', async () => {
    await repository().saveBook(BOOK, 'read');
    clock += 1000;
    await repository().setLoan(BOOK_ID, ANA);
    clock += 1000;
    await repository().removeFromLibrary(BOOK_ID);
    expect(lastColumns()).toEqual({ deleted_at: '2026-12-31T10:00:02.000Z', loaned_to: null, loaned_since: null });
    expect(remote.rows.get(ROW)).toMatchObject({ loaned_to: null, loaned_since: null });
    clock += 1000;
    expect(await repository().saveBook(BOOK, 'own')).toEqual({ ok: true, value: { userBookId: ROW, change: 'restored' } });
    expect(await repository().getByBookId(BOOK_ID)).toMatchObject({ ok: true, value: { status: 'own', loan: null } });

    // Removed by an old app (the Prestado kept on the server): back in Quiero, said as cleared.
    Object.assign(remote.rows.get(ROW)!, { deleted_at: '2026-12-31T11:00:00.000Z', loaned_to: 'Ana', loaned_since: ANA.since });
    clock += 1000;
    expect(await repository().saveBook(BOOK, 'want')).toEqual({
      ok: true,
      value: { userBookId: ROW, change: 'restored', clearedLoan: ANA },
    });
    expect(lastColumns()).toEqual({ status: 'want', deleted_at: null, loaned_to: null, loaned_since: null });
  });

  it('fails with sync_network without connection, and the Prestado stays', async () => {
    await repository().saveBook(BOOK, 'own');
    remote.offline = true;
    expect(await repository().setLoan(BOOK_ID, ANA)).toMatchObject({ ok: false, error: { code: 'sync_network' } });
    remote.offline = false;
    expect(await repository().getByBookId(BOOK_ID)).toMatchObject({ ok: true, value: { loan: null } });
  });
});

describe('creating a Libro by hand online (Historia 2.9)', () => {
  const INPUT = { title: 'Cartas', authors: ['Ana Pérez'], publisher: null, isbn13: '9786287641013', pageCount: null };
  const PHOTO = 'data:image/jpeg;base64,/9j/';

  function online(options: {
    submit?: SubmitBook;
    owner?: string | null;
    upload?: 'uploaded' | 'rejected' | 'offline';
  } = {}) {
    const calls: string[] = [];
    const repo = createOnlineUserBookRepository(USER, {
      now: () => clock,
      push: async (entries) => {
        calls.push('push');
        return remote.push(entries);
      },
      submit:
        options.submit ??
        (async (request) => {
          calls.push('submit');
          return {
            ok: true,
            value: {
              kind: 'accepted',
              book: {
                id: request.id,
                isbn13: request.isbn,
                title: request.title,
                subtitle: null,
                authors: request.authors,
                publisher: null,
                publishedYear: null,
                pageCount: null,
                coverUrl: null,
                language: null,
                moderationStatus: options.owner === null ? 'approved' : 'pending',
                createdBy: options.owner === undefined ? USER : options.owner,
              },
            },
          };
        }),
      upload: async () => {
        calls.push('upload');
        if (options.upload === 'offline') return { ok: false, error: { code: 'sync_network' } };
        return { ok: true, value: options.upload ?? 'uploaded' };
      },
    });
    return { repo, calls };
  }

  it('calls book-submit, then sync_push, then uploads the photo and sends the Libro again with it', async () => {
    const { repo, calls } = online();
    const created = await repo.createCommunityBook(INPUT, 'own', PHOTO);
    expect(created).toMatchObject({ ok: true, value: { change: 'created', coverFailed: false } });
    expect(calls).toEqual(['submit', 'push', 'upload', 'submit']);
    expect([...remote.rows.values()].map((row) => row.status)).toEqual(['own']);
  });

  it('a photo that could not be uploaded leaves the Libro saved, and says so', async () => {
    const { repo } = online({ upload: 'offline' });
    expect(await repo.createCommunityBook(INPUT, 'want', PHOTO)).toMatchObject({ ok: true, value: { coverFailed: true } });
  });

  it('an existing Libro that is not the Reader’s gets no photo, and the Reader is told', async () => {
    const { repo, calls } = online({ owner: null });
    expect(await repo.createCommunityBook(INPUT, 'want', PHOTO)).toMatchObject({ ok: true, value: { coverFailed: true } });
    expect(calls).toEqual(['submit', 'push']);
  });

  it('without ISBN, a retry uses the same id (never a second Libro)', async () => {
    const ids: string[] = [];
    let first = true;
    const { repo } = online({
      submit: async (request) => {
        ids.push(request.id);
        if (first) {
          first = false;
          return { ok: false, error: { code: 'sync_network' } };
        }
        return { ok: true, value: { kind: 'accepted', book: { id: request.id, isbn13: null, title: 'x', subtitle: null, authors: [], publisher: null, publishedYear: null, pageCount: null, coverUrl: null, language: null } } };
      },
    });
    const input = { ...INPUT, isbn13: null, id: '0190f5b4-0000-7000-8000-0000000000aa' };
    await repo.createCommunityBook(input, 'want', null);
    await repo.createCommunityBook(input, 'want', null);
    expect(ids).toEqual([input.id, input.id]);
  });

  it('another Reader’s Libro in review, or too many today: says so, nothing written', async () => {
    const review = online({ submit: async () => ({ ok: true, value: { kind: 'waiting', code: 'book_in_review' } }) });
    expect(await review.repo.createCommunityBook(INPUT, 'want', null)).toMatchObject({
      ok: false,
      error: { code: 'book_in_review' },
    });
    const limited = online({ submit: async () => ({ ok: true, value: { kind: 'waiting', code: 'rate_limited' } }) });
    expect(await limited.repo.createCommunityBook(INPUT, 'want', null)).toMatchObject({
      ok: false,
      error: { code: 'book_rate_limited' },
    });
    expect(remote.rows.size).toBe(0);
  });

  it('a refused Libro is book_rejected and nothing is written; no connection is sync_network', async () => {
    const refused = online({ submit: async () => ({ ok: true, value: { kind: 'rejected', code: 'book_unavailable' } }) });
    expect(await refused.repo.createCommunityBook(INPUT, 'want', null)).toMatchObject({
      ok: false,
      error: { code: 'book_rejected' },
    });
    const offline = online({ submit: async () => ({ ok: false, error: { code: 'sync_network' } }) });
    expect(await offline.repo.createCommunityBook(INPUT, 'want', null)).toMatchObject({
      ok: false,
      error: { code: 'sync_network' },
    });
    expect(refused.calls).toEqual([]);
    expect(remote.rows.size).toBe(0);
  });
});
