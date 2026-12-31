import type { Profile } from '@/domain/profile';
import { appError, err, ok, type Result } from '@/domain/result';

import { profileFromRow, profileToRow } from '../db/case';
import type { Database } from '../db/database';
import { enqueueWrite as defaultEnqueueWrite } from '../db/write-queue';
import { getSupabase } from '../supabase/client';
import { isNetworkFailure, REMOTE_READ_TIMEOUT_MS } from '../supabase/network';

/**
 * The Reader's profile, the same for the features whether it lives in SQLite (`local`) or is read
 * from Supabase (`online`, browsers without `crossOriginIsolated`). session-database.ts decides
 * which one the app uses. Never throws.
 */
export interface ProfileRepository {
  /** The Reader's profile, or null when there is none (or it was deleted). */
  get(userId: string): Promise<Result<Profile | null>>;
  /**
   * Keeps a profile brought from Supabase (never over a newer one: higher `server_seq`). Tells the
   * `profiles` listeners.
   */
  save(profile: Profile): Promise<Result<void>>;
}

const PROFILE_COLUMNS = 'id, country, created_at, client_updated_at, field_clock, server_seq, deleted_at';

/**
 * Local repository over the Reader's SQLite database. Errors are `db_unavailable`. Saving goes
 * through the write queue (without an outbox entry: the profile is the server's copy), so it never
 * lands inside another write's transaction on the web's single connection.
 */
export function createLocalProfileRepository(
  db: Database,
  enqueueWrite: typeof defaultEnqueueWrite = defaultEnqueueWrite,
): ProfileRepository {
  return {
    async get(userId) {
      try {
        const row = await db.getFirstAsync<Record<string, unknown>>(
          `SELECT ${PROFILE_COLUMNS} FROM profiles WHERE id = ? AND deleted_at IS NULL`,
          [userId],
        );
        return ok(profileFromRow(row));
      } catch (cause) {
        return err(appError('db_unavailable', cause));
      }
    },
    async save(profile) {
      const row = profileToRow(profile);
      const saved = await enqueueWrite(db, async (tx) => {
        await tx.db.runAsync(
          `INSERT INTO profiles (${PROFILE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET
             country = excluded.country,
             created_at = excluded.created_at,
             client_updated_at = excluded.client_updated_at,
             field_clock = excluded.field_clock,
             server_seq = excluded.server_seq,
             deleted_at = excluded.deleted_at
           WHERE excluded.server_seq >= profiles.server_seq`,
          [
            row.id,
            row.country,
            row.created_at,
            row.client_updated_at,
            row.field_clock,
            row.server_seq,
            row.deleted_at,
          ],
        );
        // Told after COMMIT by the queue.
        tx.touch('profiles');
      });
      return saved.ok ? ok(undefined) : err(appError('db_unavailable', saved.error.cause));
    },
  };
}

/**
 * Reads the Reader's own row in Supabase `profiles` as it comes (RLS: only their own; a
 * soft-deleted one does not count). Errors: `profile_network` when Supabase cannot be reached or
 * does not answer in time, `profile_unknown` for any other failure.
 */
export async function fetchRemoteProfileRow(
  userId: string,
): Promise<Result<Record<string, unknown> | null>> {
  const supabase = getSupabase();
  if (!supabase) return err(appError('profile_unknown', new Error('Supabase is not configured')));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REMOTE_READ_TIMEOUT_MS);
  try {
    const { data, error, status } = await supabase
      .from('profiles')
      .select(PROFILE_COLUMNS)
      .eq('id', userId)
      .is('deleted_at', null)
      .abortSignal(controller.signal)
      .maybeSingle();
    // supabase-js reports a fetch that never got an answer (offline, aborted) with status 0; any
    // HTTP answer, 5xx included, is a server error.
    if (error) return err(appError(status === 0 ? 'profile_network' : 'profile_unknown', error));
    return ok((data as Record<string, unknown> | null | undefined) ?? null);
  } catch (cause) {
    return err(appError(isNetworkFailure(cause) ? 'profile_network' : 'profile_unknown', cause));
  } finally {
    clearTimeout(timer);
  }
}

/** The Reader's profile in Supabase, or null. A row that is not a valid profile is `profile_unknown`. */
export async function fetchRemoteProfile(userId: string): Promise<Result<Profile | null>> {
  const row = await fetchRemoteProfileRow(userId);
  if (!row.ok || row.value === null) return row as Result<null>;
  const profile = profileFromRow(row.value);
  if (!profile) return err(appError('profile_unknown', new Error('Invalid profile row')));
  return ok(profile);
}

/**
 * Online-only repository (no local database): reads from Supabase every time. `save` keeps
 * nothing (the client never writes `profiles`; only `accept-consent` does), so nothing changes and
 * no listener is told.
 */
export function createOnlineProfileRepository(): ProfileRepository {
  return {
    get: fetchRemoteProfile,
    async save() {
      return ok(undefined);
    },
  };
}
