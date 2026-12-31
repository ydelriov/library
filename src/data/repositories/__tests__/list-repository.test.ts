// The Listas repository (Historia 3.2) over a real SQLite database (node:sqlite adapter), with the
// write queue in both variants: the rows of the I/O matrix (create, empty, duplicate, rename,
// delete) and the server's refusal of a duplicated name.
import { isUuidV7, userBookId } from '@/domain/ids';
import type { CatalogBook } from '@/domain/catalog';

import { onTableChange } from '../../db/change-bus';
import { settleOutbox } from '../../db/outbox';
import { migrate } from '../../db/migrate';
import { enqueueWrite as nativeEnqueueWrite } from '../../db/write-queue';
import { enqueueWrite as webEnqueueWrite } from '../../db/write-queue.web';
import { openNodeDatabase, type NodeTestDatabase } from '../../db/__tests__/node-database';
import { createLocalListRepository, DUPLICATE_NAME } from '../list-repository';
import { createLocalUserBookRepository } from '../user-book-repository';

const USER = '8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f';

const BOOK: CatalogBook = {
  id: '41149475-6937-55d4-8678-44aaea2d66b2',
  isbn13: '9789584271136',
  title: 'Lo que no tiene nombre',
  subtitle: null,
  authors: ['Piedad Bonnett'],
  publisher: null,
  publishedYear: null,
  pageCount: null,
  coverUrl: null,
  language: 'es',
};

async function setup(enqueue: typeof nativeEnqueueWrite) {
  const db: NodeTestDatabase = openNodeDatabase();
  await migrate(db);
  return { db, repository: createLocalListRepository(db, USER, enqueue) };
}

function outbox(db: NodeTestDatabase) {
  return db.getAllAsync<{ table: string; op: string; row_id: string; columns: string }>(
    'SELECT "table", op, row_id, columns FROM outbox ORDER BY seq',
    [],
  );
}

