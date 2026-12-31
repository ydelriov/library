// Libros created by hand (Historia 2.9) through the outbox and the engine, over a real SQLite
// database (node:sqlite adapter) with both variants of the write queue: `books`/`submit` goes to
// book-submit before the `user_books` entries that reference it, the photo after; a submit refused
// for good takes its dependents to `outbox_dead`; a transient failure leaves everything in place.
import type { CatalogBook } from '@/domain/catalog';
import { bookIdFromIsbn13, isUuidV7 } from '@/domain/ids';
import { appError, err, ok, type Result } from '@/domain/result';

import { openNodeDatabase, type NodeTestDatabase } from '../../db/__tests__/node-database';
import { migrate } from '../../db/migrate';
import { enqueueWrite as nativeEnqueueWrite } from '../../db/write-queue';
import { enqueueWrite as webEnqueueWrite } from '../../db/write-queue.web';
import type { UploadCover } from '../../media/covers';
import { createFakeRemote, type FakeRemote } from '../../repositories/__tests__/fake-remote';
import { createLocalUserBookRepository } from '../../repositories/user-book-repository';
import { createSyncEngine, type SyncEngineOptions } from '../engine';
import type { SubmitBook, SubmitRequest, SubmitResponse } from '../submit';

jest.mock('../../supabase/client', () => ({ getSupabase: () => null }));

const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const ISBN = '9786287641013';
const BOOK_ID = bookIdFromIsbn13(ISBN);
const PHOTO = 'data:image/jpeg;base64,/9j/4AAQ';

const VARIANTS = [
  ['native', nativeEnqueueWrite],
  ['web', webEnqueueWrite],
] as const;

const INPUT = {
  title: 'Cartas a un joven',
  authors: ['Ana Pérez'],
  publisher: 'Editorial Local',
  isbn13: ISBN,
  pageCount: 210,
};

/** What book-submit answers for a new Libro: it as stored, pending and the Reader's. */
function stored(request: SubmitRequest, overrides: Partial<CatalogBook> = {}): CatalogBook {
  return {
    id: request.id,
    isbn13: request.isbn,
    title: request.title,
    subtitle: null,
    authors: request.authors,
    publisher: request.publisher,
    publishedYear: null,
    pageCount: request.pageCount,
    coverUrl: request.hasCover ? `https://p.supabase.co/storage/v1/object/authenticated/covers/${request.id}.jpg` : null,
    language: null,
    moderationStatus: 'pending',
    createdBy: USER,
    ...overrides,
  };
}

