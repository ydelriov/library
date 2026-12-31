// The Biblioteca repository over a real SQLite database (node:sqlite adapter), with the write
// queue in both variants: the rows of the I/O matrix of Historia 2.3.
import type { CatalogBook } from '@/domain/catalog';
import { authorIdFromName, userBookId } from '@/domain/ids';

import { onTableChange } from '../../db/change-bus';
import { createWriteQueue, type SyncedTable } from '../../db/write-queue-core';
import { migrate } from '../../db/migrate';
import { enqueueWrite as nativeEnqueueWrite } from '../../db/write-queue';
import { enqueueWrite as webEnqueueWrite } from '../../db/write-queue.web';
import { openNodeDatabase, type NodeTestDatabase } from '../../db/__tests__/node-database';
import { addDays, localDate } from '@/domain/loan';

import { createLocalUserBookRepository } from '../user-book-repository';

const USER = '8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f';

const BOOK: CatalogBook = {
  id: '41149475-6937-55d4-8678-44aaea2d66b2',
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

const OTHER: CatalogBook = {
  id: '4d2de942-0197-58c2-86cb-32585e3e96f4',
  isbn13: '9780306406157',
  title: 'El olvido que seremos',
  subtitle: null,
  authors: ['Héctor Abad Faciolince', 'Otra Autora'],
  publisher: null,
  publishedYear: null,
  pageCount: null,
  coverUrl: 'https://covers.example/olvido.jpg',
  language: null,
};

async function setup(enqueue: typeof nativeEnqueueWrite) {
  const db: NodeTestDatabase = openNodeDatabase();
  await migrate(db);
  return { db, repository: createLocalUserBookRepository(db, USER, enqueue) };
}

interface OutboxRow {
  seq: number;
  op: string;
  row_id: string;
  columns: string;
}

function outbox(db: NodeTestDatabase) {
  return db.getAllAsync<OutboxRow>('SELECT seq, op, row_id, columns FROM outbox ORDER BY seq', []);
}

describe.each([
  ['native queue', nativeEnqueueWrite],
  ['web queue', webEnqueueWrite],
])('UserBookRepository with the %s', (_name, enqueue) => {
  it('saves a new Libro: Catálogo copy, user_books with the v5 id, field_clock and one upsert entry', async () => {
    const { db, repository } = await setup(enqueue);
    const id = userBookId(USER, BOOK.id);
    expect(await repository.saveBook(BOOK, 'own')).toEqual({ ok: true, value: { userBookId: id, change: 'created' } });

    expect(await db.getFirstAsync('SELECT id, title, isbn13, published_year FROM books', [])).toEqual({
      id: BOOK.id,
      title: BOOK.title,
      isbn13: BOOK.isbn13,
      published_year: 2013,
    });
    expect(await db.getAllAsync('SELECT book_id, author_id, position FROM book_authors', [])).toEqual([
      { book_id: BOOK.id, author_id: authorIdFromName('Piedad Bonnett'), position: 0 },
    ]);
    const row = await db.getFirstAsync<Record<string, unknown>>('SELECT * FROM user_books', []);
    expect(row).toMatchObject({ id, user_id: USER, book_id: BOOK.id, status: 'own', deleted_at: null, server_seq: 0 });
    expect(Object.keys(JSON.parse(row!.field_clock as string)).sort()).toEqual(['book_id', 'created_at', 'status', 'user_id']);

    const entries = await outbox(db);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ op: 'upsert', row_id: id });
    expect(JSON.parse(entries[0].columns)).toEqual({
      user_id: USER,
      book_id: BOOK.id,
      created_at: row!.created_at,
      status: 'own',
    });
    // The Catálogo copy is read-only: it never goes to the outbox.
    expect(entries.every((entry) => entry.row_id === id)).toBe(true);
  });

  it('updates only the Estado of a Libro already in the Biblioteca (columns: status)', async () => {
    const { db, repository } = await setup(enqueue);
    await repository.saveBook(BOOK, 'own');
    expect(await repository.saveBook(BOOK, 'read')).toMatchObject({ ok: true, value: { change: 'status' } });
    expect(await repository.getByBookId(BOOK.id)).toMatchObject({ ok: true, value: { status: 'read' } });
    const entries = await outbox(db);
    expect(entries.map((entry) => entry.op)).toEqual(['upsert', 'upsert']);
    expect(JSON.parse(entries[1].columns)).toEqual({ status: 'read' });
  });

  it('writes nothing when the Estado does not change, not even the Catálogo copy', async () => {
    const { db, repository } = await setup(enqueue);
    await repository.saveBook(BOOK, 'want');
    const heard: string[] = [];
    const offs = [
      onTableChange('user_books', () => heard.push('user_books')),
      onTableChange('books', () => heard.push('books')),
    ];
    try {
      const renamed = { ...BOOK, title: 'Otro título' };
      expect(await repository.saveBook(renamed, 'want')).toMatchObject({ ok: true, value: { change: 'unchanged' } });
    } finally {
      for (const off of offs) off();
    }
    expect(heard).toEqual([]);
    expect(await outbox(db)).toHaveLength(1);
    expect(await db.getFirstAsync('SELECT title FROM books', [])).toEqual({ title: BOOK.title });
  });

  it('stores trimmed lowercase ids, so the same Libro in another case is the same row', async () => {
    const db: NodeTestDatabase = openNodeDatabase();
    await migrate(db);
    const repository = createLocalUserBookRepository(db, ` ${USER.toUpperCase()} `, enqueue);
    await repository.saveBook({ ...BOOK, id: BOOK.id.toUpperCase() }, 'own');
    expect(await repository.saveBook(BOOK, 'own')).toMatchObject({ ok: true, value: { change: 'unchanged' } });
    expect(await db.getAllAsync('SELECT id, user_id, book_id FROM user_books', [])).toEqual([
      { id: userBookId(USER, BOOK.id), user_id: USER, book_id: BOOK.id },
    ]);
    expect(await db.getAllAsync('SELECT id FROM books', [])).toEqual([{ id: BOOK.id }]);
    const listed = await repository.listLibrary();
    expect(listed.ok && listed.value.map((entry) => entry.title)).toEqual([BOOK.title]);
  });

  it('restores a soft-deleted Libro: op restore, deleted_at null, same row', async () => {
    const { db, repository } = await setup(enqueue);
    await repository.saveBook(BOOK, 'own');
    await db.runAsync("UPDATE user_books SET deleted_at = '2026-12-30T00:00:00.000Z'", []);
    expect(await repository.getByBookId(BOOK.id)).toEqual({ ok: true, value: null });

    expect(await repository.saveBook(BOOK, 'want')).toMatchObject({ ok: true, value: { change: 'restored' } });
    expect(await repository.getByBookId(BOOK.id)).toMatchObject({ ok: true, value: { status: 'want', deletedAt: null } });
    expect(await db.getAllAsync('SELECT id FROM user_books', [])).toHaveLength(1);
    const entries = await outbox(db);
    expect(entries[1].op).toBe('restore');
    // A restore never brings an old Prestado back (Historia 3.1).
    expect(JSON.parse(entries[1].columns)).toEqual({ status: 'want', deleted_at: null, loaned_to: null, loaned_since: null });
  });

  it('changes the Estado with setStatus, without connection or Catálogo', async () => {
    const { db, repository } = await setup(enqueue);
    await repository.saveBook(BOOK, 'own');
    expect(await repository.setStatus(BOOK.id, 'reading')).toMatchObject({ ok: true, value: { change: 'status' } });
    expect(await repository.getByBookId(BOOK.id)).toMatchObject({ ok: true, value: { status: 'reading' } });
    expect((await outbox(db)).map((entry) => entry.seq)).toEqual([1, 2]);
  });

  it('setStatus never creates nor restores a row: library_row_missing, nothing written', async () => {
    const { db, repository } = await setup(enqueue);
    expect(await repository.setStatus(BOOK.id, 'read')).toMatchObject({ ok: false, error: { code: 'library_row_missing' } });
    expect(await db.getAllAsync('SELECT id FROM user_books', [])).toHaveLength(0);
    await repository.saveBook(BOOK, 'own');
    await db.runAsync("UPDATE user_books SET deleted_at = '2026-12-30T00:00:00.000Z'", []);
    expect(await repository.setStatus(BOOK.id, 'read')).toMatchObject({ ok: false, error: { code: 'library_row_missing' } });
    expect(await repository.getByBookId(BOOK.id)).toEqual({ ok: true, value: null });
    expect(await outbox(db)).toHaveLength(1);
  });

  it('lists the Biblioteca most recent first, with authors in order', async () => {
    const { repository } = await setup(enqueue);
    expect(await repository.listLibrary()).toEqual({ ok: true, value: [] });
    await repository.saveBook(BOOK, 'own');
    await repository.saveBook(OTHER, 'read');
    const listed = await repository.listLibrary();
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listed.value.map((entry) => [entry.title, entry.userBook.status])).toEqual([
      ['El olvido que seremos', 'read'],
      ['Lo que no tiene nombre', 'own'],
    ]);
    expect(listed.value[0]).toMatchObject({
      authors: ['Héctor Abad Faciolince', 'Otra Autora'],
      coverUrl: 'https://covers.example/olvido.jpg',
      publishedYear: null,
      language: null,
    });
    expect(listed.value[1]).toMatchObject({ authors: ['Piedad Bonnett'], publishedYear: 2013, language: 'es' });
  });

  it('leaves removed Libros out of the list', async () => {
    const { db, repository } = await setup(enqueue);
    await repository.saveBook(BOOK, 'own');
    await db.runAsync("UPDATE user_books SET deleted_at = '2026-12-30T00:00:00.000Z'", []);
    expect(await repository.listLibrary()).toEqual({ ok: true, value: [] });
  });

  it('serializes two quick saves: seq strictly grows and the last Estado wins', async () => {
    const { db, repository } = await setup(enqueue);
    const [first, second] = await Promise.all([repository.saveBook(BOOK, 'own'), repository.saveBook(BOOK, 'read')]);
    expect(first).toMatchObject({ ok: true, value: { change: 'created' } });
    expect(second).toMatchObject({ ok: true, value: { change: 'status' } });
    expect((await outbox(db)).map((entry) => entry.seq)).toEqual([1, 2]);
    expect(await repository.getByBookId(BOOK.id)).toMatchObject({ ok: true, value: { status: 'read' } });
  });

  it('tells the user_books and books listeners after saving', async () => {
    const { repository } = await setup(enqueue);
    const heard: string[] = [];
    const offs = [
      onTableChange('user_books', () => heard.push('user_books')),
      onTableChange('books', () => heard.push('books')),
    ];
    try {
      await repository.saveBook(BOOK, 'own');
      expect(heard.sort()).toEqual(['books', 'user_books']);
    } finally {
      for (const off of offs) off();
    }
  });

  it('writes nothing when the transaction fails (db_write_failed)', async () => {
    const { db, repository } = await setup(enqueue);
    await db.execAsync('DROP TABLE outbox');
    expect(await repository.saveBook(BOOK, 'own')).toMatchObject({ ok: false, error: { code: 'db_write_failed' } });
    expect(await db.getAllAsync('SELECT id FROM user_books', [])).toEqual([]);
    expect(await db.getAllAsync('SELECT id FROM books', [])).toEqual([]);
  });

  it('removes a Libro (Historia 2.8): op delete with deleted_at, out of the list and the counts', async () => {
    const { db, repository } = await setup(enqueue);
    await repository.saveBook(BOOK, 'own');
    await repository.saveBook(OTHER, 'read');
    const heard: string[] = [];
    const off = onTableChange('user_books', () => heard.push('user_books'));
    try {
      expect(await repository.removeFromLibrary(BOOK.id.toUpperCase())).toEqual({
        ok: true,
        value: { userBookId: userBookId(USER, BOOK.id), change: 'removed' },
      });
    } finally {
      off();
    }
    expect(heard).toEqual(['user_books']);
    expect(await repository.getByBookId(BOOK.id)).toEqual({ ok: true, value: null });
    const listed = await repository.listLibrary();
    expect(listed.ok && listed.value.map((entry) => entry.title)).toEqual([OTHER.title]);
    // Soft delete: the row stays, with deleted_at stamped in its field_clock.
    const row = await db.getFirstAsync<{ deleted_at: string; field_clock: string; client_updated_at: string }>(
      'SELECT deleted_at, field_clock, client_updated_at FROM user_books WHERE id = ?',
      [userBookId(USER, BOOK.id)],
    );
    expect(row!.deleted_at).toBe(row!.client_updated_at);
    expect(JSON.parse(row!.field_clock).deleted_at).toBe(row!.deleted_at);
    const entries = await outbox(db);
    expect(entries.map((entry) => entry.op)).toEqual(['upsert', 'upsert', 'delete']);
    expect(entries[2].row_id).toBe(userBookId(USER, BOOK.id));
    expect(JSON.parse(entries[2].columns)).toEqual({ deleted_at: row!.deleted_at });
    // The Catálogo copy stays: the Ficha can still show the Libro.
    expect(await repository.getCatalogBook(BOOK.id)).toMatchObject({ ok: true, value: { title: BOOK.title } });
  });

  it('removing a Libro that is not in the Biblioteca (or already removed) writes nothing', async () => {
    const { db, repository } = await setup(enqueue);
    expect(await repository.removeFromLibrary(BOOK.id)).toMatchObject({ ok: false, error: { code: 'library_row_missing' } });
    await repository.saveBook(BOOK, 'own');
    await repository.removeFromLibrary(BOOK.id);
    expect(await repository.removeFromLibrary(BOOK.id)).toMatchObject({ ok: false, error: { code: 'library_row_missing' } });
    expect((await outbox(db)).map((entry) => entry.op)).toEqual(['upsert', 'delete']);
  });

  it('adding a removed Libro again restores the same row (op restore, same id)', async () => {
    const { db, repository } = await setup(enqueue);
    await repository.saveBook(BOOK, 'read');
    await repository.removeFromLibrary(BOOK.id);
    expect(await repository.saveBook(BOOK, 'want')).toEqual({
      ok: true,
      value: { userBookId: userBookId(USER, BOOK.id), change: 'restored' },
    });
    expect(await db.getAllAsync('SELECT id, status, deleted_at FROM user_books', [])).toEqual([
      { id: userBookId(USER, BOOK.id), status: 'want', deleted_at: null },
    ]);
    const entries = await outbox(db);
    expect(entries.map((entry) => [entry.op, entry.row_id])).toEqual([
      ['upsert', userBookId(USER, BOOK.id)],
      ['delete', userBookId(USER, BOOK.id)],
      ['restore', userBookId(USER, BOOK.id)],
    ]);
    expect(JSON.parse(entries[2].columns)).toEqual({ status: 'want', deleted_at: null, loaned_to: null, loaned_since: null });
  });

  it('a failed removal changes nothing (db_write_failed)', async () => {
    const { db, repository } = await setup(enqueue);
    await repository.saveBook(BOOK, 'own');
    await db.execAsync('DROP TABLE outbox');
    expect(await repository.removeFromLibrary(BOOK.id)).toMatchObject({ ok: false, error: { code: 'db_write_failed' } });
    expect(await repository.getByBookId(BOOK.id)).toMatchObject({ ok: true, value: { status: 'own' } });
  });

  it('reads a Libro of the local Catálogo with its data, or null when it is not there', async () => {
    const { repository } = await setup(enqueue);
    expect(await repository.getCatalogBook(BOOK.id)).toEqual({ ok: true, value: null });
    await repository.saveBook(BOOK, 'own');
    await repository.saveBook(OTHER, 'own');
    // Unknown moderation (a catalog-lookup answer does not say it).
    const known = { moderationStatus: null, createdBy: null };
    expect(await repository.getCatalogBook(BOOK.id.toUpperCase())).toEqual({ ok: true, value: { ...BOOK, ...known } });
    expect(await repository.getCatalogBook(OTHER.id)).toEqual({ ok: true, value: { ...OTHER, ...known } });
  });

  it('answers db_unavailable when reading fails', async () => {
    const { db, repository } = await setup(enqueue);
    await db.closeAsync();
    expect(await repository.listLibrary()).toMatchObject({ ok: false, error: { code: 'db_unavailable' } });
    expect(await repository.getByBookId(BOOK.id)).toMatchObject({ ok: false, error: { code: 'db_unavailable' } });
    expect(await repository.getCatalogBook(BOOK.id)).toMatchObject({ ok: false, error: { code: 'db_unavailable' } });
  });
});