describe.each([
  ['native queue', nativeEnqueueWrite],
  ['web queue', webEnqueueWrite],
])('ListRepository with the %s', (_name, enqueue) => {
  it('creates a Lista with a UUID v7, its name cleaned, and one upsert in the outbox', async () => {
    const { db, repository } = await setup(enqueue);
    let told = 0;
    const off = onTableChange('lists', () => {
      told += 1;
    });
    const created = await repository.createList('  Para   regalar ');
    off();
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(isUuidV7(created.value.id)).toBe(true);
    expect(created.value).toMatchObject({ userId: USER, name: 'Para regalar', deletedAt: null });
    expect(told).toBe(1);
    const entries = await outbox(db);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ table: 'lists', op: 'upsert', row_id: created.value.id });
    expect(Object.keys(JSON.parse(entries[0].columns)).sort()).toEqual(['created_at', 'name', 'user_id']);
    expect(await repository.listLists()).toEqual({
      ok: true,
      value: [{ list: expect.objectContaining({ id: created.value.id, name: 'Para regalar' }), nameConflict: false, refused: null }],
    });
  });

  it('refuses an empty or too long name and writes nothing', async () => {
    const { db, repository } = await setup(enqueue);
    expect(await repository.createList('   ')).toMatchObject({ ok: false, error: { code: 'list_name_invalid' } });
    expect(await repository.createList('x'.repeat(61))).toMatchObject({ ok: false, error: { code: 'list_name_invalid' } });
    expect(await outbox(db)).toEqual([]);
    expect(await db.getAllAsync('SELECT id FROM lists', [])).toEqual([]);
  });

  it('refuses a name another live Lista has, without regard to case or accents', async () => {
    const { db, repository } = await setup(enqueue);
    await repository.createList('Para Regalar');
    expect(await repository.createList('pará regalar')).toMatchObject({
      ok: false,
      error: { code: 'list_name_duplicate' },
    });
    expect(await outbox(db)).toHaveLength(1);
  });

  it('lists the Listas by name', async () => {
    const { repository } = await setup(enqueue);
    for (const name of ['Regalos', 'club de lectura', 'Ávidos']) await repository.createList(name);
    const listed = await repository.listLists();
    expect(listed.ok && listed.value.map((item) => item.list.name)).toEqual(['Ávidos', 'club de lectura', 'Regalos']);
  });

  it('renames: an upsert of only the name; the same name writes nothing; a duplicate is refused', async () => {
    const { db, repository } = await setup(enqueue);
    const first = await repository.createList('Para regalar');
    const second = await repository.createList('Club');
    if (!first.ok || !second.ok) throw new Error('not created');
    expect(await repository.renameList(first.value.id, 'Regalos')).toEqual({
      ok: true,
      value: { listId: first.value.id, change: 'renamed' },
    });
    expect(await repository.renameList(first.value.id, ' Regalos ')).toEqual({
      ok: true,
      value: { listId: first.value.id, change: 'unchanged' },
    });
    // Its own name in another case is not a duplicate of itself.
    expect(await repository.renameList(first.value.id, 'REGALOS')).toMatchObject({ ok: true, value: { change: 'renamed' } });
    expect(await repository.renameList(second.value.id, 'regalos')).toMatchObject({
      ok: false,
      error: { code: 'list_name_duplicate' },
    });
    const entries = await outbox(db);
    expect(entries.map((entry) => [entry.op, JSON.parse(entry.columns)])).toEqual([
      ['upsert', expect.objectContaining({ name: 'Para regalar' })],
      ['upsert', expect.objectContaining({ name: 'Club' })],
      ['upsert', { name: 'Regalos' }],
      ['upsert', { name: 'REGALOS' }],
    ]);
  });

  it('deletes with op delete and deleted_at: gone from the Listas, its name free again, the Libros untouched', async () => {
    const { db, repository } = await setup(enqueue);
    const library = createLocalUserBookRepository(db, USER, enqueue);
    await library.saveBook(BOOK, 'read');
    const created = await repository.createList('Para regalar');
    if (!created.ok) throw new Error('not created');
    expect(await repository.deleteList(created.value.id)).toEqual({
      ok: true,
      value: { listId: created.value.id, change: 'deleted' },
    });
    const row = await db.getFirstAsync<{ deleted_at: string | null }>('SELECT deleted_at FROM lists WHERE id = ?', [
      created.value.id,
    ]);
    expect(row?.deleted_at).toEqual(expect.any(String));
    expect((await outbox(db)).at(-1)).toMatchObject({ table: 'lists', op: 'delete', row_id: created.value.id });
    expect(await repository.listLists()).toEqual({ ok: true, value: [] });
    expect(await repository.deleteList(created.value.id)).toMatchObject({ ok: false, error: { code: 'list_missing' } });
    expect(await repository.renameList(created.value.id, 'Otra')).toMatchObject({
      ok: false,
      error: { code: 'list_missing' },
    });
    expect(await repository.createList('Para regalar')).toMatchObject({ ok: true });
    expect(await library.getByBookId(BOOK.id)).toMatchObject({
      ok: true,
      value: { id: userBookId(USER, BOOK.id), status: 'read', deletedAt: null },
    });
  });

  it('marks a Lista the server refused for its name, and renaming it forgets that refusal', async () => {
    const { db, repository } = await setup(enqueue);
    const created = await repository.createList('Para regalar');
    if (!created.ok) throw new Error('not created');
    // The engine moved its creation to outbox_dead (another phone had created «Para regalar»).
    await db.runAsync(
      `INSERT INTO outbox_dead (seq, "table", row_id, op, columns, created_at, failed_at, error_code)
       SELECT seq, "table", row_id, op, columns, created_at, created_at, ? FROM outbox`,
      [DUPLICATE_NAME],
    );
    await db.runAsync('DELETE FROM outbox', []);
    expect(await repository.listLists()).toMatchObject({ ok: true, value: [{ nameConflict: true }] });
    expect(await repository.renameList(created.value.id, 'Para regalar 2')).toMatchObject({ ok: true });
    expect(await repository.listLists()).toMatchObject({ ok: true, value: [{ nameConflict: false }] });
    expect(await db.getAllAsync('SELECT seq FROM outbox_dead', [])).toEqual([]);
    expect((await outbox(db)).map((entry) => JSON.parse(entry.columns))).toEqual([{ name: 'Para regalar 2' }]);
  });

  /** The engine moves every pending `lists` entry to outbox_dead with this code. */
  async function refuseAll(db: NodeTestDatabase, code: string) {
    await db.runAsync(
      `INSERT INTO outbox_dead (seq, "table", row_id, op, columns, created_at, failed_at, error_code)
       SELECT seq, "table", row_id, op, columns, created_at, created_at, ? FROM outbox`,
      [code],
    );
    await db.runAsync('DELETE FROM outbox', []);
  }

  it('renaming a refused Lista to the same name sends it again and clears the mark', async () => {
    const { db, repository } = await setup(enqueue);
    const created = await repository.createList('Para regalar');
    if (!created.ok) throw new Error('not created');
    await refuseAll(db, DUPLICATE_NAME);
    expect(await repository.renameList(created.value.id, 'Para regalar')).toEqual({
      ok: true,
      value: { listId: created.value.id, change: 'renamed' },
    });
    expect((await outbox(db)).map((entry) => JSON.parse(entry.columns))).toEqual([{ name: 'Para regalar' }]);
    expect(await repository.listLists()).toMatchObject({ ok: true, value: [{ nameConflict: false, refused: null }] });
  });

  it('deleting a Lista refused for its name drops the refusal', async () => {
    const { db, repository } = await setup(enqueue);
    const created = await repository.createList('Para regalar');
    if (!created.ok) throw new Error('not created');
    await refuseAll(db, DUPLICATE_NAME);
    await repository.deleteList(created.value.id);
    expect(await db.getAllAsync('SELECT seq FROM outbox_dead', [])).toEqual([]);
  });

  it('marks any other refusal with its code', async () => {
    const { db, repository } = await setup(enqueue);
    await repository.createList('Para regalar');
    await refuseAll(db, 'invalid_value');
    expect(await repository.listLists()).toMatchObject({ ok: true, value: [{ nameConflict: false, refused: 'invalid_value' }] });
  });

  it('marks a Lista not uploaded yet whose name a downloaded Lista has, before the server refuses it', async () => {
    const { db, repository } = await setup(enqueue);
    await repository.createList('Para regalar');
    await db.runAsync(
      `INSERT INTO lists (id, user_id, name, created_at, client_updated_at, server_seq)
       VALUES ('01900000-0000-7000-8000-000000000009', ?, 'PARÁ regalar', 'x', 'x', 4)`,
      [USER],
    );
    const listed = await repository.listLists();
    expect(listed.ok && listed.value.map((item) => [item.list.name, item.nameConflict])).toEqual([
      ['PARÁ regalar', false],
      ['Para regalar', true],
    ]);
  });

  it('settling: an applied name forgets the refusal; a refusal of a deleted Lista is dropped', async () => {
    const { db, repository } = await setup(enqueue);
    const first = await repository.createList('Para regalar');
    if (!first.ok) throw new Error('not created');
    await refuseAll(db, DUPLICATE_NAME);
    // Sent again from another path (not a rename here): the server takes it.
    await db.runAsync(
      `INSERT INTO outbox ("table", row_id, op, columns, created_at) VALUES ('lists', ?, 'upsert', '{"name":"Para regalar"}', 'x')`,
      [first.value.id],
    );
    const [{ seq }] = await db.getAllAsync<{ seq: number }>('SELECT seq FROM outbox', []);
    await enqueue(db, (tx) => settleOutbox(tx, [{ seq, status: 'applied' }]));
    expect(await db.getAllAsync('SELECT seq FROM outbox_dead', [])).toEqual([]);

    await repository.deleteList(first.value.id);
    const [pending] = await db.getAllAsync<{ seq: number }>('SELECT seq FROM outbox', []);
    const dead = await enqueue(db, (tx) => settleOutbox(tx, [{ seq: pending.seq, status: 'rejected', code: 'forbidden' }]));
    expect(dead).toEqual({ ok: true, value: [] });
    expect(await db.getAllAsync('SELECT seq FROM outbox_dead', [])).toEqual([]);
    expect(await outbox(db)).toEqual([]);
  });

  it('knows whether the Listas were downloaded on this device (the lists cursor)', async () => {
    const { db, repository } = await setup(enqueue);
    expect(await repository.listsDownloaded()).toEqual({ ok: true, value: false });
    await db.runAsync(`INSERT INTO sync_cursors (table_name, cursor, schema_version) VALUES ('lists', 0, 2)`, []);
    expect(await repository.listsDownloaded()).toEqual({ ok: true, value: true });
  });

  it('never shows another Reader’s Listas', async () => {
    const { db, repository } = await setup(enqueue);
    const other = createLocalListRepository(db, '0f9e8d7c-6b5a-4938-8271-605f4e3d2c1b', enqueue);
    const theirs = await other.createList('Ajena');
    if (!theirs.ok) throw new Error('not created');
    expect(await repository.listLists()).toEqual({ ok: true, value: [] });
    expect(await repository.renameList(theirs.value.id, 'Mía')).toMatchObject({ ok: false, error: { code: 'list_missing' } });
    // Their names do not count as duplicates either.
    expect(await repository.createList('Ajena')).toMatchObject({ ok: true });
  });
});

it('the local triggers refuse a name the server would refuse', async () => {
  const db = openNodeDatabase();
  await migrate(db);
  const insert = (name: string) =>
    db.runAsync(
      `INSERT INTO lists (id, user_id, name, created_at, client_updated_at) VALUES (?, ?, ?, 'x', 'x')`,
      [`id-${name.length}-${Math.random()}`, USER, name],
    );
  for (const name of ['', ' Para', 'Para ', 'Para  regalar', 'x'.repeat(61), 'Para\tregalar', 'Para\u2028regalar']) {
    await expect(insert(name)).rejects.toThrow('invalid list name');
  }
  await expect(insert('x'.repeat(60))).resolves.toBeDefined();
});