describe.each(VARIANTS)('Libros created by hand through the outbox, %s queue', (_name, enqueueWrite) => {
  let db: NodeTestDatabase;
  let remote: FakeRemote;
  let calls: string[];
  let requests: SubmitRequest[];
  let uploads: [string, string][];
  let tracked: [string, Record<string, unknown>][];
  let answer: (request: SubmitRequest) => Result<SubmitResponse>;
  let uploadAnswer: Result<'uploaded' | 'rejected'>;

  beforeEach(async () => {
    db = openNodeDatabase();
    await migrate(db);
    remote = createFakeRemote(USER);
    // The fake server knows the Libro once it is submitted (sync_push checks it exists).
    calls = [];
    requests = [];
    uploads = [];
    tracked = [];
    answer = (request) => ok({ kind: 'accepted', book: stored(request) });
    uploadAnswer = ok('uploaded');
  });

  const submit: SubmitBook = async (request) => {
    calls.push(`submit:${request.id}`);
    requests.push(request);
    return answer(request);
  };
  const uploadCover: UploadCover = async (bookId, dataUri) => {
    calls.push(`upload:${bookId}`);
    uploads.push([bookId, dataUri]);
    return uploadAnswer;
  };

  function engine(options: Partial<SyncEngineOptions> = {}) {
    return createSyncEngine({
      getTarget: () => ({ db, userId: USER }),
      enqueueWrite,
      push: async (entries) => {
        calls.push(`push:${entries.map((entry) => entry.table).join(',')}`);
        return remote.push(entries);
      },
      submit,
      uploadCover,
      onAppOutdated: () => {},
      onAccountDeleted: async () => {},
      track: ((event: string, properties: Record<string, unknown>) => tracked.push([event, properties])) as never,
      setTimer: () => 0 as unknown as ReturnType<typeof setTimeout>,
      clearTimer: () => {},
      random: () => 1,
      ...options,
    });
  }

  const repository = () => createLocalUserBookRepository(db, USER, enqueueWrite);

  async function outbox(): Promise<{ table: string; op: string; row_id: string; columns: string }[]> {
    return db.getAllAsync('SELECT "table", op, row_id, columns FROM outbox ORDER BY seq', []);
  }

  async function dead(): Promise<{ table: string; error_code: string }[]> {
    return db.getAllAsync('SELECT "table", error_code FROM outbox_dead ORDER BY seq', []);
  }

  it('saves the Libro at once with its id v5 and the outbox [books submit, user_books upsert]', async () => {
    const created = await repository().createCommunityBook(INPUT, 'own', null);
    expect(created).toEqual({
      ok: true,
      value: { userBookId: expect.any(String), change: 'created', bookId: BOOK_ID, coverFailed: false },
    });
    const entries = await outbox();
    expect(entries.map((entry) => [entry.table, entry.op, entry.row_id])).toEqual([
      ['books', 'submit', BOOK_ID],
      ['user_books', 'upsert', created.ok ? created.value.userBookId : ''],
    ]);
    expect(JSON.parse(entries[0].columns)).toEqual({
      isbn13: ISBN,
      title: 'Cartas a un joven',
      authors: '["Ana Pérez"]',
      publisher: 'Editorial Local',
      page_count: 210,
      has_cover: 0,
    });
    // In the Biblioteca and the local Catálogo right away, pending and the Reader's.
    const library = await repository().listLibrary();
    expect(library.ok && library.value.map((entry) => [entry.title, entry.userBook.status])).toEqual([
      ['Cartas a un joven', 'own'],
    ]);
    expect(await repository().getCatalogBook(BOOK_ID)).toMatchObject({
      ok: true,
      value: { id: BOOK_ID, isbn13: ISBN, pageCount: 210, moderationStatus: 'pending', createdBy: USER },
    });
  });

  it('without ISBN takes a UUID v7', async () => {
    const created = await repository().createCommunityBook({ ...INPUT, isbn13: null }, 'want', null);
    expect(created.ok && isUuidV7(created.value.bookId)).toBe(true);
  });

  it('sends book-submit before sync_push, then the photo; the outbox ends empty', async () => {
    await repository().createCommunityBook(INPUT, 'reading', PHOTO);
    expect((await outbox()).map((entry) => entry.table)).toEqual(['books', 'user_books', 'covers']);
    expect(await engine().flush()).toBe('done');
    expect(calls).toEqual([`submit:${BOOK_ID}`, 'push:user_books', `upload:${BOOK_ID}`]);
    expect(requests[0]).toEqual({
      id: BOOK_ID,
      isbn: ISBN,
      title: 'Cartas a un joven',
      authors: ['Ana Pérez'],
      publisher: 'Editorial Local',
      pageCount: 210,
      hasCover: true,
    });
    expect(uploads).toEqual([[BOOK_ID, PHOTO]]);
    expect(await outbox()).toEqual([]);
    expect([...remote.rows.values()].map((row) => [row.book_id, row.status])).toEqual([[BOOK_ID, 'reading']]);
    // The local copy keeps the photo on the device and learns the server's cover_url.
    const local = await db.getFirstAsync<{ cover_url: string; local_cover_uri: string }>(
      'SELECT cover_url, local_cover_uri FROM books WHERE id = ?',
      [BOOK_ID],
    );
    expect(local).toEqual({
      cover_url: `https://p.supabase.co/storage/v1/object/authenticated/covers/${BOOK_ID}.jpg`,
      local_cover_uri: PHOTO,
    });
    expect(await repository().getCatalogBook(BOOK_ID)).toMatchObject({ ok: true, value: { coverUrl: PHOTO } });
  });

  it('keeps the order across batches (one entry per batch)', async () => {
    await repository().createCommunityBook(INPUT, 'own', PHOTO);
    expect(await engine({ batchSize: 1 }).flush()).toBe('done');
    expect(calls).toEqual([`submit:${BOOK_ID}`, 'push:user_books', `upload:${BOOK_ID}`]);
  });

  it('a transient failure of book-submit sends nothing after it and keeps the outbox; the retry sends the same', async () => {
    await repository().createCommunityBook(INPUT, 'own', null);
    answer = () => err(appError('sync_network'));
    expect(await engine().flush()).toBe('failed');
    expect(calls).toEqual([`submit:${BOOK_ID}`]);
    expect((await outbox()).map((entry) => entry.table)).toEqual(['books', 'user_books']);
    expect(tracked).toEqual([['sync_failed', { error_code: 'sync_network' }]]);

    answer = (request) => ok({ kind: 'accepted', book: stored(request) });
    expect(await engine().flush()).toBe('done');
    // Idempotent on the server: the same Libro, the same id, sent again.
    expect(requests[1]).toEqual(requests[0]);
    expect(await outbox()).toEqual([]);
  });

  it('a submit refused for good takes its user_books entry and its photo to outbox_dead, never sent', async () => {
    await repository().createCommunityBook(INPUT, 'own', PHOTO);
    answer = () => ok({ kind: 'rejected', code: 'book_unavailable' });
    expect(await engine().flush()).toBe('done');
    expect(calls).toEqual([`submit:${BOOK_ID}`]);
    expect(await outbox()).toEqual([]);
    expect(await dead()).toEqual([
      { table: 'books', error_code: 'book_unavailable' },
      { table: 'user_books', error_code: 'book_submit_failed' },
      { table: 'covers', error_code: 'book_submit_failed' },
    ]);
    expect(tracked.map(([event, detail]) => [event, detail.table, detail.error_code])).toEqual([
      ['outbox_dead_added', 'books', 'book_unavailable'],
      ['outbox_dead_added', 'user_books', 'book_submit_failed'],
      ['outbox_dead_added', 'covers', 'book_submit_failed'],
    ]);

    // A later change of that Libro waits for nothing: it goes to outbox_dead too, not to the server.
    await repository().setStatus(BOOK_ID, 'read');
    expect(await engine().flush()).toBe('done');
    expect(calls).toEqual([`submit:${BOOK_ID}`]);
    expect((await dead()).at(-1)).toEqual({ table: 'user_books', error_code: 'book_submit_failed' });
  });

  it('other writes go on after a refused submit', async () => {
    await repository().createCommunityBook(INPUT, 'own', null);
    await repository().saveBook(
      {
        id: '00000000-0000-4000-8000-000000000001',
        isbn13: null,
        title: 'Otro',
        subtitle: null,
        authors: [],
        publisher: null,
        publishedYear: null,
        pageCount: null,
        coverUrl: null,
        language: null,
      },
      'want',
    );
    answer = () => ok({ kind: 'rejected', code: 'invalid_book' });
    expect(await engine().flush()).toBe('done');
    expect(calls).toEqual([`submit:${BOOK_ID}`, 'push:user_books']);
    expect(remote.pushes.flat().map((entry) => entry.columns.book_id)).toEqual(['00000000-0000-4000-8000-000000000001']);
  });

  it('an ISBN already in the Catálogo: the local copy takes the existing Libro and the photo is dropped', async () => {
    await repository().createCommunityBook(INPUT, 'own', PHOTO);
    answer = (request) =>
      ok({
        kind: 'accepted',
        book: stored(request, { title: 'Ya estaba', moderationStatus: 'approved', createdBy: null, coverUrl: null }),
      });
    expect(await engine().flush()).toBe('done');
    expect(calls).toEqual([`submit:${BOOK_ID}`, 'push:user_books']);
    expect(uploads).toEqual([]);
    expect(await outbox()).toEqual([]);
    expect(await dead()).toEqual([]);
    expect(await repository().getCatalogBook(BOOK_ID)).toMatchObject({
      ok: true,
      value: { title: 'Ya estaba', moderationStatus: 'approved', createdBy: null },
    });
  });

  it('a photo Storage refuses goes to outbox_dead; a failed upload waits for the retry', async () => {
    await repository().createCommunityBook(INPUT, 'own', PHOTO);
    uploadAnswer = err(appError('sync_network'));
    expect(await engine().flush()).toBe('failed');
    expect((await outbox()).map((entry) => entry.table)).toEqual(['covers']);
    uploadAnswer = ok('rejected');
    expect(await engine().flush()).toBe('done');
    expect(await dead()).toEqual([{ table: 'covers', error_code: 'cover_rejected' }]);
  });

  it('creating a Libro already on the device saves only its Estado (no second submit)', async () => {
    await repository().createCommunityBook(INPUT, 'own', null);
    await engine().flush();
    const again = await repository().createCommunityBook(INPUT, 'read', null);
    expect(again).toMatchObject({ ok: true, value: { change: 'status', bookId: BOOK_ID } });
    expect((await outbox()).map((entry) => [entry.table, entry.op])).toEqual([['user_books', 'upsert']]);
  });
});
