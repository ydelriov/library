import { SESSION_STORAGE_KEY, sessionStorage } from '../supabase/client';

/**
 * Reads the user id of the session kept in secure-store, without contacting Supabase.
 * Used when the token refresh fails offline: Supabase keeps the stored session but reports
 * none, and the Reader must still get in.
 */
export async function readStoredUserId(): Promise<string | null> {
  try {
    const raw = await sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const { refresh_token: refreshToken, user } = parsed as {
      refresh_token?: unknown;
      user?: { id?: unknown };
    };
    if (typeof refreshToken !== 'string' || !refreshToken) return null;
    return typeof user?.id === 'string' ? user.id : null;
  } catch {
    return null;
  }
}
