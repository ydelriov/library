import { getSupabase } from '../supabase/client';
import { REMOTE_READ_TIMEOUT_MS } from '../supabase/network';
import { SYNC_SCHEMA_VERSION } from './schema-version';

/**
 * Reads `app_config.min_supported_version` (read-only for clients) and says whether this app is
 * too old for the server. Null when it cannot tell (offline, not configured, no row): the app goes
 * on, and `sync_push` answers `app_outdated` anyway on the next upload. Never throws.
 */
export async function isAppOutdated(): Promise<boolean | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REMOTE_READ_TIMEOUT_MS);
  try {
    const { data, error } = await supabase
      .from('app_config')
      .select('min_supported_version')
      .eq('id', 1)
      .abortSignal(controller.signal)
      .maybeSingle();
    const min = (data as { min_supported_version?: unknown } | null)?.min_supported_version;
    if (error || typeof min !== 'number') return null;
    return SYNC_SCHEMA_VERSION < min;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
