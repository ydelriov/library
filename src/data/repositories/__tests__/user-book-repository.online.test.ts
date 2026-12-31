// The online Biblioteca (browsers without crossOriginIsolated): reads user_books from Supabase and
// writes through sync_push with the same entry the outbox would send. Supabase is a fake server
// (fake-remote.ts) that applies entries with LWW per column.
import type { CatalogBook } from '@/domain/catalog';
import { userBookId } from '@/domain/ids';

import { onTableChange } from '../../db/change-bus';
import { getSyncFlags, onAccountDeleted, resetSyncFlags } from '../../sync/status';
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
      expect.objectContaining({ row_id: ROW, op: 'restore', columns: { status: 'want', deleted_at: null } }),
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
