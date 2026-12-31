/**
 * Deno entry point of catalog-lookup (by ISBN, Historia 2.2; by text, Historia 2.11). Wiring only; the behavior lives in handler.ts and the
 * external sources in sources.ts.
 *
 * Secrets: the Supabase secret key (SUPABASE_SECRET_KEYS, provided by Supabase, or SB_SECRET_KEY)
 * and, optionally, GOOGLE_BOOKS_API_KEY (without it Google Books still answers, with a lower
 * quota). Deploy with `--no-verify-jwt`: the JWT is validated in code (AD-11).
 */
import { createClient } from 'npm:@supabase/supabase-js@2.120.1';
import { corsHeaders } from 'npm:@supabase/supabase-js@2.120.1/cors';

import {
  CATALOG_SEARCH_RPC,
  catalogSearchArgs,
  catalogSearchBook,
  type CatalogSearchRow,
} from '../_shared/catalog-search-rpc.ts';
import { CATALOG_STORE_RPC, catalogStoreArgs } from '../_shared/catalog-store-rpc.ts';
import { readSecretKey } from '../_shared/secret-key.ts';
import { createHandler, type StoredBook } from './handler.ts';
import { BOOK_COLUMNS, storedBook, type BookRow } from './stored-book.ts';

function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`catalog-lookup: missing secret ${name}`);
  return value;
}

function requireSecretKey(): string {
  const key = readSecretKey((name) => Deno.env.get(name));
  if (!key) throw new Error('catalog-lookup: missing Supabase secret key (sb_secret_…)');
  return key;
}

const admin = createClient(requireEnv('SUPABASE_URL'), requireSecretKey(), {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

async function findBook(isbn13: string): Promise<StoredBook | null> {
  const { data, error } = await admin
    .from('books')
    .select(BOOK_COLUMNS)
    .eq('isbn13', isbn13)
    .maybeSingle<BookRow>();
  if (error) throw new Error(`books read failed: ${error.code ?? 'unknown'}`);
  return data ? storedBook(data) : null;
}

const handler = createHandler({
  async verifyUser(jwt) {
    // Asks Supabase Auth, so expired, forged or deleted-user tokens are all rejected.
    const { data, error } = await admin.auth.getUser(jwt);
    if (error || !data.user) return null;
    return data.user.id;
  },
  findBook,
  async storeBook(book) {
    const { error } = await admin.rpc(CATALOG_STORE_RPC, catalogStoreArgs(book));
    if (error) throw new Error(`${CATALOG_STORE_RPC} failed: ${error.code ?? 'unknown'}`);
    // Read back with its authors: the stored row may be one another request created first.
    const stored = await findBook(book.isbn13);
    if (!stored) throw new Error(`${CATALOG_STORE_RPC} stored nothing`);
    return stored;
  },
  async searchCatalog(userId, query, signal) {
    const { data, error } = await admin.rpc(CATALOG_SEARCH_RPC, catalogSearchArgs(userId, query)).abortSignal(signal);
    if (error) throw new Error(`${CATALOG_SEARCH_RPC} failed: ${error.code ?? 'unknown'}`);
    return ((data ?? []) as CatalogSearchRow[]).map(catalogSearchBook);
  },
  fetch: (input, init) => fetch(input, init),
  googleApiKey: Deno.env.get('GOOGLE_BOOKS_API_KEY') || null,
  corsHeaders,
  log(event, detail) {
    // Codes, counts and durations only: no tokens, user ids, ISBNs, titles or searched text.
    console.log(JSON.stringify({ fn: 'catalog-lookup', event, ...detail }));
  },
});

Deno.serve(handler);
