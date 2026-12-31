import { newListId } from '@/domain/ids';
import { sortLists, validateListName, type ListItem, type ReadingList } from '@/domain/list';
import { appError, err, ok, type AppErrorCode, type Result } from '@/domain/result';

import { listFromRow } from '../db/case';
import type { Database } from '../db/database';
import { enqueueWrite as defaultEnqueueWrite, type WriteTransaction } from '../db/write-queue';

/** What renaming or deleting did: `renamed` / `deleted`, or `unchanged` (the same name: nothing written). */
export interface ListOutcome {
  listId: string;
  change: 'renamed' | 'deleted' | 'unchanged';
}

/** The code with which the server refuses a Lista whose name another live Lista of the Reader has. */
export const DUPLICATE_NAME = 'duplicate_name';

/**
 * The Reader's Listas (Historia 3.2). Every write goes through the write queue (one transaction:
 * the row, its `field_clock` and an outbox entry) and works without connection. Names are checked
 * here too (src/domain/list.ts `validateListName`): `list_name_invalid` (empty, too long) and
 * `list_name_duplicate` (another live Lista of the Reader has it, without regard to case or
 * accents). Never throws: reads fail with `db_unavailable`, writes with `db_write_failed`, and a
 * Lista that is not there (or was deleted) with `list_missing`.
 */
export interface ListRepository {
  /** The Reader's live Listas, by name. */
  listLists(): Promise<Result<ListItem[]>>;
  /** Creates a Lista (id UUID v7) with this name. */
  createList(name: string): Promise<Result<ReadingList>>;
  /** Renames a live Lista: an upsert of `name` (LWW with the Reader's other phones). */
  renameList(listId: string, name: string): Promise<Result<ListOutcome>>;
  /**
   * Deletes a Lista: op `delete` with `deleted_at` (sticky). Its Libros stay in the Biblioteca with
   * their Estado (`list_books` and its cascade come with Historia 3.3).
   */
  deleteList(listId: string): Promise<Result<ListOutcome>>;
}

type EnqueueWrite = typeof defaultEnqueueWrite;

export const LIST_COLUMNS = 'id, user_id, name, created_at, client_updated_at, field_clock, server_seq, deleted_at';

/** Ids as stored: trimmed and lowercase (UUIDs compare without case). */
function normalizeId(id: string): string {
  return id.trim().toLowerCase();
}

/** The code of a name problem, as the repositories answer it. */
export function nameProblemCode(problem: 'name_required' | 'name_too_long' | 'name_duplicate'): AppErrorCode {
  return problem === 'name_duplicate' ? 'list_name_duplicate' : 'list_name_invalid';
}

/** The Reader's live Listas (id and name), inside the caller's transaction. */
function liveNames(tx: WriteTransaction, userId: string): Promise<{ id: string; name: string }[]> {
  return tx.db.getAllAsync<{ id: string; name: string }>(
    'SELECT id, name FROM lists WHERE user_id = ? AND deleted_at IS NULL',
    [userId],
  );
}

/**
 * A write for this Lista replaces the one the server refused for its name (another phone had
 * created one with the same name): that refusal is no longer pending for the Reader. Inside the
 * caller's transaction.
 */
async function forgetNameConflict(tx: WriteTransaction, listId: string): Promise<void> {
  await tx.db.runAsync(`DELETE FROM outbox_dead WHERE "table" = 'lists' AND row_id = ? AND error_code = ?`, [
    listId,
    DUPLICATE_NAME,
  ]);
  tx.touch('outbox');
}

/** The repository of `userId`'s Listas over their SQLite database. */
export function createLocalListRepository(
  db: Database,
  userId: string,
  enqueueWrite: EnqueueWrite = defaultEnqueueWrite,
): ListRepository {
  const user = normalizeId(userId);

  return {
    async listLists() {
      try {
        const rows = await db.getAllAsync<Record<string, unknown>>(
          `SELECT ${LIST_COLUMNS},
             EXISTS (
               SELECT 1 FROM outbox_dead d
               WHERE d."table" = 'lists' AND d.row_id = lists.id AND d.error_code = ?
             ) AS name_conflict
           FROM lists WHERE user_id = ? AND deleted_at IS NULL`,
          [DUPLICATE_NAME, user],
        );
        const items = rows.flatMap((row) => {
          const list = listFromRow(row);
          return list ? [{ list, nameConflict: Number(row.name_conflict) === 1 }] : [];
        });
        const order = sortLists(items.map((item) => item.list));
        return ok(order.map((list) => items.find((item) => item.list === list)!));
      } catch (cause) {
        return err(appError('db_unavailable', cause));
      }
    },
    async createList(raw) {
      const written = await enqueueWrite(db, async (tx): Promise<Result<ReadingList>> => {
        const checked = validateListName(raw, await liveNames(tx, user));
        if (!checked.ok) return err(appError(nameProblemCode(checked.problem)));
        const id = newListId();
        await tx.writeRow({
          table: 'lists',
          id,
          op: 'upsert',
          insert: { user_id: user, created_at: tx.now },
          changes: { name: checked.name },
        });
        return ok({
          id,
          userId: user,
          name: checked.name,
          createdAt: tx.now,
          clientUpdatedAt: tx.now,
          fieldClock: { user_id: tx.now, created_at: tx.now, name: tx.now },
          serverSeq: 0,
          deletedAt: null,
        });
      });
      return written.ok ? written.value : written;
    },
    async renameList(rawId, raw) {
      const id = normalizeId(rawId);
      const written = await enqueueWrite(db, async (tx): Promise<Result<ListOutcome>> => {
        const row = await tx.db.getFirstAsync<{ name: string }>(
          'SELECT name FROM lists WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
          [id, user],
        );
        if (!row) return err(appError('list_missing'));
        const checked = validateListName(raw, await liveNames(tx, user), id);
        if (!checked.ok) return err(appError(nameProblemCode(checked.problem)));
        if (checked.name === row.name) return ok({ listId: id, change: 'unchanged' });
        await tx.writeRow({ table: 'lists', id, op: 'upsert', changes: { name: checked.name } });
        await forgetNameConflict(tx, id);
        return ok({ listId: id, change: 'renamed' });
      });
      return written.ok ? written.value : written;
    },
    async deleteList(rawId) {
      const id = normalizeId(rawId);
      const written = await enqueueWrite(db, async (tx): Promise<Result<ListOutcome>> => {
        const row = await tx.db.getFirstAsync<{ id: string }>(
          'SELECT id FROM lists WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
          [id, user],
        );
        if (!row) return err(appError('list_missing'));
        await tx.writeRow({ table: 'lists', id, op: 'delete', changes: { deleted_at: tx.now } });
        await forgetNameConflict(tx, id);
        return ok({ listId: id, change: 'deleted' });
      });
      return written.ok ? written.value : written;
    },
  };
}