describe('removing a Libro with child rows (AD-3: the delete cascades)', () => {
  // A child table of user_books as later épicas will add (Listas, Prestado…), injected for the test.
  const CHILD = 'test_children' as SyncedTable;
  const queue = createWriteQueue((db, task) => db.withTransactionAsync(() => task(db)), ['user_books', CHILD]);

  it('deletes the live children first, then the row, all with the same deleted_at; a removed child is untouched', async () => {
    const db: NodeTestDatabase = openNodeDatabase();
    await migrate(db);
    await db.execAsync(`CREATE TABLE test_children (
      id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL, user_book_id TEXT NOT NULL,
      created_at TEXT NOT NULL, client_updated_at TEXT NOT NULL, field_clock TEXT NOT NULL DEFAULT '{}',
      server_seq INTEGER NOT NULL DEFAULT 0, deleted_at TEXT)`);
    const repository = createLocalUserBookRepository(db, USER, queue.enqueueWrite, [CHILD]);
    await repository.saveBook(BOOK, 'own');
    const rowId = userBookId(USER, BOOK.id);
    const old = '2026-12-01T00:00:00.000Z';
    await db.runAsync(
      `INSERT INTO test_children (id, user_id, user_book_id, created_at, client_updated_at, deleted_at)
       VALUES ('child-live', ?, ?, ?, ?, NULL), ('child-gone', ?, ?, ?, ?, ?)`,
      [USER, rowId, old, old, USER, rowId, old, old, old],
    );

    expect(await repository.removeFromLibrary(BOOK.id)).toMatchObject({ ok: true, value: { change: 'removed' } });
    const entries = (await outbox(db)).slice(1);
    expect(entries.map((entry) => [entry.op, entry.row_id])).toEqual([
      ['delete', 'child-live'],
      ['delete', rowId],
    ]);
    const stamps = entries.map((entry) => JSON.parse(entry.columns).deleted_at);
    expect(stamps[0]).toBe(stamps[1]);
    expect(await db.getAllAsync('SELECT id, deleted_at FROM test_children ORDER BY id', [])).toEqual([
      { id: 'child-gone', deleted_at: old },
      { id: 'child-live', deleted_at: stamps[0] },
    ]);
  });
});

