/**
 * book-submit: a Libro created by hand (Historia 2.9, AD-6). Stores it in `books` as a community
 * Libro (`source = 'community'`, `moderation_status = 'pending'`, `created_by` = the Reader of the
 * JWT) with its authors, or returns, untouched, the Libro that already has that ISBN when the
 * Reader may read it. Idempotent: sending the same Libro again returns the same answer.
 *
 * Request (JSON): { id, isbn?, title, authors: string[], publisher?, pageCount?, publishedYear?,
 * hasCover?, coverUploaded? }. With an ISBN the id must be the UUID v5 of its ISBN-13
 * (_shared/ids.ts; the phone computes the same); without one, the phone's UUID v7. `hasCover`: the
 * phone will upload a photo (informative). `coverUploaded`: the photo is in the `covers` bucket
 * (`<id>.jpg`); the phone sends the Libro again after uploading it, and only then its `cover_url`
 * points there (never before, so it never points to a missing object). Without an https project
 * URL (local stack) `cover_url` stays null.
 *
 * Answers (JSON):
 *   200 { book }                    the Libro as stored, with `moderationStatus` and `createdBy`
 *   400 { error: 'invalid_json' }   not a JSON object
 *   400 { error: 'invalid_book', field }  a field out of range (title 1–1000, authors 1–20 of 1–500,
 *                                   publisher ≤ 500, pages 1–100000, year 1000–2999, ISBN, id)
 *   401 { error: 'unauthorized' }   missing or invalid JWT
 *   405                             not POST
 *   409 { error: 'book_in_review' } another Reader's pending Libro has that ISBN: nothing about it
 *                                   is revealed; the app waits for its review (not permanent)
 *   409 { error: 'book_unavailable' }  a Libro with that ISBN exists and the Reader may not read
 *                                   it (rejected or removed): nothing about it is revealed
 *   409 { error: 'id_taken' }       without ISBN, the id belongs to another Reader's Libro
 *   429 { error: 'rate_limited' }   30 new pending Libros in 24 hours: the app tries again later
 *   500 { error: 'save_failed' }    `books` could not be written
 * 400 and 409 (but `book_in_review`) are permanent (the app moves the entry to `outbox_dead`);
 * `book_in_review` and 429 wait for the next launch; 5xx and network failures are retried.
 *
 * Pure request handling with injected dependencies (index.ts wires Deno and Supabase).
 */
import { authorIdFromName, bookIdFromIsbn13, isUuidV7 } from '../_shared/ids.ts';
import { normalizeIsbn } from '../_shared/isbn.ts';
import type { CommunityBookRow, CommunitySubmitAnswer, SubmittedBookRow } from '../_shared/community-submit-rpc.ts';

/** The Libro as the app receives it (camelCase JSON; src/data/sync/submit.ts reads it). */
export interface SubmittedBook {
  id: string;
  isbn13: string | null;
  title: string;
  subtitle: string | null;
  authors: string[];
  publisher: string | null;
  publishedYear: number | null;
  pageCount: number | null;
  coverUrl: string | null;
  language: string | null;
  moderationStatus: string;
  createdBy: string | null;
}

export interface HandlerDeps {
  /** Validates the Supabase access token. Returns the user id (`sub`), or null when invalid. */
  verifyUser(jwt: string): Promise<string | null>;
  /** Calls `catalog_submit_community_book` for the Reader. Throws on failure. */
  submitBook(userId: string, book: CommunityBookRow): Promise<CommunitySubmitAnswer>;
  /** The https URL of a Libro's uploaded cover (`covers/<id>.jpg`), or null when it has none. */
  coverUrlFor(bookId: string): string | null;
  /** CORS headers added to every response (the web app calls this function). */
  corsHeaders?: Record<string, string>;
  /** Logs an outcome. Codes only: never tokens, ids, ISBNs or titles. */
  log?(event: string, detail?: Record<string, string | number>): void;
}

export type InvalidField =
  | 'id'
  | 'isbn'
  | 'title'
  | 'authors'
  | 'publisher'
  | 'pageCount'
  | 'publishedYear'
  | 'hasCover'
  | 'coverUploaded';

type Submission = { ok: true; book: CommunityBookRow; coverUploaded: boolean } | { ok: false; field: InvalidField };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Length in code points (an emoji counts once), as Postgres `char_length`. */
function length(value: string): number {
  return [...value].length;
}

/** Spaces collapsed and trimmed. */
function clean(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function optionalText(value: unknown, max: number): { ok: true; value: string | null } | { ok: false } {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== 'string') return { ok: false };
  const text = clean(value);
  if (!text) return { ok: true, value: null };
  return length(text) <= max ? { ok: true, value: text } : { ok: false };
}

function optionalInteger(value: unknown, min: number, max: number): { ok: true; value: number | null } | { ok: false } {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) return { ok: false };
  return { ok: true, value };
}

