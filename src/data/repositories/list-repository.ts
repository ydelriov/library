import { newListId } from '@/domain/ids';
import { foldListName, sortLists, validateListName, type ListItem, type ReadingList } from '@/domain/list';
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
  /**
   * Whether this device has downloaded the Reader's Listas at least once (its `lists` cursor
   * exists): until then «no Listas» may be false. Always true online.
   */
  listsDownloaded(): Promise<Result<boolean>>;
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
 * A new write for this Lista (a rename sends its name again, a delete ends it) replaces what the
 * server refused of it before: those refusals are no longer pending for the Reader. Inside the
 * caller's transaction.
 */
async function forgetRefusals(tx: WriteTransaction, listId: string): Promise<void> {
  await tx.db.runAsync(`DELETE FROM outbox_dead WHERE "table" = 'lists' AND row_id = ?`, [listId]);
  tx.touch('outbox');
}

/** Whether the server refused some write of this Lista for good. */
async function hasRefusal(tx: WriteTransaction, listId: string): Promise<boolean> {
  const row = await tx.db.getFirstAsync<{ seq: number }>(
    `SELECT seq FROM outbox_dead WHERE "table" = 'lists' AND row_id = ? LIMIT 1`,
    [listId],
  );
  return row !== null;
}

/**
 * The Listas as Mis Listas shows them, by name. `nameConflict`: the server refused the name
 * (`duplicate_name`), or the Lista never reached the server and a Lista the download brought has
 * the same name (it will be refused: said at once). `refused`: the code of another refusal.
 */
export function listItems(rows: { list: ReadingList; deadCodes: string[] }[]): ListItem[] {
  const synced = new Set(rows.filter((row) => row.list.serverSeq > 0).map((row) => foldListName(row.list.name)));
  const items = rows.map(({ list, deadCodes }) => ({
    list,
    nameConflict: deadCodes.includes(DUPLICATE_NAME) || (list.serverSeq === 0 && synced.has(foldListName(list.name))),
    refused: deadCodes.find((code) => code !== DUPLICATE_NAME) ?? null,
  }));
  const order = sortLists(items.map((item) => item.list));
  return order.map((list) => items.find((item) => item.list === list)!);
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
             (SELECT json_group_array(error_code) FROM (
                SELECT coalesce(d.error_code, '') AS error_code FROM outbox_dead d
                WHERE d."table" = 'lists' AND d.row_id = lists.id ORDER BY d.seq DESC
             )) AS dead_codes
           FROM lists WHERE user_id = ? AND deleted_at IS NULL`,
          [user],
        );
        return ok(
          listItems(
            rows.flatMap((row) => {
              const list = listFromRow(row);
              const codes: unknown = typeof row.dead_codes === 'string' ? JSON.parse(row.dead_codes) : [];
              const deadCodes = Array.isArray(codes) ? codes.filter((code): code is string => typeof code === 'string') : [];
              return list ? [{ list, deadCodes }] : [];
            }),
          ),
        );
      } catch (cause) {
        return err(appError('db_unavailable', cause));
      }
    },
    async listsDownloaded() {
      try {
        const row = await db.getFirstAsync<{ cursor: number }>(
          `SELECT cursor FROM sync_cursors WHERE table_name = 'lists'`,
          [],
        );
        return ok(row !== null);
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
        // The same name again still goes up when the server refused this Lista: it is sent again.
        const refused = await hasRefusal(tx, id);
        if (checked.name === row.name && !refused) return ok({ listId: id, change: 'unchanged' });
        await tx.writeRow({ table: 'lists', id, op: 'upsert', changes: { name: checked.name } });
        if (refused) await forgetRefusals(tx, id);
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
        await forgetRefusals(tx, id);
        return ok({ listId: id, change: 'deleted' });
      });
      return written.ok ? written.value : written;
    },
  };
}