it('a link that is not an id reads as nothing and removes nothing', async () => {
  const db: NodeTestDatabase = openNodeDatabase();
  await migrate(db);
  const repository = createLocalUserBookRepository(db, USER, webEnqueueWrite);
  expect(await repository.getByBookId('not:an-id')).toEqual({ ok: true, value: null });
  expect(await repository.getCatalogBook(' ')).toEqual({ ok: true, value: null });
  expect(await repository.removeFromLibrary('a:b')).toMatchObject({ ok: false, error: { code: 'library_row_missing' } });
});

describe.each([
  ['native queue', nativeEnqueueWrite],
  ['web queue', webEnqueueWrite],
])('Prestado (Historia 3.1) with the %s', (_name, enqueue) => {
  const id = userBookId(USER, BOOK.id);
  const ANA = { to: 'Ana', since: '2026-12-30' };

  async function withBook(status: 'own' | 'want' | 'read' = 'own') {
    const setup_ = await setup(enqueue);
    await setup_.repository.saveBook(BOOK, status);
    await setup_.db.runAsync('DELETE FROM outbox', []);
    return setup_;
  }

  it('marks a Libro as Prestado: both columns in one entry, with their clock; read back as the row’s loan', async () => {
    const { db, repository } = await withBook();
    expect(await repository.setLoan(BOOK.id, { to: '  Ana \n ', since: '2026-12-30' })).toEqual({
      ok: true,
      value: { userBookId: id, change: 'loaned', previous: null },
    });
    const entries = await outbox(db);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ op: 'upsert', row_id: id });
    expect(JSON.parse(entries[0].columns)).toEqual({ loaned_to: 'Ana', loaned_since: '2026-12-30' });
    const row = await db.getFirstAsync<{ field_clock: string }>('SELECT field_clock FROM user_books', []);
    const clock = JSON.parse(row!.field_clock) as Record<string, string>;
    expect(clock.loaned_to).toBe(clock.loaned_since);
    expect(await repository.getByBookId(BOOK.id)).toMatchObject({ ok: true, value: { loan: ANA } });
    const library = await repository.listLibrary();
    expect(library.ok && library.value[0].userBook.loan).toEqual(ANA);
  });

  it('changes who has it, writes nothing for the same Prestado, and returns it (both null in one write)', async () => {
    const { db, repository } = await withBook();
    await repository.setLoan(BOOK.id, ANA);
    expect(await repository.setLoan(BOOK.id, ANA)).toMatchObject({ ok: true, value: { change: 'unchanged' } });
    expect(await repository.setLoan(BOOK.id, { to: 'Ana María', since: ANA.since })).toMatchObject({
      ok: true,
      value: { change: 'loaned', previous: ANA },
    });
    expect(await repository.clearLoan(BOOK.id)).toMatchObject({
      ok: true,
      value: { change: 'returned', previous: { to: 'Ana María', since: ANA.since } },
    });
    expect(await repository.clearLoan(BOOK.id)).toMatchObject({ ok: true, value: { change: 'unchanged', previous: null } });
    const columns = (await outbox(db)).map((entry) => JSON.parse(entry.columns));
    expect(columns).toEqual([
      { loaned_to: 'Ana', loaned_since: ANA.since },
      { loaned_to: 'Ana María', loaned_since: ANA.since },
      { loaned_to: null, loaned_since: null },
    ]);
    expect(await repository.getByBookId(BOOK.id)).toMatchObject({ ok: true, value: { loan: null } });
  });

  it('refuses an invalid Prestado (loan_invalid) and one in Quiero or Abandonado (loan_not_allowed)', async () => {
    const { db, repository } = await withBook('want');
    expect(await repository.setLoan(BOOK.id, ANA)).toMatchObject({ ok: false, error: { code: 'loan_not_allowed' } });
    expect(await repository.setLoan(BOOK.id, { to: '   ', since: ANA.since })).toMatchObject({
      ok: false,
      error: { code: 'loan_invalid' },
    });
    expect(await repository.setLoan(BOOK.id, { to: 'Ana', since: '2999-01-01' })).toMatchObject({
      ok: false,
      error: { code: 'loan_invalid' },
    });
    expect(await repository.setLoan(OTHER.id, ANA)).toMatchObject({ ok: false, error: { code: 'library_row_missing' } });
    expect(await outbox(db)).toEqual([]);
  });

  it('moving to Quiero or Abandonado clears the Prestado in the same entry; the undo writes both back', async () => {
    const { db, repository } = await withBook('own');
    await repository.setLoan(BOOK.id, ANA);
    await db.runAsync('DELETE FROM outbox', []);
    expect(await repository.setStatus(BOOK.id, 'want')).toEqual({
      ok: true,
      value: { userBookId: id, change: 'status', clearedLoan: ANA },
    });
    let entries = await outbox(db);
    expect(entries).toHaveLength(1);
    expect(JSON.parse(entries[0].columns)).toEqual({ status: 'want', loaned_to: null, loaned_since: null });
    expect(await repository.getByBookId(BOOK.id)).toMatchObject({ ok: true, value: { status: 'want', loan: null } });

    // «Deshacer»: Estado and Prestado back in one entry.
    expect(await repository.setStatus(BOOK.id, 'own', { restoreLoan: ANA })).toEqual({ ok: true, value: { userBookId: id, change: 'status' } });
    entries = await outbox(db);
    expect(entries).toHaveLength(2);
    expect(JSON.parse(entries[1].columns)).toEqual({ status: 'own', loaned_to: 'Ana', loaned_since: ANA.since });
    expect(await repository.getByBookId(BOOK.id)).toMatchObject({ ok: true, value: { status: 'own', loan: ANA } });

    // Between Tengo, Leyendo and Leído the Prestado stays, untouched.
    expect(await repository.setStatus(BOOK.id, 'read')).toEqual({ ok: true, value: { userBookId: id, change: 'status' } });
    expect(JSON.parse((await outbox(db))[2].columns)).toEqual({ status: 'read' });
    expect(await repository.setStatus(BOOK.id, 'abandoned')).toMatchObject({ ok: true, value: { clearedLoan: ANA } });
  });

  it('removing a Libro clears its Prestado in the same delete entry', async () => {
    const { db, repository } = await withBook('read');
    await repository.setLoan(BOOK.id, ANA);
    await repository.removeFromLibrary(BOOK.id);
    expect(await db.getFirstAsync('SELECT loaned_to, loaned_since FROM user_books', [])).toEqual({
      loaned_to: null,
      loaned_since: null,
    });
    const removal = (await outbox(db)).at(-1)!;
    expect(removal.op).toBe('delete');
    expect(Object.keys(JSON.parse(removal.columns)).sort()).toEqual(['deleted_at', 'loaned_since', 'loaned_to']);
    expect(await repository.setLoan(BOOK.id, ANA)).toMatchObject({ ok: false, error: { code: 'library_row_missing' } });
  });

  it.each(['own', 'want'] as const)(
    'a removed Libro that kept a Prestado (an old app) comes back in %s without it, said as clearedLoan',
    async (status) => {
      const { db, repository } = await withBook('read');
      // Removed by an app of protocol 1: deleted_at only, the Prestado kept.
      await db.runAsync(
        "UPDATE user_books SET loaned_to = 'Ana', loaned_since = '2026-12-30', deleted_at = '2026-12-31T00:00:00.000Z'",
        [],
      );
      expect(await repository.saveBook(BOOK, status)).toEqual({
        ok: true,
        value: { userBookId: id, change: 'restored', clearedLoan: ANA },
      });
      expect(JSON.parse((await outbox(db)).at(-1)!.columns)).toEqual({
        status,
        deleted_at: null,
        loaned_to: null,
        loaned_since: null,
      });
      expect(await repository.getByBookId(BOOK.id)).toMatchObject({ ok: true, value: { status, loan: null } });
    },
  );

  it('a Prestado kept in Quiero by an old app is cleared silently by the next change of Estado', async () => {
    const { db, repository } = await withBook('want');
    await db.runAsync("UPDATE user_books SET loaned_to = 'Ana', loaned_since = '2026-12-30'", []);
    // Hidden while in Quiero; moving to Tengo does not bring it back.
    expect(await repository.setStatus(BOOK.id, 'own')).toEqual({ ok: true, value: { userBookId: id, change: 'status' } });
    expect(JSON.parse((await outbox(db)).at(-1)!.columns)).toEqual({ status: 'own', loaned_to: null, loaned_since: null });
    expect(await repository.getByBookId(BOOK.id)).toMatchObject({ ok: true, value: { status: 'own', loan: null } });
  });

  it('accepts today + 1 (east of UTC) and an unchanged stored date; refuses today + 2', async () => {
    const { db, repository } = await withBook('read');
    const plus = (days: number) => addDays(localDate(new Date()), days);
    expect(await repository.setLoan(BOOK.id, { to: 'Ana', since: plus(1) })).toMatchObject({ ok: true, value: { change: 'loaned' } });
    expect(await repository.setLoan(BOOK.id, { to: 'Ana', since: plus(2) })).toMatchObject({
      ok: false,
      error: { code: 'loan_invalid' },
    });
    // Another phone stored a date two days ahead: changing only the name keeps it.
    await db.runAsync('UPDATE user_books SET loaned_since = ?', [plus(2)]);
    expect(await repository.setLoan(BOOK.id, { to: 'Ana María', since: plus(2) })).toMatchObject({
      ok: true,
      value: { change: 'loaned' },
    });
  });
});

it('the write queue refuses a Prestado column without the other one, and unknown user_books columns', async () => {
  const db = openNodeDatabase();
  await migrate(db);
  const repository = createLocalUserBookRepository(db, USER, nativeEnqueueWrite);
  await repository.saveBook(BOOK, 'own');
  const id = userBookId(USER, BOOK.id);
  const half = await nativeEnqueueWrite(db, (tx) =>
    tx.writeRow({ table: 'user_books', id, op: 'upsert', changes: { loaned_to: 'Ana' } }),
  );
  expect(half).toMatchObject({ ok: false, error: { code: 'db_write_failed' } });
  const unknown = await nativeEnqueueWrite(db, (tx) =>
    tx.writeRow({ table: 'user_books', id, op: 'upsert', changes: { pages: 3 } }),
  );
  expect(unknown).toMatchObject({ ok: false, error: { code: 'db_write_failed' } });
  expect(await db.getFirstAsync('SELECT loaned_to FROM user_books', [])).toEqual({ loaned_to: null });
});