/** The Libro of the request, checked field by field (the same limits as the `books` checks). */
export function readSubmission(body: Record<string, unknown>): Submission {
  // ISBN: optional, normalized to ISBN-13; an invalid one is refused, never dropped.
  let isbn13: string | null = null;
  if (body.isbn !== undefined && body.isbn !== null && !(typeof body.isbn === 'string' && !body.isbn.trim())) {
    isbn13 = normalizeIsbn(body.isbn);
    if (!isbn13) return { ok: false, field: 'isbn' };
  }
  // Id: with an ISBN, the one every phone computes; without one, the phone's UUID v7.
  const id = typeof body.id === 'string' ? body.id.trim().toLowerCase() : '';
  if (!UUID.test(id)) return { ok: false, field: 'id' };
  if (isbn13 ? id !== bookIdFromIsbn13(isbn13) : !isUuidV7(id)) return { ok: false, field: 'id' };

  if (typeof body.title !== 'string') return { ok: false, field: 'title' };
  const title = clean(body.title);
  if (length(title) < 1 || length(title) > 1000) return { ok: false, field: 'title' };

  if (!Array.isArray(body.authors)) return { ok: false, field: 'authors' };
  const authors: { id: string; name: string }[] = [];
  for (const raw of body.authors) {
    if (typeof raw !== 'string') return { ok: false, field: 'authors' };
    const name = clean(raw);
    if (length(name) < 1 || length(name) > 500) return { ok: false, field: 'authors' };
    const authorId = authorIdFromName(name);
    // The same author twice (another case or spacing) is kept once.
    if (!authors.some((author) => author.id === authorId)) authors.push({ id: authorId, name });
  }
  if (authors.length < 1 || authors.length > 20) return { ok: false, field: 'authors' };

  const publisher = optionalText(body.publisher, 500);
  if (!publisher.ok) return { ok: false, field: 'publisher' };
  const pageCount = optionalInteger(body.pageCount, 1, 100000);
  if (!pageCount.ok) return { ok: false, field: 'pageCount' };
  const publishedYear = optionalInteger(body.publishedYear, 1000, 2999);
  if (!publishedYear.ok) return { ok: false, field: 'publishedYear' };
  if (body.hasCover !== undefined && typeof body.hasCover !== 'boolean') return { ok: false, field: 'hasCover' };
  if (body.coverUploaded !== undefined && typeof body.coverUploaded !== 'boolean') {
    return { ok: false, field: 'coverUploaded' };
  }

  return {
    ok: true,
    coverUploaded: body.coverUploaded === true,
    book: {
      id,
      isbn13,
      title,
      publisher: publisher.value,
      publishedYear: publishedYear.value,
      pageCount: pageCount.value,
      coverUrl: null,
      authors,
    },
  };
}

function submittedBook(row: SubmittedBookRow): SubmittedBook {
  return {
    id: row.id,
    isbn13: row.isbn13,
    title: row.title,
    subtitle: row.subtitle,
    authors: row.authors,
    publisher: row.publisher,
    publishedYear: row.published_year,
    pageCount: row.page_count,
    coverUrl: row.cover_url,
    language: row.language,
    moderationStatus: row.moderation_status,
    createdBy: row.created_by,
  };
}

function bearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization');
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

export function createHandler(deps: HandlerDeps): (request: Request) => Promise<Response> {
  const log = deps.log ?? (() => {});
  const cors = deps.corsHeaders ?? {};

  function json(status: number, body: unknown): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  return async (request) => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') {
      return new Response(null, { status: 405, headers: { ...cors, Allow: 'POST, OPTIONS' } });
    }

    // 1. Who: the JWT is validated here, in code (AD-11). Nothing is read or stored without it.
    const jwt = bearerToken(request);
    let userId: string | null = null;
    if (jwt) {
      try {
        userId = await deps.verifyUser(jwt);
      } catch {
        userId = null;
      }
    }
    if (!userId) {
      log('unauthorized', { reason: jwt ? 'invalid_token' : 'missing_token' });
      return json(401, { error: 'unauthorized' });
    }

    // 2. What: the Libro, checked before anything is written.
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      body = null;
    }
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      log('bad_request', { reason: 'invalid_json' });
      return json(400, { error: 'invalid_json' });
    }
    const submission = readSubmission(body as Record<string, unknown>);
    if (!submission.ok) {
      log('bad_request', { reason: 'invalid_book', field: submission.field });
      return json(400, { error: 'invalid_book', field: submission.field });
    }
    const book: CommunityBookRow = {
      ...submission.book,
      coverUrl: submission.coverUploaded ? deps.coverUrlFor(submission.book.id) : null,
    };

    // 3. Stored once per ISBN (and per id): an existing Libro comes back as it is.
    let answer: CommunitySubmitAnswer;
    try {
      answer = await deps.submitBook(userId, book);
    } catch {
      log('save_failed');
      return json(500, { error: 'save_failed' });
    }
    if (answer.status === 'in_review') {
      log('waiting', { reason: 'book_in_review' });
      return json(409, { error: 'book_in_review' });
    }
    if (answer.status === 'rate_limited') {
      log('waiting', { reason: 'rate_limited' });
      return json(429, { error: 'rate_limited' });
    }
    if (answer.status === 'hidden') {
      log('rejected', { reason: 'book_unavailable' });
      return json(409, { error: 'book_unavailable' });
    }
    if (answer.status === 'id_taken') {
      log('rejected', { reason: 'id_taken' });
      return json(409, { error: 'id_taken' });
    }
    log('stored', { moderation_status: answer.book.moderation_status });
    return json(200, { book: submittedBook(answer.book) });
  };
}
