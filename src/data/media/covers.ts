import { appError, err, ok, type Result } from '@/domain/result';

import { getSupabase } from '../supabase/client';
import { isNetworkFailure } from '../supabase/network';

/**
 * Uploaded covers (Historia 2.9): one JPEG per Libro in the private Storage bucket `covers`, named
 * `<book_id>.jpg`, read with the same rule as the Libro's row of `books`. Same names as
 * supabase/functions/_shared/covers.ts (book-submit points `cover_url` at the object).
 */
export const COVERS_BUCKET = 'covers';

const OBJECT_URL = /\/storage\/v1\/object\/(?:authenticated|public|sign)\/covers\/([0-9a-f-]{36}\.jpg)(?:\?.*)?$/i;

/** The object of a Libro's cover in the bucket. */
export function coverObjectName(bookId: string): string {
  return `${bookId.trim().toLowerCase()}.jpg`;
}

/** The object of a `cover_url` that points to the `covers` bucket, or null for any other URL. */
export function coverObjectOf(url: string | null): string | null {
  if (!url) return null;
  const match = OBJECT_URL.exec(url);
  return match ? match[1].toLowerCase() : null;
}

/** The bytes of a `data:image/jpeg;base64,…` URI; null when it is not one. */
export function jpegBytes(dataUri: string): Uint8Array | null {
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUri);
  if (!match) return null;
  try {
    const binary = atob(match[1].replace(/\s+/g, ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/** `uploaded`, or `rejected` for good (Storage refused it: not the Reader's pending Libro, too big…). */
export type UploadOutcome = 'uploaded' | 'rejected';

/** Uploads a Libro's cover. Injectable in tests. */
export type UploadCover = (bookId: string, dataUri: string) => Promise<Result<UploadOutcome>>;

/**
 * Uploads (or replaces) the cover of a Libro created by hand to `covers/<book_id>.jpg`. Storage only
 * takes it from the creator of a pending Libro. Never throws. Errors are the transient ones the
 * engine retries: `sync_network` (no connection), `sync_session` (the token was refused: sign in
 * again), `sync_unknown` (5xx). A refusal for good (4xx, or a photo that is not a JPEG data URI)
 * is `rejected`.
 */
export const uploadCover: UploadCover = async (bookId, dataUri) => {
  const bytes = jpegBytes(dataUri);
  if (!bytes) return ok('rejected');
  const supabase = getSupabase();
  if (!supabase) return err(appError('sync_unknown', new Error('Supabase is not configured')));
  try {
    const { error } = await supabase.storage
      .from(COVERS_BUCKET)
      .upload(coverObjectName(bookId), bytes, { contentType: 'image/jpeg', upsert: true });
    if (!error) return ok('uploaded');
    const { status, message, originalError } = error as {
      status?: number;
      message?: string;
      originalError?: unknown;
    };
    if (originalError !== undefined || status === undefined || status === 0) {
      return err(appError(isNetworkFailure(originalError) || status === 0 ? 'sync_network' : 'sync_unknown', error));
    }
    if (status === 401 || (typeof message === 'string' && /jwt/i.test(message))) {
      return err(appError('sync_session', error));
    }
    if (status >= 400 && status < 500) return ok('rejected');
    return err(appError('sync_unknown', error));
  } catch (cause) {
    return err(appError(isNetworkFailure(cause) ? 'sync_network' : 'sync_unknown', cause));
  }
};
