// The write queue (AD-2) in both variants, over a real SQLite database (node:sqlite adapter):
// write-queue.ts (iPhone/Android, exclusive transaction) and write-queue.web.ts (OPFS, in-memory
// queue + withTransactionAsync).
import { onTableChange } from '../change-bus';
import { migrate } from '../migrate';
import { drainWrites as nativeDrainWrites, enqueueWrite as nativeEnqueueWrite } from '../write-queue';
import { drainWrites as webDrainWrites, enqueueWrite as webEnqueueWrite } from '../write-queue.web';
import { openNodeDatabase, type NodeTestDatabase } from './node-database';

type Variant = [string, typeof nativeEnqueueWrite, keyof NodeTestDatabase, typeof nativeDrainWrites];

const VARIANTS: Variant[] = [
  ['native (withExclusiveTransactionAsync)', nativeEnqueueWrite, 'withExclusiveTransactionAsync', nativeDrainWrites],
  ['web (in-memory queue + withTransactionAsync)', webEnqueueWrite, 'withTransactionAsync', webDrainWrites],
];

/** A new row of user_books. */
function newRow(id: string, status = 'own') {
  return {
    table: 'user_books' as const,
    id,
    op: 'upsert' as const,
    insert: { user_id: 'u', book_id: `book-${id}`, created_at: '2026-12-31T00:00:00.000Z' },
    changes: { status },
  };
}

async function database(): Promise<NodeTestDatabase> {
  const db = openNodeDatabase();
  await migrate(db);
  return db;
}

interface OutboxRow {
  seq: number;
  table: string;
  row_id: string;
  op: string;
  columns: string;
  created_at: string;
}

function outbox(db: NodeTestDatabase): Promise<OutboxRow[]> {
  return db.getAllAsync<OutboxRow>('SELECT seq, "table", row_id, op, columns, created_at FROM outbox ORDER BY seq', []);
}

