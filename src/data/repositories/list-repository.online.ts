import { newListId } from '@/domain/ids';
import { sortLists, validateListName, type ReadingList } from '@/domain/list';
import { appError, err, ok, type AppErrorCode, type Result } from '@/domain/result';

import { listFromRow } from '../db/case';
import { emitTableChange } from '../db/change-bus';
import type { SqlValue } from '../db/database';
import type { RowOp } from '../db/write-queue-core';
import { getSupabase } from '../supabase/client';
import { isNetworkFailure, REMOTE_READ_TIMEOUT_MS } from '../supabase/network';
import { pushEntry } from '../sync/entry';
import { pushBatch as defaultPushBatch, type PushBatch } from '../sync/push';
import { markAppOutdated, reportAccountDeleted } from '../sync/status';
import { DUPLICATE_NAME, LIST_COLUMNS, nameProblemCode, type ListOutcome, type ListRepository } from './list-repository';

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;

function normalizeId(id: string): string {
  return id.trim().toLowerCase();
}

export interface OnlineListRepositoryOptions {
  push?: PushBatch;
  /** Listas per read (PostgREST's `max-rows` is 1000). */
  pageSize?: number;
  /** The phone's clock (ms). */
  now?: () => number;
}

/**
 * The Listas without a local database (browsers without `crossOriginIsolated`): reads `lists` from
 * Supabase (RLS: only the Reader's own) and writes each change at once through `sync_push`, with
 * the entry the phone's outbox would send. After a write the `lists` listeners are told. The name
 * checks are the phone's, against the Listas the server has now; the server checks them again
 * (`duplicate_name` → `list_name_duplicate`, `invalid_value` → `list_name_invalid`).
 *
 * Other errors as the online Biblioteca: `sync_network`, `sync_unknown`, `sync_rejected`,
 * `app_outdated`, `account_deleted`.
 */
export function createOnlineListRepository(userId: string, options: OnlineListRepositoryOptions = {}): ListRepository {
  const push = options.push ?? defaultPushBatch;
  const clock = options.now ?? Date.now;
  const pageSize = options.pageSize ?? 1000;
  const user = normalizeId(userId);
  let lastNow = 0;
  const nextNow = (): string => {
    const time = Math.max(clock(), lastNow + 1);
    lastNow = time;
    return new Date(time).toISOString();
  };

  /**
   * The Reader's live Listas from the server, by name, a page at a time (PostgREST answers at most
   * its `max-rows` per request). Errors: `sync_network` or `sync_unknown`.
   */
  async function readLists(): Promise<Result<ReadingList[]>> {
    const supabase = getSupabase();
    if (!supabase) return err(appError('sync_unknown', new Error('Supabase is not configured')));
    const lists: ReadingList[] = [];
    for (let from = 0; ; from += pageSize) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REMOTE_READ_TIMEOUT_MS);
      try {
        const { data, error, status } = await supabase
          .from('lists')
          .select(LIST_COLUMNS)
          .eq('user_id', user)
          .is('deleted_at', null)
          .order('name', { ascending: true })
          .order('id', { ascending: true })
          .range(from, from + pageSize - 1)
          .abortSignal(controller.signal);
        if (error) return err(appError(status === 0 ? 'sync_network' : 'sync_unknown', error));
        const rows = Array.isArray(data) ? data : [];
        for (const row of rows) {
          const list = isObject(row) ? listFromRow(row) : null;
          if (list) lists.push(list);
        }
        if (rows.length < pageSize) return ok(lists);
      } catch (cause) {
        return err(appError(isNetworkFailure(cause) ? 'sync_network' : 'sync_unknown', cause));
      } finally {
        clearTimeout(timer);
      }
    }
  }

  /** One `lists` entry through `sync_push`: it must be applied. */
  async function send(id: string, op: RowOp, columns: Record<string, SqlValue>, now: string): Promise<Result<void>> {
    const entry = pushEntry({ seq: 1, table: 'lists', rowId: id, op, columns, createdAt: now });
    const response = await push([entry]);
    if (!response.ok) return response;
    const answer = response.value;
    const fail = (code: AppErrorCode, cause?: unknown) => err(appError(code, cause));
    if (answer.kind === 'app_outdated') {
      markAppOutdated();
      return fail('app_outdated');
    }
    if (answer.kind === 'account_deleted') {
      reportAccountDeleted(user);
      return fail('account_deleted');
    }
    const result = answer.results.find((item) => item.seq === entry.seq);
    if (!result) return fail('sync_unknown');
    // Something may have landed: the listeners read again to show what the server has.
    emitTableChange('lists');
    if (result.status === 'rejected') {
      if (result.code === DUPLICATE_NAME) return fail('list_name_duplicate');
      if (result.code === 'invalid_value') return fail('list_name_invalid');
      return fail('sync_rejected', new Error(result.code));
    }
    // Another device changed it later (LWW kept theirs).
    if (result.status === 'stale') return fail('list_changed_elsewhere');
    return ok(undefined);
  }

  return {
    async listLists() {
      const lists = await readLists();
      if (!lists.ok) return lists;
      return ok(sortLists(lists.value).map((list) => ({ list, nameConflict: false, refused: null })));
    },
    listsDownloaded: async () => ok(true),
    async createList(raw) {
      const lists = await readLists();
      if (!lists.ok) return lists;
      const checked = validateListName(raw, lists.value);
      if (!checked.ok) return err(appError(nameProblemCode(checked.problem)));
      const id = newListId();
      const now = nextNow();
      const sent = await send(id, 'upsert', { user_id: user, created_at: now, name: checked.name }, now);
      if (!sent.ok) return sent;
      return ok({
        id,
        userId: user,
        name: checked.name,
        createdAt: now,
        clientUpdatedAt: now,
        fieldClock: { user_id: now, created_at: now, name: now },
        serverSeq: 0,
        deletedAt: null,
      });
    },
    async renameList(rawId, raw): Promise<Result<ListOutcome>> {
      const id = normalizeId(rawId);
      const lists = await readLists();
      if (!lists.ok) return lists;
      const current = lists.value.find((list) => list.id === id);
      if (!current) return err(appError('list_missing'));
      const checked = validateListName(raw, lists.value, id);
      if (!checked.ok) return err(appError(nameProblemCode(checked.problem)));
      if (checked.name === current.name) return ok({ listId: id, change: 'unchanged' });
      const sent = await send(id, 'upsert', { name: checked.name }, nextNow());
      if (!sent.ok && sent.error.code === 'list_changed_elsewhere') {
        // Read again what the server has now; the Reader sees it and decides.
        await readLists();
      }
      return sent.ok ? ok({ listId: id, change: 'renamed' }) : sent;
    },
    async deleteList(rawId): Promise<Result<ListOutcome>> {
      const id = normalizeId(rawId);
      const lists = await readLists();
      if (!lists.ok) return lists;
      if (!lists.value.some((list) => list.id === id)) return err(appError('list_missing'));
      const now = nextNow();
      const sent = await send(id, 'delete', { deleted_at: now }, now);
      return sent.ok ? ok({ listId: id, change: 'deleted' }) : sent;
    },
  };
}
