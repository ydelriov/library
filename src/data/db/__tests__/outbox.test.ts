import { migrate } from '../migrate';
import { pendingColumns } from '../outbox';
import { openNodeDatabase } from './node-database';

describe('pendingColumns', () => {
  it('joins the columns of every pending entry of the row, and ignores malformed ones', async () => {
    const db = openNodeDatabase();
    await migrate(db);
    const add = (rowId: string, columns: string, table = 'user_books') =>
      db.runAsync('INSERT INTO outbox ("table", row_id, op, columns, created_at) VALUES (?, ?, ?, ?, ?)', [
        table,
        rowId,
        'upsert',
        columns,
        'x',
      ]);
    await add('a', JSON.stringify({ status: 'own' }));
    await add('a', JSON.stringify({ deleted_at: null, status: 'read' }));
    await add('a', '{not json');
    await add('a', '[1, 2]');
    await add('b', JSON.stringify({ created_at: 'x' }));
    await add('a', JSON.stringify({ book_id: 'z' }), 'other');

    expect([...(await pendingColumns(db, 'user_books', 'a'))].sort()).toEqual(['deleted_at', 'status']);
    expect([...(await pendingColumns(db, 'user_books', 'c'))]).toEqual([]);
  });
});
