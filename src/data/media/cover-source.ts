import { getSupabase } from '../supabase/client';
import { COVERS_BUCKET } from './covers';

/** How long a signed cover URL lives. It is asked again a little before it expires. */
export const SIGNED_COVER_TTL_S = 3600;
/** A signed URL is renewed this long before it expires. */
export const RENEW_MARGIN_MS = 5 * 60_000;
/** After a failed signing, the same cover is not asked again for this long (text cover meanwhile). */
export const FAILED_SIGNING_TTL_MS = 30_000;

const signed = new Map<string, { url: string; expiresAt: number }>();
const failed = new Map<string, number>();
const asking = new Map<string, Promise<string | null>>();
// Bumped when the Reader changes: answers asked by an earlier session are dropped.
let generation = 0;

/** A signed URL of this object still valid now (not in its renewal margin), if one was asked before. */
export function cachedSignedCover(object: string, now = Date.now()): string | null {
  const entry = signed.get(object);
  return entry && entry.expiresAt - RENEW_MARGIN_MS > now ? entry.url : null;
}

/** When the cached signed URL of this object should be renewed (ms epoch), or null. */
export function signedCoverRenewsAt(object: string): number | null {
  const entry = signed.get(object);
  return entry ? entry.expiresAt - RENEW_MARGIN_MS : null;
}

/**
 * A URL the image component can load for a cover of the private `covers` bucket (Historia 2.9):
 * Storage signs it only when the Reader may read the Libro's row of `books` (same rule). Null when
 * it cannot be signed now (no connection, not allowed; not asked again for FAILED_SIGNING_TTL_MS):
 * the text cover is drawn instead. Asked once per object at a time, and kept until shortly before
 * it expires.
 */
export function signedCover(object: string, now = Date.now()): Promise<string | null> {
  const cached = cachedSignedCover(object, now);
  if (cached) return Promise.resolve(cached);
  if ((failed.get(object) ?? 0) > now) return Promise.resolve(null);
  const pending = asking.get(object);
  if (pending) return pending;
  const supabase = getSupabase();
  if (!supabase) return Promise.resolve(null);
  const session = generation;
  const request = supabase.storage
    .from(COVERS_BUCKET)
    .createSignedUrl(object, SIGNED_COVER_TTL_S)
    .then(({ data, error }) => (error || !data?.signedUrl ? null : data.signedUrl))
    .catch(() => null)
    .then((url) => {
      // Signed for a Reader who is gone: nobody keeps it.
      if (session !== generation) return null;
      asking.delete(object);
      if (url) {
        signed.set(object, { url, expiresAt: Date.now() + SIGNED_COVER_TTL_S * 1000 });
        failed.delete(object);
      } else {
        failed.set(object, Date.now() + FAILED_SIGNING_TTL_MS);
      }
      return url;
    });
  asking.set(object, request);
  return request;
}

/** Forgets every signed URL and pending signing (the Reader changed: they belong to their session). */
export function clearSignedCovers(): void {
  generation += 1;
  signed.clear();
  failed.clear();
  asking.clear();
}
