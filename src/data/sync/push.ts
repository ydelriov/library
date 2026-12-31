import { appError, err, ok, type Result } from '@/domain/result';

import { getSupabase } from '../supabase/client';
import { isNetworkFailure } from '../supabase/network';
import type { EntryResult, PushEntry } from './entry';
import { SYNC_SCHEMA_VERSION } from './schema-version';

export const SYNC_PUSH_RPC = 'sync_push';

/** How long one upload may take before it counts as a network failure (and is retried). */
export const SYNC_PUSH_TIMEOUT_MS = 20_000;

/**
 * What `sync_push` answered: a result per entry, or a code for the whole call. `app_outdated`: this
 * app is older than `app_config.min_supported_version` (mandatory update). `account_deleted`: the
 * Reader's account no longer exists (the app deletes its local data and signs out).
 */
export type PushResponse =
  | { kind: 'results'; results: EntryResult[] }
  | { kind: 'app_outdated' }
  | { kind: 'account_deleted' };

/** Sends one batch to the server. Injectable in tests. */
export type PushBatch = (entries: PushEntry[]) => Promise<Result<PushResponse>>;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;

function entryResult(value: unknown): EntryResult | null {
  if (!isObject(value) || typeof value.seq !== 'number') return null;
  if (value.status === 'applied' || value.status === 'stale') return { seq: value.seq, status: value.status };
  if (value.status === 'rejected' && typeof value.code === 'string' && value.code) {
    return { seq: value.seq, status: 'rejected', code: value.code };
  }
  return null;
}

/** The server's answer, checked. Null when it is not what `sync_push` returns. */
export function parsePushResponse(data: unknown): PushResponse | null {
  if (!isObject(data)) return null;
  if (data.code === 'app_outdated' || data.code === 'account_deleted') return { kind: data.code };
  if (!Array.isArray(data.results)) return null;
  const results = data.results.map(entryResult);
  if (results.some((result) => result === null)) return null;
  return { kind: 'results', results: results as EntryResult[] };
}

/** A 401, or PostgREST's JWT errors (expired or invalid token): the Reader must sign in again. */
export function isSessionError(status: number, error: unknown): boolean {
  if (status === 401) return true;
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  return (typeof code === 'string' && code.startsWith('PGRST3')) || (typeof message === 'string' && /JWT/i.test(message));
}

/**
 * Uploads a batch of pending writes with the RPC `sync_push` (AD-2), with this app's
 * `schema_version`. Never throws. Errors: `sync_session` (401 or an expired/invalid JWT: the Reader
 * must sign in again; the engine does not retry it) and the transient ones the engine retries:
 * `sync_network` (no connection, no answer in time) or `sync_unknown` (any other failure: 5xx, an
 * answer this app does not understand such as `schema_unsupported`).
 */
export const pushBatch: PushBatch = async (entries) => {
  const supabase = getSupabase();
  if (!supabase) return err(appError('sync_unknown', new Error('Supabase is not configured')));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SYNC_PUSH_TIMEOUT_MS);
  try {
    const { data, error, status } = await supabase
      .rpc(SYNC_PUSH_RPC, { p_schema_version: SYNC_SCHEMA_VERSION, p_entries: entries })
      .abortSignal(controller.signal);
    // supabase-js reports a request that never got an answer (offline, aborted) with status 0.
    if (error) {
      if (status === 0) return err(appError('sync_network', error));
      return err(appError(isSessionError(status, error) ? 'sync_session' : 'sync_unknown', error));
    }
    const response = parsePushResponse(data);
    if (!response) return err(appError('sync_unknown', new Error('Unexpected sync_push answer')));
    return ok(response);
  } catch (cause) {
    return err(appError(isNetworkFailure(cause) ? 'sync_network' : 'sync_unknown', cause));
  } finally {
    clearTimeout(timer);
  }
};
