import { isAuthRetryableFetchError } from '@supabase/supabase-js';

/** A failure to reach Supabase at all (offline, timeout), as opposed to an answer with an error. */
export function isNetworkFailure(cause: unknown): boolean {
  if (isAuthRetryableFetchError(cause)) return true;
  // By name too: the class may come from another realm or copy of the code.
  const name = (cause as { name?: unknown } | null)?.name;
  return cause instanceof TypeError || name === 'TypeError' || name === 'AbortError';
}

/** How long a read from Supabase may take before the Reader is treated as offline. */
export const REMOTE_READ_TIMEOUT_MS = 10_000;
