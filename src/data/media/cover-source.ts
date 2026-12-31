import { getSupabase } from '../supabase/client';
import { COVERS_BUCKET } from './covers';

/** How long a signed cover URL lives. It is asked again a little before it expires. */
export const SIGNED_COVER_TTL_S = 3600;
const RENEW_MARGIN_MS = 5 * 60_000;

const signed = new Map<string, { url: string; expiresAt: number }>();
const asking = new Map<string, Promise<string | null>>();

/** A signed URL of this object still valid now, if one was asked before. */
export function cachedSignedCover(object: string, now = Date.now()): string | null {
  const entry = signed.get(object);
  return entry && entry.expiresAt - RENEW_MARGIN_MS > now ? entry.url : null;
}

/**
 * A URL the image component can load for a cover of the private `covers` bucket (Historia 2.9):
 * Storage signs it only when the Reader may read the Libro's row of `books` (same rule). Null when
 * it cannot be signed now (no connection, not allowed): the text cover is drawn instead. Asked once
 * per object at a time, and kept until shortly before it expires.
 */
export function signedCover(object: string): Promise<string | null> {
  const cached = cachedSignedCover(object);
  if (cached) return Promise.resolve(cached);
  const pending = asking.get(object);
  if (pending) return pending;
  const supabase = getSupabase();
  if (!supabase) return Promise.resolve(null);
  const request = supabase.storage
    .from(COVERS_BUCKET)
    .createSignedUrl(object, SIGNED_COVER_TTL_S)
    .then(({ data, error }) => {
      if (error || !data?.signedUrl) return null;
      signed.set(object, { url: data.signedUrl, expiresAt: Date.now() + SIGNED_COVER_TTL_S * 1000 });
      return data.signedUrl;
    })
    .catch(() => null)
    .finally(() => {
      asking.delete(object);
    });
  asking.set(object, request);
  return request;
}

/** Forgets every signed URL (signing out: they belong to the Reader's session). */
export function clearSignedCovers(): void {
  signed.clear();
}