describe.each(VARIANTS)('enqueueWrite, %s', (_name, enqueueWrite, transactionMethod, drainWrites) => {
  it('uses its own kind of transaction', async () => {
    const db = await database();
    const spy = jest.spyOn(db, transactionMethod as 'withTransactionAsync');
    await enqueueWrite(db, async () => 'done');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('writes a new row, its field_clock and an outbox entry with every column, in one transaction', async () => {
    const db = await database();
    const result = await enqueueWrite(db, async (tx) => {
      await tx.writeRow({
        table: 'user_books',
        id: 'ub-1',
        op: 'upsert',
        insert: { user_id: 'u', book_id: 'b', created_at: tx.now },
        changes: { status: 'own' },
      });
      return tx.now;
    });
    expect(result.ok).toBe(true);
    const now = result.ok ? result.value : '';
    expect(now).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
    const row = await db.getFirstAsync<Record<string, unknown>>('SELECT * FROM user_books WHERE id = ?', ['ub-1']);
    expect(row).toMatchObject({ user_id: 'u', book_id: 'b', status: 'own', created_at: now, client_updated_at: now });
    expect(JSON.parse(row!.field_clock as string)).toEqual({ user_id: now, book_id: now, created_at: now, status: now });
    expect(await outbox(db)).toEqual([
      {
        seq: 1,
        table: 'user_books',
        row_id: 'ub-1',
        op: 'upsert',
        columns: JSON.stringify({ user_id: 'u', book_id: 'b', created_at: now, status: 'own' }),
        created_at: now,
      },
    ]);
  });

  it('on an existing row writes and sends only the changed columns, keeping the other clocks', async () => {
    const db = await database();
    const first = await enqueueWrite(db, async (tx) => {
      await tx.writeRow({
        table: 'user_books',
        id: 'ub-1',
        op: 'upsert',
        insert: { user_id: 'u', book_id: 'b', created_at: tx.now },
        changes: { status: 'own' },
      });
      return tx.now;
    });
    const second = await enqueueWrite(db, async (tx) => {
      await tx.writeRow({ table: 'user_books', id: 'ub-1', op: 'upsert', changes: { status: 'read' } });
      return tx.now;
    });
    const created = first.ok ? first.value : '';
    const changed = second.ok ? second.value : '';
    expect(changed > created).toBe(true);
    const row = await db.getFirstAsync<Record<string, unknown>>('SELECT * FROM user_books WHERE id = ?', ['ub-1']);
    expect(row).toMatchObject({ status: 'read', created_at: created, client_updated_at: changed });
    expect(JSON.parse(row!.field_clock as string)).toEqual({
      user_id: created,
      book_id: created,
      created_at: created,
      status: changed,
    });
    const entries = await outbox(db);
    expect(entries.map((entry) => JSON.parse(entry.columns))).toEqual([
      { user_id: 'u', book_id: 'b', created_at: created, status: 'own' },
      { status: 'read' },
    ]);
  });

  it('freezes the values: a later write never changes a pending entry', async () => {
    const db = await database();
    const changes = { status: 'own' as string };
    await enqueueWrite(db, (tx) =>
      tx.writeRow({ table: 'user_books', id: 'ub-1', op: 'upsert', insert: { user_id: 'u', book_id: 'b', created_at: tx.now }, changes }),
    );
    changes.status = 'want';
    await enqueueWrite(db, (tx) => tx.writeRow({ table: 'user_books', id: 'ub-1', op: 'upsert', changes: { status: 'read' } }));
    const entries = await outbox(db);
    expect(JSON.parse(entries[0].columns).status).toBe('own');
    expect(JSON.parse(entries[1].columns)).toEqual({ status: 'read' });
  });

  it('writes nothing when the transaction fails, and the next write still runs', async () => {
    const db = await database();
    const failed = await enqueueWrite(db, async (tx) => {
      await tx.writeRow({
        table: 'user_books',
        id: 'ub-1',
        op: 'upsert',
        insert: { user_id: 'u', book_id: 'b', created_at: tx.now },
        changes: { status: 'own' },
      });
      throw new Error('boom');
    });
    expect(failed).toMatchObject({ ok: false, error: { code: 'db_write_failed' } });
    expect(await db.getAllAsync('SELECT id FROM user_books', [])).toEqual([]);
    expect(await outbox(db)).toEqual([]);

    // A constraint failure (an Estado that is not a code) also rolls back the outbox entry.
    const invalid = await enqueueWrite(db, (tx) =>
      tx.writeRow({ table: 'user_books', id: 'ub-2', op: 'upsert', insert: { user_id: 'u', book_id: 'c', created_at: tx.now }, changes: { status: 'Quiero' } }),
    );
    expect(invalid.ok).toBe(false);
    expect(await outbox(db)).toEqual([]);

    const next = await enqueueWrite(db, (tx) =>
      tx.writeRow({ table: 'user_books', id: 'ub-3', op: 'upsert', insert: { user_id: 'u', book_id: 'd', created_at: tx.now }, changes: { status: 'want' } }),
    );
    expect(next.ok).toBe(true);
    expect((await outbox(db)).map((entry) => entry.row_id)).toEqual(['ub-3']);
  });

  it('serializes concurrent writes: seq strictly grows in the order they were queued', async () => {
    const db = await database();
    const order: string[] = [];
    const statuses = ['want', 'own', 'reading', 'read', 'abandoned'];
    await Promise.all(
      statuses.map((status, index) =>
        enqueueWrite(db, async (tx) => {
          order.push(`start ${index}`);
          // A slow step inside the transaction: no other write may start meanwhile.
          await new Promise((resolve) => setTimeout(resolve, 5 - index));
          await tx.writeRow({
            table: 'user_books',
            id: 'ub-1',
            op: 'upsert',
            insert: { user_id: 'u', book_id: 'b', created_at: tx.now },
            changes: { status },
          });
          order.push(`end ${index}`);
        }),
      ),
    );
    expect(order).toEqual(statuses.flatMap((_, index) => [`start ${index}`, `end ${index}`]));
    const entries = await outbox(db);
    expect(entries.map((entry) => entry.seq)).toEqual([1, 2, 3, 4, 5]);
    expect(entries.map((entry) => JSON.parse(entry.columns).status)).toEqual(statuses);
    expect(await db.getFirstAsync('SELECT status FROM user_books', [])).toEqual({ status: 'abandoned' });
  });

  it('tells the listeners of the changed tables only after commit, and never after a failure', async () => {
    const db = await database();
    const heard: string[] = [];
    const offUserBooks = onTableChange('user_books', () => heard.push('user_books'));
    const offBooks = onTableChange('books', () => heard.push('books'));
    const offOutbox = onTableChange('outbox', () => heard.push('outbox'));
    try {
      await enqueueWrite(db, async (tx) => {
        tx.touch('books');
        await tx.writeRow({
          table: 'user_books',
          id: 'ub-1',
          op: 'upsert',
          insert: { user_id: 'u', book_id: 'b', created_at: tx.now },
          changes: { status: 'own' },
        });
        expect(heard).toEqual([]);
      });
      expect(heard.sort()).toEqual(['books', 'outbox', 'user_books']);
      heard.length = 0;
      await enqueueWrite(db, async (tx) => {
        tx.touch('books');
        throw new Error('boom');
      });
      expect(heard).toEqual([]);
    } finally {
      offUserBooks();
      offOutbox();
      offBooks();
    }
  });

  it('refuses tables that are not synced and columns the queue owns', async () => {
    const db = await database();
    const table = await enqueueWrite(db, (tx) =>
      tx.writeRow({ table: 'profiles' as 'user_books', id: 'x', op: 'upsert', changes: { country: 'CO' } }),
    );
    expect(table.ok).toBe(false);
    const column = await enqueueWrite(db, (tx) =>
      tx.writeRow({ table: 'user_books', id: 'x', op: 'upsert', changes: { field_clock: '{}' } }),
    );
    expect(column.ok).toBe(false);
    const empty = await enqueueWrite(db, (tx) => tx.writeRow({ table: 'user_books', id: 'x', op: 'upsert', changes: {} }));
    expect(empty.ok).toBe(false);
    expect(await outbox(db)).toEqual([]);
  });

  it('refuses to change user_id, book_id or created_at of an existing row', async () => {
    const db = await database();
    await enqueueWrite(db, (tx) => tx.writeRow(newRow('ub-1')));
    for (const changes of [{ user_id: 'v' }, { book_id: 'other' }, { created_at: 'x' }] as Record<string, string>[]) {
      const result = await enqueueWrite(db, (tx) =>
        tx.writeRow({ table: 'user_books', id: 'ub-1', op: 'upsert', changes }),
      );
      expect(result).toMatchObject({ ok: false, error: { code: 'db_write_failed' } });
    }
    expect(await outbox(db)).toHaveLength(1);
  });

  it('keeps operations and deleted_at consistent', async () => {
    const db = await database();
    await enqueueWrite(db, (tx) => tx.writeRow(newRow('ub-1')));
    const attempt = (op: 'upsert' | 'delete' | 'restore', changes: Record<string, string | null>, id = 'ub-1') =>
      enqueueWrite(db, (tx) => tx.writeRow({ table: 'user_books', id, op, changes }));
    // An upsert never deletes nor restores; a delete sets deleted_at; a restore clears it.
    expect((await attempt('upsert', { deleted_at: '2026-12-31T00:00:00.000Z' })).ok).toBe(false);
    expect((await attempt('upsert', { deleted_at: null })).ok).toBe(false);
    expect((await attempt('delete', { status: 'read' })).ok).toBe(false);
    expect((await attempt('delete', { deleted_at: null })).ok).toBe(false);
    expect((await attempt('restore', { status: 'read' })).ok).toBe(false);
    expect((await attempt('restore', { deleted_at: '2026-12-31T00:00:00.000Z' })).ok).toBe(false);
    // Delete and restore need an existing row.
    expect((await attempt('delete', { deleted_at: '2026-12-31T00:00:00.000Z' }, 'missing')).ok).toBe(false);
    expect((await attempt('delete', { deleted_at: '2026-12-31T00:00:00.000Z' })).ok).toBe(true);
    expect((await attempt('restore', { deleted_at: null })).ok).toBe(true);
    expect((await outbox(db)).map((entry) => entry.op)).toEqual(['upsert', 'delete', 'restore']);
  });

  it('gives every write a strictly later time, even within the same millisecond', async () => {
    const db = await database();
    const now = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-31T12:00:00.000Z'));
    try {
      const times: string[] = [];
      for (let index = 0; index < 3; index += 1) {
        const result = await enqueueWrite(db, async (tx) => tx.now);
        if (result.ok) times.push(result.value);
      }
      expect(times).toHaveLength(3);
      expect([...times].sort()).toEqual(times);
      expect(new Set(times).size).toBe(3);
    } finally {
      now.mockRestore();
    }
  });

  it('drains: waits for every queued write', async () => {
    const db = await database();
    let finished = false;
    void enqueueWrite(db, async (tx) => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      await tx.writeRow(newRow('ub-1'));
      finished = true;
    });
    await drainWrites();
    expect(finished).toBe(true);
    expect(await outbox(db)).toHaveLength(1);
  });
});

describe('the native queue without exclusive transactions', () => {
  it('fails the write instead of running it outside a transaction', async () => {
    const db = await database();
    const { withExclusiveTransactionAsync: _unused, ...web } = db;
    const result = await nativeEnqueueWrite(web as typeof db, (tx) => tx.writeRow(newRow('ub-1')));
    expect(result).toMatchObject({ ok: false, error: { code: 'db_write_failed' } });
  });
});

describe('the web queue on the single connection', () => {
  it('never lets a profile save land inside another write (profile writes share the queue)', async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- the repository under the web queue
    const { createLocalProfileRepository } = require('../../repositories/profile-repository') as typeof import('../../repositories/profile-repository');
    const db = await database();
    const profiles = createLocalProfileRepository(db, webEnqueueWrite);
    const order: string[] = [];
    let releaseWrite: () => void = () => {};
    const slow = webEnqueueWrite(db, async (tx) => {
      order.push('write begins');
      await new Promise<void>((resolve) => (releaseWrite = resolve));
      await tx.writeRow(newRow('ub-1'));
      order.push('write ends');
    });
    const save = profiles
      .save({
        id: 'u',
        country: 'CO',
        createdAt: 'x',
        clientUpdatedAt: 'x',
        fieldClock: {},
        serverSeq: 1,
        deletedAt: null,
      })
      .then((result) => order.push(`profile ${result.ok ? 'saved' : 'failed'}`));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(order).toEqual(['write begins']);
    releaseWrite();
    await Promise.all([slow, save]);
    expect(order).toEqual(['write begins', 'write ends', 'profile saved']);
  });
});
