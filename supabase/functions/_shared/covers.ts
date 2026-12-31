/**
 * Uploaded covers (Historia 2.9): one JPEG per Libro in the private Storage bucket `covers`, named
 * `<book_id>.jpg`. Read with the same rule as the Libro's row of `books` (policies in
 * supabase/migrations/20270101000000_community_books.sql), so `cover_url` is the authenticated
 * object URL: the app asks Storage for a signed URL to show it (src/data/media/cover-source.ts).
 */
export const COVERS_BUCKET = 'covers';

/** The object of a Libro's cover in the bucket. */
export function coverObjectName(bookId: string): string {
  return `${bookId.toLowerCase()}.jpg`;
}

/**
 * The `cover_url` of a Libro's uploaded cover: `<SUPABASE_URL>/storage/v1/object/authenticated/
 * covers/<id>.jpg`. Null when the project URL is not https (`books.cover_url` only takes https).
 */
export function coverObjectUrl(supabaseUrl: string, bookId: string): string | null {
  const base = supabaseUrl.replace(/\/+$/, '');
  if (!base.startsWith('https://')) return null;
  return `${base}/storage/v1/object/authenticated/${COVERS_BUCKET}/${coverObjectName(bookId)}`;
}
