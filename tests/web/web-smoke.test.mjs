// Web smoke test (`npm run test:web`): exports the static site, serves it with the same headers as
// Cloudflare Pages (scripts/serve-web.mjs + public/_headers) and checks it in headless Chromium.
// A second server sends no headers, like GitHub Pages: the page is not `crossOriginIsolated` (as in
// Safari) and the app runs online only, without SQLite (Historia 1.7).
// Runs with node:test, not Jest: it builds the whole site and drives a real browser.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';
import { v5 as uuidv5 } from 'uuid';

import { createWebServer } from '../../scripts/serve-web.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'library-web-'));

// Fake public configuration, so the web Supabase client (and its localStorage session) runs.
// No request ever reaches this host: the browser routes are stubbed below.
const SUPABASE_URL = 'https://smoke-test.supabase.co';
const BUILD_ENV = {
  EXPO_PUBLIC_SUPABASE_URL: SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_smoke_test',
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: 'smoke.apps.googleusercontent.com',
  EXPO_PUBLIC_PRIVACY_CONTACT_EMAIL: 'privacidad@example.com',
  // The export needs no Expo services.
  EXPO_OFFLINE: '1',
};
const SESSION_KEY = 'sb-library-auth';
const FORBIDDEN_IN_BUNDLE = [
  'expo-secure-store',
  'ExpoSecureStore',
  'RNGoogleSignin',
  'ExpoAppleAuthentication',
  // Historia 2.10: no Escáner on the web, so neither the camera nor haptics reach its bundle
  // (messages and method names of their web code, which survive minification).
  'launchModernScanner is not supported on web.',
  'MediaStream is not ready yet.',
  'impactAsync',
];

let server;
let baseUrl;
let plainServer;
let plainUrl;
let browser;

function filesUnder(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [full];
  });
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
};

function fakeSession(userId = 'smoke-user') {
  const now = Math.floor(Date.now() / 1000);
  return {
    access_token: 'smoke-access-token',
    refresh_token: 'smoke-refresh-token',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: now + 3600,
    user: { id: userId, aud: 'authenticated', role: 'authenticated' },
  };
}

/**
 * Opens a page whose Supabase requests are simulated (no request leaves the machine).
 * `auth.authorize`: what the provider does after `/auth/v1/authorize` — `code` (back to
 * `/auth-callback?code=…`) or `cancel` (`?error=access_denied`). `auth.token`: answer of the PKCE
 * exchange — `session`, `invalid` (400) or `offline` (network failure); `auth.userId` is the Reader
 * it signs in. `auth.profile`: whether the Reader's row in `profiles` exists — `exists`, `missing` or
 * `offline`, or an object with one of those per user id; `auth.countries` gives each Reader's country
 * (default `CO`). `auth.consent`: answer of
 * the `accept-consent` Edge Function — `ok` (204, the profile then exists) or `offline`.
 * `auth.catalog`: answer of the `catalog-lookup` Edge Function — `found` (`auth.catalogBook`, by
 * default CATALOG_BOOK), `not_found`, `offline`, `error` (502) or `session` (401), answered after
 * `auth.catalogDelayMs`. `auth.syncPush`: answer of the RPC `sync_push` — `ok` (applies the entries
 * to `auth.serverRows`, the server's `user_books`, and answers `applied`), `app_outdated`,
 * `account_deleted` or `offline`; `GET /rest/v1/user_books` reads `auth.serverRows` with the
 * Libro embedded; with `server_seq=gt.N` it is the download (Historia 2.5: rows after the cursor,
 * deleted too; `auth.pull` = `offline` fails it), and `GET /rest/v1/books` answers the Catálogo
 * (`auth.catalogBook` plus `auth.serverBooks`). `auth.serverSeq` is the server's last
 * `server_seq`. `auth.minVersion`: `app_config.min_supported_version` (default 1). `auth.logout` =
 * `offline` fails the sign-out request (`/auth/v1/logout`). `auth.serverLists` (Historia 3.2) are
 * the server's `lists`: `sync_push` entries with `table: 'lists'` go there (LWW by column; a name
 * another live Lista has, folded, is `duplicate_name`), and `GET /rest/v1/lists` reads them (the
 * download with `server_seq=gt.N`, or the online reads). All of them can change mid-test.
 */
async function newPage(width = 1440, options = {}, contextOptions = {}) {
  const auth = {
    authorize: 'code',
    token: 'session',
    userId: 'smoke-user',
    profile: 'exists',
    countries: {},
    consent: 'ok',
    catalog: 'found',
    syncPush: 'ok',
    bookSubmit: 'ok',
    serverRows: new Map(),
    serverLists: new Map(),
    serverSeq: 0,
    pull: 'ok',
    minVersion: 1,
    ...options,
  };
  const context = await browser.newContext({ viewport: { width, height: 900 }, ...contextOptions });
  const page = await context.newPage();
  await routeSupabase(page, auth);
  return { context, page, auth, ...page.requests };
}

/** A Lista name as the server compares it (list_name_fold): without accents, in lowercase. */
function foldListName(name) {
  return String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** `sync_apply_list` of the simulated server (Historia 3.2): LWW by column, one live name per Reader. */
function applyList(auth, entry) {
  const existing = auth.serverLists.get(entry.row_id);
  if (!existing && entry.op === 'delete') return { status: 'applied' };
  if (!existing && typeof entry.columns.name !== 'string') return { status: 'rejected', code: 'row_not_found' };
  const row = existing
    ? { ...existing }
    : {
        id: entry.row_id,
        user_id: auth.userId,
        name: entry.columns.name,
        created_at: entry.columns.created_at ?? entry.field_clock.name,
        field_clock: {},
        server_seq: 0,
        deleted_at: null,
      };
  let changed = !existing;
  for (const name of ['name', 'deleted_at']) {
    if (!(name in entry.columns)) continue;
    const stored = row.field_clock[name];
    if (!stored || entry.field_clock[name] > stored) {
      row[name] = entry.columns[name];
      row.field_clock = { ...row.field_clock, [name]: entry.field_clock[name] };
      changed = true;
    }
  }
  if (!existing) row.field_clock = { ...entry.field_clock };
  if (!changed) return { status: 'stale' };
  const clash = [...auth.serverLists.values()].some(
    (other) =>
      other.id !== row.id &&
      other.user_id === auth.userId &&
      other.deleted_at === null &&
      foldListName(other.name) === foldListName(row.name),
  );
  if (row.deleted_at === null && clash) return { status: 'rejected', code: 'duplicate_name' };
  row.client_updated_at = Object.values(row.field_clock).sort().at(-1);
  auth.serverSeq += 1;
  row.server_seq = auth.serverSeq;
  auth.serverLists.set(row.id, row);
  return { status: 'applied' };
}

/** Simulates Supabase for one page (see newPage); a second tab of the same context calls it too. */
async function routeSupabase(page, auth) {
  const errors = [];
  const authorizeRequests = [];
  const tokenRequests = [];
  const profileRequests = [];
  const consentRequests = [];
  const catalogRequests = [];
  const syncPushRequests = [];
  const userBooksRequests = [];
  const pullRequests = [];
  const listsRequests = [];
  const booksRequests = [];
  const bookSubmitRequests = [];
  const coverUploads = [];
  // Order of the writes that reach the server (Historia 2.9: book-submit before sync_push).
  const writeLog = [];
  page.requests = {
    bookSubmitRequests,
    coverUploads,
    writeLog,
    pullRequests,
    listsRequests,
    booksRequests,
    errors,
    authorizeRequests,
    tokenRequests,
    profileRequests,
    consentRequests,
    catalogRequests,
    syncPushRequests,
    userBooksRequests,
  };
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(`${SUPABASE_URL}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS });
      return;
    }
    if (url.pathname === '/auth/v1/authorize') {
      authorizeRequests.push(url);
      const back = new URL(url.searchParams.get('redirect_to') ?? `${baseUrl}/auth-callback`);
      if (auth.authorize === 'cancel') {
        back.searchParams.set('error', 'access_denied');
        back.searchParams.set('error_description', 'The user cancelled');
      } else {
        back.searchParams.set('code', `smoke-code-${authorizeRequests.length}`);
      }
      await route.fulfill({ status: 302, headers: { Location: back.href } });
      return;
    }
    if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'pkce') {
      tokenRequests.push(request.postDataJSON());
      if (auth.token === 'offline') {
        await route.abort('internetdisconnected');
      } else if (auth.token === 'invalid') {
        await route.fulfill({
          status: 400,
          headers: CORS,
          contentType: 'application/json',
          body: JSON.stringify({
            code: 400,
            error_code: 'flow_state_not_found',
            msg: 'invalid flow state, no valid flow state found',
          }),
        });
      } else {
        await route.fulfill({
          status: 200,
          headers: CORS,
          contentType: 'application/json',
          body: JSON.stringify(fakeSession(auth.userId)),
        });
      }
      return;
    }
    if (url.pathname === '/rest/v1/profiles' && request.method() === 'GET') {
      profileRequests.push(url);
      const userId = (url.searchParams.get('id') ?? '').replace(/^eq\./, '');
      const profile =
        typeof auth.profile === 'object' ? (auth.profile[userId] ?? 'missing') : auth.profile;
      if (profile === 'offline') {
        await route.abort('internetdisconnected');
        return;
      }
      const rows =
        profile === 'exists'
          ? [
              {
                id: userId,
                country: auth.countries[userId] ?? 'CO',
                created_at: '2026-12-29T10:00:00.000Z',
                client_updated_at: '2026-12-29T10:00:00.000Z',
                field_clock: {},
                server_seq: 1,
                deleted_at: null,
              },
            ]
          : [];
      await route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify(rows),
      });
      return;
    }
    if (url.pathname === '/functions/v1/accept-consent' && request.method() === 'POST') {
      consentRequests.push({
        body: request.postDataJSON(),
        authorization: request.headers().authorization,
      });
      if (auth.consent === 'offline') {
        await route.abort('internetdisconnected');
        return;
      }
      auth.profile = 'exists';
      await route.fulfill({ status: 204, headers: CORS });
      return;
    }
    if (url.pathname === '/functions/v1/catalog-lookup' && request.method() === 'POST') {
      catalogRequests.push({
        body: request.postDataJSON(),
        authorization: request.headers().authorization,
      });
      const searchBody = request.postDataJSON();
      if (searchBody && typeof searchBody.query === 'string' && searchBody.isbn === undefined) {
        // Historia 2.11, search by text: `auth.search` = `ok` (answers `auth.searchResults`, or the
        // function of the query it is), `offline` or `error` (502); `auth.searchDelays[query]` in ms.
        const delay = auth.searchDelays?.[searchBody.query] ?? 0;
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        if (auth.search === 'offline') {
          await route.abort('internetdisconnected').catch(() => {});
          return;
        }
        if (auth.search === 'error') {
          await route
            .fulfill({
              status: 502,
              headers: CORS,
              contentType: 'application/json',
              body: JSON.stringify({ error: 'sources_unavailable' }),
            })
            .catch(() => {});
          return;
        }
        const results =
          typeof auth.searchResults === 'function'
            ? auth.searchResults(searchBody.query)
            : (auth.searchResults ?? []);
        // A cancelled request (a newer search replaced it) can no longer be answered.
        await route
          .fulfill({
            status: 200,
            headers: CORS,
            contentType: 'application/json',
            body: JSON.stringify({ results, sources: ['catalog', 'google', 'openlibrary'] }),
          })
          .catch(() => {});
        return;
      }
      if (auth.catalogDelayMs) await new Promise((resolve) => setTimeout(resolve, auth.catalogDelayMs));
      if (auth.catalog === 'offline') {
        await route.abort('internetdisconnected');
        return;
      }
      if (auth.catalog === 'error' || auth.catalog === 'session') {
        const status = auth.catalog === 'error' ? 502 : 401;
        await route.fulfill({
          status,
          headers: CORS,
          contentType: 'application/json',
          body: JSON.stringify({ error: status === 502 ? 'sources_unavailable' : 'unauthorized' }),
        });
        return;
      }
      const body =
        auth.catalog === 'not_found'
          ? { book: null, source: 'none', code: 'catalog_not_found' }
          : { book: auth.catalogBook ?? CATALOG_BOOK, source: 'google' };
      await route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify(body),
      });
      return;
    }
    if (url.pathname === '/functions/v1/book-submit' && request.method() === 'POST') {
      // Historia 2.9: `auth.bookSubmit` = `ok` (stores the Libro, pending and the Reader's, in
      // `auth.serverBooks`), `offline`, `in_review` (409 book_in_review) or `reject` (409
      // book_unavailable).
      const body = request.postDataJSON();
      bookSubmitRequests.push({ body, authorization: request.headers().authorization });
      if (auth.bookSubmit === 'offline') {
        await route.abort('internetdisconnected');
        return;
      }
      writeLog.push(`book-submit:${body.id}`);
      if (auth.bookSubmit === 'in_review') {
        await route.fulfill({
          status: 409,
          headers: CORS,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'book_in_review' }),
        });
        return;
      }
      if (auth.bookSubmit === 'reject') {
        await route.fulfill({
          status: 409,
          headers: CORS,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'book_unavailable' }),
        });
        return;
      }
      auth.serverBooks = auth.serverBooks ?? [];
      let book = auth.serverBooks.find((item) => item.id === body.id);
      if (!book) {
        book = {
          id: body.id,
          isbn13: body.isbn ? String(body.isbn).replace(/[^0-9X]/gi, '') : null,
          title: body.title,
          subtitle: null,
          authors: body.authors,
          publisher: body.publisher ?? null,
          publishedYear: null,
          pageCount: body.pageCount ?? null,
          coverUrl: null,
          language: null,
          moderationStatus: 'pending',
          createdBy: auth.userId,
        };
        auth.serverBooks.push(book);
      }
      // Sent again once its photo is uploaded: it takes its cover_url.
      if (body.coverUploaded) book.coverUrl = `${SUPABASE_URL}/storage/v1/object/authenticated/covers/${body.id}.jpg`;
      await route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify({ book }),
      });
      return;
    }
    if (url.pathname.startsWith('/storage/v1/object/covers/') && request.method() === 'POST') {
      coverUploads.push({ path: url.pathname, type: request.headers()['content-type'] });
      writeLog.push(`cover:${url.pathname.split('/').pop()}`);
      await route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify({ Key: url.pathname.replace('/storage/v1/object/', '') }),
      });
      return;
    }
    if (url.pathname === '/rest/v1/rpc/sync_push' && request.method() === 'POST') {
      if (auth.syncPush !== 'offline') writeLog.push('sync_push');
      syncPushRequests.push({
        body: request.postDataJSON(),
        authorization: request.headers().authorization,
      });
      if (auth.syncPush === 'offline') {
        await route.abort('internetdisconnected');
        return;
      }
      const { p_entries: entries } = request.postDataJSON();
      let body;
      if (auth.syncPush === 'app_outdated' || auth.syncPush === 'account_deleted') {
        body = { code: auth.syncPush };
      } else if (auth.syncPush === 'reject') {
        body = {
          results: entries.map((entry) => ({ seq: entry.seq, status: 'rejected', code: 'book_not_found' })),
        };
      } else {
        const results = [];
        for (const entry of entries) {
          if (entry.table === 'lists') {
            results.push({ seq: entry.seq, ...applyList(auth, entry) });
            continue;
          }
          results.push({ seq: entry.seq, status: 'applied' });
          const row = auth.serverRows.get(entry.row_id) ?? {
            id: entry.row_id,
            user_id: auth.userId,
            book_id: entry.columns.book_id,
            created_at: entry.columns.created_at,
            field_clock: {},
            server_seq: 0,
            deleted_at: null,
          };
          for (const [name, value] of Object.entries(entry.columns)) {
            if (name !== 'user_id' && name !== 'book_id' && name !== 'created_at') row[name] = value;
          }
          row.field_clock = { ...row.field_clock, ...entry.field_clock };
          row.client_updated_at = Object.values(entry.field_clock).sort().at(-1);
          // Global, as the assign_server_seq trigger.
          auth.serverSeq += 1;
          row.server_seq = auth.serverSeq;
          auth.serverRows.set(entry.row_id, row);
        }
        body = { results };
      }
      await route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify(body),
      });
      return;
    }
    if (url.pathname === '/rest/v1/user_books' && request.method() === 'GET' && url.searchParams.has('server_seq')) {
      // The download (Historia 2.5): rows after the cursor, deleted ones too, in server_seq order.
      pullRequests.push(url);
      if (auth.pull === 'offline') {
        await route.abort('internetdisconnected');
        return;
      }
      const after = Number((url.searchParams.get('server_seq') ?? '').replace(/^gt\./, ''));
      const limit = Number(url.searchParams.get('limit') ?? '1000');
      const userId = url.searchParams.get('user_id')?.replace(/^eq\./, '');
      const rows = [...auth.serverRows.values()]
        .filter((row) => row.server_seq > after && (!userId || row.user_id === userId))
        .sort((a, b) => a.server_seq - b.server_seq)
        .slice(0, limit);
      await route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify(rows),
      });
      return;
    }
    if (url.pathname === '/rest/v1/lists' && request.method() === 'GET') {
      // Historia 3.2: the download (server_seq=gt.N, deleted ones too) or the online reads
      // (deleted_at=is.null), only the Reader's.
      listsRequests.push(url);
      if (auth.pull === 'offline' && url.searchParams.has('server_seq')) {
        await route.abort('internetdisconnected');
        return;
      }
      const after = url.searchParams.has('server_seq')
        ? Number((url.searchParams.get('server_seq') ?? '').replace(/^gt\./, ''))
        : -1;
      const userId = url.searchParams.get('user_id')?.replace(/^eq\./, '');
      const rows = [...auth.serverLists.values()]
        .filter((row) => row.server_seq > after && (!userId || row.user_id === userId))
        .filter((row) => url.searchParams.get('deleted_at') !== 'is.null' || row.deleted_at === null)
        .sort((a, b) => a.server_seq - b.server_seq)
        .slice(0, Number(url.searchParams.get('limit') ?? '1000'));
      await route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify(rows),
      });
      return;
    }
    if (url.pathname === '/rest/v1/books' && request.method() === 'GET') {
      booksRequests.push(url);
      // `in.(a,b)` (the download) or `eq.a` (the Ficha of one Libro).
      const filter = url.searchParams.get('id') ?? '';
      const ids = filter.startsWith('eq.') ? [filter.slice(3)] : filter.replace(/^in\.\(/, '').replace(/\)$/, '').split(',');
      const catalog = [auth.catalogBook ?? CATALOG_BOOK, ...(auth.serverBooks ?? [])];
      // Embedded only when the select asks for it, as PostgREST.
      const withAuthors = (url.searchParams.get('select') ?? '').includes('book_authors(position,authors(name))');
      const rows = catalog
        .filter((book) => ids.includes(book.id))
        .map((book) => ({
          id: book.id,
          isbn13: book.isbn13,
          title: book.title,
          subtitle: book.subtitle,
          publisher: book.publisher,
          published_year: book.publishedYear,
          page_count: book.pageCount,
          cover_url: book.coverUrl,
          language: book.language,
          // A Libro created by hand (Historia 2.9) is pending and the Reader's.
          moderation_status: book.moderationStatus ?? 'approved',
          created_by: book.createdBy ?? null,
          ...(withAuthors
            ? { book_authors: book.authors.map((name, position) => ({ position, authors: { name } })) }
            : {}),
        }));
      await route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify(rows),
      });
      return;
    }
    if (url.pathname === '/rest/v1/user_books' && request.method() === 'GET') {
      userBooksRequests.push(url);
      const id = url.searchParams.get('id')?.replace(/^eq\./, '');
      const userId = url.searchParams.get('user_id')?.replace(/^eq\./, '');
      const catalog = [auth.catalogBook ?? CATALOG_BOOK, ...(auth.serverBooks ?? [])];
      const rows = [...auth.serverRows.values()]
        // Removed rows too, unless the query asks for `deleted_at=is.null` (as PostgREST).
        .filter((row) => (!id || row.id === id) && (!userId || row.user_id === userId))
        .filter((row) => url.searchParams.get('deleted_at') !== 'is.null' || row.deleted_at === null)
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .map((row) => ({ row, book: catalog.find((item) => item.id === row.book_id) }))
        .map(({ row, book }) => ({
          ...row,
          books:
            book
              ? {
                  title: book.title,
                  published_year: book.publishedYear,
                  cover_url: book.coverUrl,
                  language: book.language,
                  book_authors: book.authors.map((name, position) => ({ position, authors: { name } })),
                }
              : null,
        }));
      await route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify(rows),
      });
      return;
    }
    if (url.pathname === '/auth/v1/logout' && auth.logout === 'offline') {
      await route.abort('internetdisconnected');
      return;
    }
    if (url.pathname === '/rest/v1/app_config' && request.method() === 'GET') {
      await route.fulfill({
        status: 200,
        headers: CORS,
        contentType: 'application/json',
        body: JSON.stringify([{ min_supported_version: auth.minVersion }]),
      });
      return;
    }
    await route.fulfill({ status: 204, headers: CORS });
  });
}

/** Signs in through a stored session, as if the Reader had signed in before. */
async function seedSession(page, userId = 'smoke-user') {
  await page.addInitScript(
    ([key, value]) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.setItem(key, value);
        sessionStorage.setItem('seeded', '1');
      }
    },
    [SESSION_KEY, JSON.stringify(fakeSession(userId))],
  );
}

/** Perfil in the main navigation: visible only signed in with the onboarding completed. */
function profileLink(page) {
  return page.getByRole('link', { name: 'Perfil' });
}

/** The main navigation (bottom bar below 1024 px, side rail from 1024 px). */
function mainNavigation(page) {
  return page.getByRole('navigation', { name: 'Navegación principal' });
}

/** Signs out from Perfil and waits for the sign-in screen. */
async function signOutFromProfile(page) {
  await profileLink(page).click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await page.getByRole('button', { name: 'Continuar con Google' }).waitFor();
}

/** Answer of the simulated catalog-lookup (`auth.catalog`: `found`, `not_found` or `offline`). */
const CATALOG_BOOK = {
  id: '41149475-6937-55d4-8678-44aaea2d66b2',
  isbn13: '9789584271136',
  title: 'Lo que no tiene nombre',
  subtitle: null,
  authors: ['Piedad Bonnett'],
  publisher: 'Alfaguara',
  publishedYear: 2013,
  pageCount: 136,
  coverUrl: null,
  language: 'es',
};

const NETWORK_MESSAGE = 'No hay conexión. Revisa tu internet e inténtalo de nuevo.';
const UNKNOWN_MESSAGE = 'No pudimos iniciar sesión. Inténtalo de nuevo.';

async function waitFor(condition, timeout = 10_000) {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeout) throw new Error('waitFor timed out');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function waitForPath(page, pathname) {
  await page.waitForURL((url) => url.pathname === pathname);
}

before(async () => {
  const build = spawnSync('npx', ['expo', 'export', '-p', 'web', '--output-dir', OUT], {
    cwd: ROOT,
    env: { ...process.env, ...BUILD_ENV, CI: '1' },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  assert.equal(build.status, 0, `expo export failed:\n${build.stdout}\n${build.stderr}`);
  const lang = spawnSync('node', ['scripts/set-html-lang.mjs', OUT], { encoding: 'utf8' });
  assert.equal(lang.status, 0, `set-html-lang failed:\n${lang.stderr}`);

  server = createWebServer({ dir: OUT });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  plainServer = createWebServer({ dir: OUT, headersFile: null });
  await new Promise((resolve) => plainServer.listen(0, '127.0.0.1', resolve));
  plainUrl = `http://127.0.0.1:${plainServer.address().port}`;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  await new Promise((resolve) => (server ? server.close(resolve) : resolve()));
  await new Promise((resolve) => (plainServer ? plainServer.close(resolve) : resolve()));
  fs.rmSync(OUT, { recursive: true, force: true });
});

describe('static export', () => {
  it('declares Spanish as the page language on every route (WCAG 3.1.1)', () => {
    for (const file of [
      'index.html',
      'sign-in.html',
      'onboarding.html',
      'biblioteca.html',
      'descubrir.html',
      'perfil.html',
      'agregar.html',
      'privacidad.html',
    ]) {
      const html = fs.readFileSync(path.join(OUT, file), 'utf8');
      assert.match(html, /<html[^>]*\blang="es-CO"/, `${file} must declare lang="es-CO"`);
    }
  });

  it('writes one HTML file per route and copies _headers', () => {
    for (const file of [
      'index.html',
      'sign-in.html',
      'auth-callback.html',
      'onboarding.html',
      'biblioteca.html',
      'descubrir.html',
      'perfil.html',
      'agregar.html',
      'privacidad.html',
      '_headers',
    ]) {
      assert.ok(fs.existsSync(path.join(OUT, file)), `${file} missing from the export`);
    }
    assert.equal(
      fs.readFileSync(path.join(OUT, '_headers'), 'utf8'),
      fs.readFileSync(path.join(ROOT, 'public', '_headers'), 'utf8'),
    );
  });

  it('keeps native SDKs and expo-secure-store out of the web bundle', () => {
    const scripts = filesUnder(path.join(OUT, '_expo')).filter((file) => file.endsWith('.js'));
    assert.ok(scripts.length > 0, 'no JavaScript bundles exported');
    const bundle = scripts.map((file) => fs.readFileSync(file, 'utf8')).join('\n');
    assert.ok(bundle.includes(SESSION_KEY), 'sanity check: the Supabase client is in the bundle');
    for (const name of FORBIDDEN_IN_BUNDLE) {
      assert.ok(!bundle.includes(name), `${name} found in the web bundle`);
    }
  });

  it('includes the SQLite .wasm engine', () => {
    assert.ok(
      filesUnder(OUT).some((file) => file.endsWith('.wasm') && file.includes('wa-sqlite')),
      'wa-sqlite .wasm missing from the export',
    );
  });
});

describe('served site', () => {
  it('sends the cross-origin isolation headers on pages and assets', async () => {
    const html = await fetch(`${baseUrl}/sign-in`);
    assert.equal(html.status, 200);
    assert.match(html.headers.get('content-type') ?? '', /text\/html/);
    const script = (await html.text()).match(/src="(\/_expo\/[^"]+\.js)"/)?.[1];
    assert.ok(script, 'no script tag in sign-in.html');
    for (const response of [html, await fetch(`${baseUrl}${script}`)]) {
      assert.equal(response.headers.get('cross-origin-opener-policy'), 'same-origin');
      assert.equal(response.headers.get('cross-origin-embedder-policy'), 'credentialless');
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      assert.equal(response.headers.get('x-frame-options'), 'DENY');
    }
    assert.equal((await fetch(`${baseUrl}/_headers`)).status, 404);
  });

  it('falls back to index.html for unknown paths, like Cloudflare Pages without 404.html', async () => {
    const response = await fetch(`${baseUrl}/no-existe`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cross-origin-embedder-policy'), 'credentialless');
    assert.equal(await response.text(), fs.readFileSync(path.join(OUT, 'index.html'), 'utf8'));
  });

  it('is cross-origin isolated and offers Google and Apple', async () => {
    const { context, page, errors } = await newPage();
    try {
      await page.goto(`${baseUrl}/`);
      const google = page.getByRole('button', { name: 'Continuar con Google' });
      const apple = page.getByRole('button', { name: 'Continuar con Apple' });
      await google.waitFor();
      await apple.waitFor();
      assert.equal(await page.evaluate(() => globalThis.crossOriginIsolated), true);
      assert.equal(new URL(page.url()).pathname, '/sign-in');

      // Both active (`ink` pill, not the dimmed disabled color), no "coming soon" text, no message.
      for (const button of [google, apple]) {
        assert.equal(
          await button.evaluate((element) => getComputedStyle(element).backgroundColor),
          'rgb(29, 23, 41)',
        );
        assert.equal(await button.getAttribute('aria-disabled'), null);
      }
      assert.equal(await page.getByText('Pronto podrás entrar desde la web').count(), 0);
      assert.equal(await page.getByRole('alert').count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('centers the content with a 480 px maximum width on wide screens', async () => {
    const { context, page } = await newPage(1440);
    try {
      await page.goto(`${baseUrl}/sign-in`);
      await page.getByRole('img', { name: 'Readi' }).waitFor();
      const heading = page.getByRole('heading', { name: 'Entra a Readi' });
      // The heading sits next to the wordmark, in the column.
      const box = await heading.evaluate((element) => {
        const rect = element.parentElement.parentElement.getBoundingClientRect();
        return { left: rect.left, width: rect.width };
      });
      assert.ok(box.width <= 480 && box.width > 400, `column width ${box.width}`);
      assert.ok(Math.abs(box.left + box.width / 2 - 720) <= 2, `column not centered: ${box.left}`);
    } finally {
      await context.close();
    }
  });

  it('reaches the controls with Tab and shows a focus indicator', async () => {
    const { context, page } = await newPage();
    try {
      await page.goto(`${baseUrl}/sign-in`);
      await page.getByRole('button', { name: 'Continuar con Google' }).waitFor();
      await page.getByRole('button', { name: 'Continuar con Apple' }).waitFor();
      let focused = null;
      for (let i = 0; i < 5 && !focused; i += 1) {
        await page.keyboard.press('Tab');
        focused = await page.evaluate(() => {
          const element = document.activeElement;
          if (!element || element.getAttribute('role') !== 'button') return null;
          const style = getComputedStyle(element);
          return {
            label: element.getAttribute('aria-label'),
            outlineStyle: style.outlineStyle,
            outlineWidth: parseFloat(style.outlineWidth),
          };
        });
      }
      assert.ok(focused, 'Tab never reached a button');
      assert.equal(focused.label, 'Continuar con Apple');
      assert.notEqual(focused.outlineStyle, 'none');
      assert.ok(focused.outlineWidth >= 3, `outline ${focused.outlineWidth}px`);
      await page.keyboard.press('Tab');
      assert.equal(
        await page.evaluate(() => document.activeElement?.getAttribute('aria-label')),
        'Continuar con Google',
      );
    } finally {
      await context.close();
    }
  });

  it('keeps the session in localStorage and removes it on sign-out', async () => {
    const { context, page } = await newPage();
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/`);
      await profileLink(page).waitFor();
      await signOutFromProfile(page);
      assert.equal(await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY), null);
    } finally {
      await context.close();
    }
  });
});

describe('web sign-in (Supabase simulated)', () => {
  for (const [provider, name] of [
    ['google', 'Continuar con Google'],
    ['apple', 'Continuar con Apple'],
  ]) {
    it(`signs in with ${provider} through a full-page redirect and signs out`, async () => {
      const { context, page, errors, authorizeRequests, tokenRequests } = await newPage();
      const popups = [];
      page.on('popup', (popup) => popups.push(popup));
      try {
        await page.goto(`${baseUrl}/sign-in`);
        await page.getByRole('button', { name }).click();
        await profileLink(page).waitFor();

        assert.equal(authorizeRequests.length, 1);
        const authorize = authorizeRequests[0];
        assert.equal(authorize.searchParams.get('provider'), provider);
        assert.equal(
          authorize.searchParams.get('redirect_to'),
          `${baseUrl}/auth-callback?provider=${provider}`,
        );
        assert.equal(authorize.searchParams.get('code_challenge_method'), 's256');
        assert.ok(authorize.searchParams.get('code_challenge'));
        assert.deepEqual(popups, []);

        // PKCE: the verifier stored before leaving survived the redirect.
        assert.equal(tokenRequests.length, 1);
        assert.equal(tokenRequests[0].auth_code, 'smoke-code-1');
        assert.ok(tokenRequests[0].code_verifier?.length >= 43);

        // Home, with the code gone from the address bar and the session in localStorage.
        assert.equal(new URL(page.url()).pathname, '/');
        assert.equal(new URL(page.url()).search, '');
        const stored = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY));
        assert.equal(stored.user.id, 'smoke-user');

        await signOutFromProfile(page);
        assert.equal(await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY), null);
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    });
  }

  it('redirects once on a double click', async () => {
    const { context, page, authorizeRequests } = await newPage();
    try {
      await page.goto(`${baseUrl}/sign-in`);
      await page.getByRole('button', { name: 'Continuar con Google' }).dblclick();
      await profileLink(page).waitFor();
      assert.equal(authorizeRequests.length, 1);
    } finally {
      await context.close();
    }
  });

  it('stays on the sign-in screen without a message when the Reader cancels', async () => {
    const { context, page, errors, tokenRequests } = await newPage(1440, {
      authorize: 'cancel',
      token: 'session',
    });
    try {
      await page.goto(`${baseUrl}/sign-in`);
      await page.getByRole('button', { name: 'Continuar con Apple' }).click();
      await page.waitForURL((url) => url.pathname === '/sign-in' && url.search === '');
      await page.getByRole('button', { name: 'Continuar con Apple' }).waitFor();
      assert.equal(await page.getByRole('alert').count(), 0);
      assert.equal(tokenRequests.length, 0);

      // Back without code nor error: also silent.
      await page.goto(`${baseUrl}/auth-callback`);
      await page.waitForURL((url) => url.pathname === '/sign-in' && url.search === '');
      await page.getByRole('button', { name: 'Continuar con Google' }).waitFor();
      assert.equal(await page.getByRole('alert').count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('shows the network message and retries with the same provider', async () => {
    const { context, page, auth, authorizeRequests } = await newPage(1440, {
      authorize: 'code',
      token: 'offline',
    });
    try {
      await page.goto(`${baseUrl}/sign-in`);
      await page.getByRole('button', { name: 'Continuar con Apple' }).click();
      await page.getByRole('alert').filter({ hasText: NETWORK_MESSAGE }).waitFor();
      // The error and provider are read once and removed from the address bar (no code either).
      await page.waitForURL((url) => url.pathname === '/sign-in' && url.search === '');
      assert.ok(await page.getByRole('alert').filter({ hasText: NETWORK_MESSAGE }).isVisible());

      auth.token = 'session';
      await page.getByRole('button', { name: 'Reintentar' }).click();
      await profileLink(page).waitFor();
      assert.deepEqual(
        authorizeRequests.map((request) => request.searchParams.get('provider')),
        ['apple', 'apple'],
      );
    } finally {
      await context.close();
    }
  });

  it('shows the generic message when Supabase rejects the code', async () => {
    const { context, page, authorizeRequests } = await newPage(1440, {
      authorize: 'code',
      token: 'invalid',
    });
    try {
      await page.goto(`${baseUrl}/sign-in`);
      await page.getByRole('button', { name: 'Continuar con Google' }).click();
      await page.getByRole('alert').filter({ hasText: UNKNOWN_MESSAGE }).waitFor();
      await page.waitForURL((url) => url.pathname === '/sign-in' && url.search === '');

      // A reload of the cleaned URL shows no stale error.
      await page.reload();
      await page.getByRole('button', { name: 'Continuar con Google' }).waitFor();
      assert.equal(await page.getByRole('alert').count(), 0);

      await page.getByRole('button', { name: 'Continuar con Google' }).click();
      await page.getByRole('alert').filter({ hasText: UNKNOWN_MESSAGE }).waitFor();
      await page.getByRole('button', { name: 'Reintentar' }).click();
      await waitFor(() => authorizeRequests.length === 3);
      await page.getByRole('alert').filter({ hasText: UNKNOWN_MESSAGE }).waitFor();
      assert.deepEqual(
        authorizeRequests.map((request) => request.searchParams.get('provider')),
        ['google', 'google', 'google'],
      );
    } finally {
      await context.close();
    }
  });

  it('never stays blank when the callback is reloaded', async () => {
    const { context, page, auth, errors } = await newPage();
    try {
      await page.goto(`${baseUrl}/sign-in`);
      await page.getByRole('button', { name: 'Continuar con Google' }).click();
      await profileLink(page).waitFor();

      // Signed in: the spent code fails, the stored session lets the Reader in.
      auth.token = 'invalid';
      await page.goto(`${baseUrl}/auth-callback?code=smoke-code-1`);
      await waitForPath(page, '/');
      await profileLink(page).waitFor();

      // Signed out: back to the sign-in screen with the generic message.
      await signOutFromProfile(page);
      await page.goto(`${baseUrl}/auth-callback?code=smoke-code-1`);
      await page.getByRole('alert').filter({ hasText: UNKNOWN_MESSAGE }).waitFor();
      assert.equal(new URL(page.url()).pathname, '/sign-in');
      assert.ok(await page.getByRole('button', { name: 'Reintentar' }).isVisible());
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('ignores unknown or non-retryable error codes in the sign-in URL', async () => {
    const { context, page } = await newPage();
    try {
      for (const error of ['__proto__', 'auth_play_services', 'auth_cancelled']) {
        await page.goto(`${baseUrl}/sign-in?error=${error}&provider=evil`);
        await page.getByRole('button', { name: 'Continuar con Google' }).waitFor();
        assert.equal(await page.getByRole('alert').count(), 0);
      }
    } finally {
      await context.close();
    }
  });

  it('re-enables the buttons when the page comes back from the back/forward cache', async () => {
    // Headless Chromium under Playwright never restores pages from the back/forward cache, so the
    // real Back button is a manual check (docs/web-deploy.md, 7.3). Here the provider answers 204,
    // which keeps the page in place while it "leaves", and the browser's own `pageshow` event with
    // `persisted: true` is fired as a restore would.
    const { context, page, authorizeRequests } = await newPage();
    try {
      await page.unroute(`${SUPABASE_URL}/**`);
      await page.route(`${SUPABASE_URL}/**`, async (route) => {
        const url = new URL(route.request().url());
        if (url.pathname === '/auth/v1/authorize') authorizeRequests.push(url);
        await route.fulfill({ status: 204, headers: CORS });
      });

      await page.goto(`${baseUrl}/sign-in`);
      const google = page.getByRole('button', { name: 'Continuar con Google' });
      await google.click();
      await page.getByText('Entrando…').waitFor();
      await waitFor(() => authorizeRequests.length === 1);

      await page.evaluate(() =>
        globalThis.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })),
      );
      await google.waitFor();
      assert.equal(await page.getByText('Entrando…').count(), 0);
      assert.equal(await google.getAttribute('aria-disabled'), null);
      assert.equal(await page.getByRole('alert').count(), 0);

      await google.click();
      await waitFor(() => authorizeRequests.length === 2);
    } finally {
      await context.close();
    }
  });
});

const CONSENT_NETWORK_MESSAGE =
  'Necesitas conexión a internet para aceptar. Revisa tu conexión e inténtalo de nuevo.';

describe('onboarding with country and consent (Supabase simulated)', () => {
  it('keeps a Reader without profile in the onboarding until they accept', async () => {
    const { context, page, auth, errors, profileRequests, consentRequests } = await newPage(1440, {
      profile: 'missing',
    });
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/`);
      await page.getByRole('heading', { name: 'Antes de empezar' }).waitFor();
      assert.equal(new URL(page.url()).pathname, '/onboarding');
      assert.equal(profileRequests[0].searchParams.get('id'), 'eq.smoke-user');

      // No other screen is reachable.
      for (const pathname of ['/', '/perfil', '/biblioteca', '/agregar', '/sign-in']) {
        await page.goto(`${baseUrl}${pathname}`);
        await page.getByRole('heading', { name: 'Antes de empezar' }).waitFor();
        assert.equal(new URL(page.url()).pathname, '/onboarding');
      }
      assert.equal(await profileLink(page).count(), 0);

      // Colombia first and preselected.
      const radios = page.getByRole('radio');
      assert.equal(await radios.first().getAttribute('aria-label'), 'Colombia');
      assert.equal(
        await page.getByRole('radio', { name: 'Colombia' }).getAttribute('aria-checked'),
        'true',
      );
      assert.equal(await page.getByRole('radiogroup', { name: '¿En qué país estás?' }).count(), 1);

      await page.getByRole('button', { name: 'Aceptar' }).click();
      await profileLink(page).waitFor();
      assert.equal(new URL(page.url()).pathname, '/');
      assert.deepEqual(
        consentRequests.map((request) => request.body),
        [{ country: 'CO', policyVersion: '2026-12-borrador' }],
      );
      assert.equal(consentRequests[0].authorization, 'Bearer smoke-access-token');

      // Accepted: /onboarding is no longer reachable.
      await page.goto(`${baseUrl}/onboarding`);
      await profileLink(page).waitFor();
      assert.equal(new URL(page.url()).pathname, '/');

      // The new profile was kept in the local database: offline, the app opens at home and asks
      // for no new consent.
      await openProfileAndWaitForCountry(page, 'Colombia');
      auth.profile = 'offline';
      await page.goto(`${baseUrl}/`);
      await profileLink(page).waitFor();
      assert.equal(new URL(page.url()).pathname, '/');
      assert.equal(consentRequests.length, 1);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('asks for a connection when accepting offline and accepts on retry', async () => {
    const { context, page, auth, consentRequests } = await newPage(1440, {
      profile: 'missing',
      consent: 'offline',
    });
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/onboarding`);
      await page.getByRole('radio', { name: 'México' }).click();
      assert.equal(
        await page.getByRole('radio', { name: 'México' }).getAttribute('aria-checked'),
        'true',
      );
      assert.equal(
        await page.getByRole('radio', { name: 'Colombia' }).getAttribute('aria-checked'),
        'false',
      );
      await page.getByRole('button', { name: 'Aceptar' }).click();
      await page.getByRole('alert').filter({ hasText: CONSENT_NETWORK_MESSAGE }).waitFor();
      assert.equal(new URL(page.url()).pathname, '/onboarding');
      assert.equal(await profileLink(page).count(), 0);

      auth.consent = 'ok';
      await page.getByRole('button', { name: 'Aceptar' }).click();
      await profileLink(page).waitFor();
      assert.deepEqual(
        consentRequests.map((request) => request.body.country),
        ['MX', 'MX'],
      );
    } finally {
      await context.close();
    }
  });

  it('skips the onboarding when the profile exists, and remembers it to start offline', async () => {
    const { context, page, auth, consentRequests } = await newPage();
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/`);
      await profileLink(page).waitFor();

      auth.profile = 'offline';
      await page.reload();
      await profileLink(page).waitFor();
      assert.equal(new URL(page.url()).pathname, '/');
      assert.deepEqual(consentRequests, []);
    } finally {
      await context.close();
    }
  });

  it('says the check failed when starting offline on a new device, and retries it', async () => {
    const { context, page, auth, consentRequests } = await newPage(1440, { profile: 'offline' });
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/`);
      await page.getByRole('heading', { name: 'Antes de empezar' }).waitFor();
      assert.equal(new URL(page.url()).pathname, '/onboarding');
      await page.getByRole('alert').filter({ hasText: 'No pudimos comprobar si ya aceptaste' }).waitFor();

      // Accepted on another device: "Reintentar" finds the profile and lets the Reader in.
      auth.profile = 'exists';
      await page.getByRole('button', { name: 'Reintentar' }).click();
      await profileLink(page).waitFor();
      assert.equal(new URL(page.url()).pathname, '/');
      assert.deepEqual(consentRequests, []);
    } finally {
      await context.close();
    }
  });

  it('opens the privacy policy from the onboarding and comes back', async () => {
    const { context, page } = await newPage(1440, { profile: 'missing' });
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/onboarding`);
      await page.getByRole('link', { name: 'Leer la política de privacidad' }).click();
      await page.getByRole('heading', { name: 'Política de privacidad' }).waitFor();
      assert.equal(new URL(page.url()).pathname, '/privacidad');
      await page.getByRole('button', { name: 'Volver', exact: true }).click();
      await page.getByRole('heading', { name: 'Antes de empezar' }).waitFor();
      assert.equal(new URL(page.url()).pathname, '/onboarding');
    } finally {
      await context.close();
    }
  });

  it('opens /privacidad without a session', async () => {
    const { context, page, errors } = await newPage();
    try {
      await page.goto(`${baseUrl}/privacidad`);
      await page.getByRole('heading', { name: 'Política de privacidad' }).waitFor();
      assert.equal(new URL(page.url()).pathname, '/privacidad');
      await page.getByText('Versión 2026-12-borrador').waitFor();
      await page.getByText(/^Borrador:/).waitFor();
      for (const heading of [
        'Responsable del tratamiento',
        'Tus derechos',
        'Dónde se guardan y quién los trata',
      ]) {
        await page.getByRole('heading', { name: heading }).waitFor();
      }
      await page.getByText(/PostHog/).waitFor();
      await page.getByText(/10 días hábiles.*15 días hábiles/).waitFor();
      assert.equal(await page.getByText(/aceptarla de nuevo/).count(), 0);
      assert.ok((await page.getByText(/privacidad@example\.com/).count()) >= 1);
      await page.getByText(/Estados Unidos/).first().waitFor();

      // Without history, Volver goes to the root and the guards pick the sign-in screen.
      await page.getByRole('button', { name: 'Volver', exact: true }).click();
      await page.getByRole('button', { name: 'Continuar con Google' }).waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('shows the policy, the contact email and sign-out in Perfil', async () => {
    const { context, page } = await newPage();
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/`);
      await profileLink(page).click();
      await page.getByRole('heading', { name: 'Perfil' }).waitFor();
      assert.equal(new URL(page.url()).pathname, '/perfil');
      await page.getByRole('link', { name: 'privacidad@example.com' }).waitFor();
      await page.getByRole('button', { name: 'Cerrar sesión' }).waitFor();

      await page.getByRole('link', { name: 'Política de privacidad' }).click();
      await page.getByRole('heading', { name: 'Política de privacidad' }).waitFor();
      await page.getByRole('button', { name: 'Volver', exact: true }).click();
      await page.getByRole('heading', { name: 'Perfil' }).waitFor();

      await page.getByRole('button', { name: 'Cerrar sesión' }).click();
      await page.getByRole('button', { name: 'Continuar con Google' }).waitFor();
    } finally {
      await context.close();
    }
  });

  it('signs out from the onboarding', async () => {
    const { context, page, consentRequests } = await newPage(1440, { profile: 'missing' });
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/onboarding`);
      await page.getByRole('heading', { name: 'Antes de empezar' }).waitFor();
      await page.getByRole('button', { name: 'Cerrar sesión' }).click();
      await page.getByRole('button', { name: 'Continuar con Google' }).waitFor();
      assert.equal(new URL(page.url()).pathname, '/sign-in');
      assert.equal(await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY), null);
      assert.deepEqual(consentRequests, []);
    } finally {
      await context.close();
    }
  });

  it('never shows Reader A’s state to Reader B signing in on the same page', async () => {
    const { context, page, auth, profileRequests } = await newPage(1440, {
      userId: 'reader-b',
      profile: { 'reader-a': 'exists', 'reader-b': 'missing' },
    });
    // From the moment A signs out, record whether home or Perfil ever render (across reloads).
    await page.addInitScript(() => {
      const seen = () => {
        if (sessionStorage.getItem('watchHome') !== '1') return;
        const home = document.querySelector('[aria-label="Perfil"]');
        const profile = document.querySelector('[aria-label="privacidad@example.com"]');
        if (home || profile) sessionStorage.setItem('sawHome', location.pathname);
      };
      new MutationObserver(seen).observe(document, { childList: true, subtree: true });
    });
    try {
      await seedSession(page, 'reader-a');
      await page.goto(`${baseUrl}/`);
      await profileLink(page).waitFor();
      await profileLink(page).click();
      await page.getByRole('button', { name: 'Cerrar sesión' }).click();
      await page.getByRole('button', { name: 'Continuar con Google' }).waitFor();
      // Sign-out closed Reader A's database and freed the tab lock for other tabs.
      assert.deepEqual(await heldLocks(page), []);

      await page.evaluate(() => sessionStorage.setItem('watchHome', '1'));
      assert.equal(auth.userId, 'reader-b');
      await page.getByRole('button', { name: 'Continuar con Google' }).click();
      await page.getByRole('heading', { name: 'Antes de empezar' }).waitFor();
      assert.equal(new URL(page.url()).pathname, '/onboarding');
      assert.equal(await page.evaluate(() => sessionStorage.getItem('sawHome')), null);
      assert.ok(profileRequests.some((url) => url.searchParams.get('id') === 'eq.reader-b'));
    } finally {
      await context.close();
    }
  });
});

const ONLINE_ONLY_NOTICE =
  'Sin modo sin conexión en este navegador: necesitas internet para usar la app.';
const TAB_LOCKED_TITLE = 'Readi ya está abierta en otra pestaña';

/** Names of the entries at the root of this origin's OPFS (where expo-sqlite keeps its files). */
async function opfsEntries(page) {
  return page.evaluate(async () => {
    if (typeof navigator.storage?.getDirectory !== 'function') return [];
    const root = await navigator.storage.getDirectory();
    const names = [];
    for await (const name of root.keys()) names.push(name);
    return names;
  });
}

/** Names of the Web Locks this origin holds (the tab lock is `library-db`). */
async function heldLocks(page) {
  return page.evaluate(async () => (await navigator.locks.query()).held.map((lock) => lock.name));
}

/** Opens Perfil from home and waits for the Reader's country. */
async function openProfileAndWaitForCountry(page, country) {
  await profileLink(page).click();
  await page.getByRole('heading', { name: 'Perfil' }).waitFor();
  await page.getByRole('heading', { name: 'Tu país' }).waitFor();
  await page.getByText(country, { exact: true }).waitFor();
}

describe('local database per Reader (Historia 1.7, Supabase simulated)', () => {
  it('keeps the profile in OPFS and shows the country in Perfil offline after a reload', async () => {
    const { context, page, auth, errors, profileRequests } = await newPage(1440, {
      countries: { 'smoke-user': 'MX' },
    });
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/`);
      await profileLink(page).waitFor();
      assert.equal(await page.evaluate(() => globalThis.crossOriginIsolated), true);
      await openProfileAndWaitForCountry(page, 'México');
      assert.equal(await page.getByText(ONLINE_ONLY_NOTICE).count(), 0);
      assert.ok((await opfsEntries(page)).length > 0, 'nothing stored in OPFS');

      // Offline: no onboarding, the country comes from SQLite.
      auth.profile = 'offline';
      const before = profileRequests.length;
      await page.goto(`${baseUrl}/`);
      await profileLink(page).waitFor();
      await openProfileAndWaitForCountry(page, 'México');
      // Read from the device: Supabase was not even asked.
      assert.equal(profileRequests.length, before);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('lets a single tab use the database; the second shows a notice until reloaded', async () => {
    const { context, page, auth } = await newPage();
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/`);
      await profileLink(page).waitFor();

      const second = await context.newPage();
      await routeSupabase(second, auth);
      await second.goto(`${baseUrl}/`);
      await second.getByRole('heading', { name: TAB_LOCKED_TITLE }).waitFor();
      assert.equal(await profileLink(second).count(), 0);
      // The first tab keeps working.
      await openProfileAndWaitForCountry(page, 'Colombia');

      await page.close();
      await second.getByRole('button', { name: 'Recargar' }).click();
      await profileLink(second).waitFor();
      assert.equal(await second.getByRole('heading', { name: TAB_LOCKED_TITLE }).count(), 0);
      await openProfileAndWaitForCountry(second, 'Colombia');
    } finally {
      await context.close();
    }
  });

  it('the second tab can sign out after the Hoja warns about the other tab (Historia 2.6)', async () => {
    const { context, page, auth } = await newPage();
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/`);
      await profileLink(page).waitFor();

      const second = await context.newPage();
      await routeSupabase(second, auth);
      await second.goto(`${baseUrl}/`);
      await second.getByRole('heading', { name: TAB_LOCKED_TITLE }).waitFor();
      await second.getByRole('button', { name: 'Cerrar sesión' }).click();
      const sheet = second.getByRole('dialog', { name: '¿Cerrar sesión aquí?' });
      await sheet
        .getByText(
          'Readi está abierta en otra pestaña y puede tener cambios sin subir. Si cierras sesión aquí, esa pestaña también se cerrará.',
        )
        .waitFor();
      await sheet.getByRole('button', { name: 'Cerrar sesión' }).click();
      await second.getByRole('button', { name: 'Continuar con Google' }).waitFor();
      assert.equal(await second.evaluate((key) => localStorage.getItem(key), SESSION_KEY), null);
    } finally {
      await context.close();
    }
  });

  it('opens Reader B’s database after Reader A signs out; B sees only B’s country', async () => {
    const { context, page, auth } = await newPage(1440, {
      userId: 'reader-b',
      profile: { 'reader-a': 'exists', 'reader-b': 'exists' },
      countries: { 'reader-a': 'MX', 'reader-b': 'PE' },
    });
    try {
      await seedSession(page, 'reader-a');
      await page.goto(`${baseUrl}/`);
      await profileLink(page).waitFor();
      await openProfileAndWaitForCountry(page, 'México');
      await page.getByRole('button', { name: 'Cerrar sesión' }).click();
      await page.getByRole('button', { name: 'Continuar con Google' }).click();
      await profileLink(page).waitFor();
      await openProfileAndWaitForCountry(page, 'Perú');
      assert.equal(await page.getByText('México', { exact: true }).count(), 0);

      // Offline, B's own database still answers with B's country.
      auth.profile = 'offline';
      await page.goto(`${baseUrl}/`);
      await profileLink(page).waitFor();
      await openProfileAndWaitForCountry(page, 'Perú');
    } finally {
      await context.close();
    }
  });
});

describe('online only without cross-origin isolation (GitHub Pages, Safari)', () => {
  it('sends no isolation headers', async () => {
    const response = await fetch(`${plainUrl}/sign-in`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cross-origin-opener-policy'), null);
    assert.equal(response.headers.get('cross-origin-embedder-policy'), null);
  });

  it('reads the country from Supabase, shows the notice and stores nothing in OPFS', async () => {
    const { context, page, errors, profileRequests } = await newPage(1440, {
      countries: { 'smoke-user': 'CL' },
    });
    const wasmRequests = [];
    page.on('request', (request) => {
      if (request.url().endsWith('.wasm')) wasmRequests.push(request.url());
    });
    try {
      await seedSession(page);
      await page.goto(`${plainUrl}/`);
      await profileLink(page).waitFor();
      assert.equal(await page.evaluate(() => globalThis.crossOriginIsolated), false);
      const before = profileRequests.length;
      await openProfileAndWaitForCountry(page, 'Chile');
      await page.getByText(ONLINE_ONLY_NOTICE).waitFor();
      // Perfil asked Supabase itself.
      assert.ok(profileRequests.length > before);
      assert.deepEqual(await opfsEntries(page), []);
      assert.deepEqual(wasmRequests, []);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('says when the country cannot be loaded, and Reintentar recovers', async () => {
    const { context, page, auth } = await newPage(1440, { countries: { 'smoke-user': 'UY' } });
    try {
      await seedSession(page);
      await page.goto(`${plainUrl}/`);
      await profileLink(page).waitFor();
      await openProfileAndWaitForCountry(page, 'Uruguay');

      // To Leyendo and into Perfil again, now offline: Perfil reads Supabase again and fails.
      auth.profile = 'offline';
      await page.getByRole('link', { name: 'Leyendo' }).click();
      await page.getByRole('heading', { name: 'Leyendo', level: 1 }).waitFor();
      await profileLink(page).click();
      await page.getByText('No pudimos cargar tu país. Revisa tu conexión.').waitFor();

      auth.profile = 'exists';
      await page.getByRole('button', { name: 'Reintentar' }).click();
      await page.getByText('Uruguay', { exact: true }).waitFor();
      assert.equal(await page.getByText('No pudimos cargar tu país. Revisa tu conexión.').count(), 0);
    } finally {
      await context.close();
    }
  });

  it('says the check failed when starting offline, as in Historia 1.6', async () => {
    const { context, page } = await newPage(1440, { profile: 'offline' });
    try {
      await seedSession(page);
      await page.goto(`${plainUrl}/`);
      await page.getByRole('heading', { name: 'Antes de empezar' }).waitFor();
      await page.getByRole('alert').filter({ hasText: 'No pudimos comprobar si ya aceptaste' }).waitFor();
    } finally {
      await context.close();
    }
  });

  it('opens several tabs without a notice', async () => {
    const { context, page, auth } = await newPage();
    try {
      await seedSession(page);
      await page.goto(`${plainUrl}/`);
      await profileLink(page).waitFor();
      const second = await context.newPage();
      await routeSupabase(second, auth);
      await second.goto(`${plainUrl}/`);
      await profileLink(second).waitFor();
      assert.equal(await second.getByRole('heading', { name: TAB_LOCKED_TITLE }).count(), 0);
    } finally {
      await context.close();
    }
  });
});

/** Box of the main navigation and of a control inside it, in CSS pixels. */
async function box(locator) {
  const rect = await locator.boundingBox();
  assert.ok(rect, 'element has no box');
  return rect;
}

/** `aria-current` of each destination link, by name. */
async function currentPages(page) {
  const names = ['Leyendo', 'Biblioteca', 'Descubrir', 'Perfil'];
  const values = await Promise.all(
    names.map((name) => page.getByRole('link', { name }).getAttribute('aria-current')),
  );
  return Object.fromEntries(names.map((name, i) => [name, values[i]]));
}

describe('main navigation and design system (Historia 2.1, Supabase simulated)', () => {
  it('shows the bottom bar on a phone, with Agregar raised in the middle', async () => {
    const { context, page, errors } = await newPage(390);
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/`);
      const nav = mainNavigation(page);
      await nav.waitFor();
      assert.equal(await nav.count(), 1);

      // Five controls in order: Leyendo · Biblioteca · Agregar · Descubrir · Perfil.
      const labels = await nav
        .locator('a, [role="button"]')
        .evaluateAll((elements) => elements.map((element) => element.getAttribute('aria-label')));
      assert.deepEqual(labels, ['Leyendo', 'Biblioteca', 'Agregar', 'Descubrir', 'Perfil']);
      const add = nav.getByRole('button', { name: 'Agregar' });
      assert.equal(await add.getAttribute('role'), 'button');

      // At the bottom, as wide as the screen minus margins.
      const bar = await box(nav);
      assert.ok(bar.y + bar.height >= 890, `bar not at the bottom: ${bar.y}+${bar.height}`);
      assert.ok(bar.width > 350, `bar width ${bar.width}`);

      // Agregar: a 60 px yellow circle raised above the other destinations.
      const circle = add.locator('div').first();
      const circleBox = await box(circle);
      assert.equal(Math.round(circleBox.width), 60);
      assert.equal(
        await circle.evaluate((element) => getComputedStyle(element).backgroundColor),
        'rgb(255, 203, 46)',
      );
      const leyendo = await box(page.getByRole('link', { name: 'Leyendo' }));
      assert.ok(circleBox.y < leyendo.y - 20, `Agregar not raised: ${circleBox.y} vs ${leyendo.y}`);
      for (const control of [add, page.getByRole('link', { name: 'Perfil' })]) {
        assert.ok((await box(control)).height >= 48, 'touch target under 48');
      }

      // Leyendo is the current destination, marked with the pill and announced.
      assert.deepEqual(await currentPages(page), {
        Leyendo: 'page',
        Biblioteca: null,
        Descubrir: null,
        Perfil: null,
      });
      const pill = page.getByRole('link', { name: 'Leyendo' }).locator('div').first();
      assert.equal(
        await pill.evaluate((element) => getComputedStyle(element).backgroundColor),
        'rgb(123, 63, 228)',
      );
      assert.equal(await page.title(), 'Leyendo · Readi');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('shows the side rail from 1024 px, with Agregar first, and no bottom bar', async () => {
    const { context, page } = await newPage(1280);
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/`);
      const nav = mainNavigation(page);
      await nav.waitFor();
      assert.equal(await nav.count(), 1);
      const rail = await box(nav);
      assert.equal(rail.x, 0);
      assert.equal(Math.round(rail.width), 240);
      assert.ok(rail.height >= 890, `rail height ${rail.height}`);
      await nav.getByRole('img', { name: 'Readi' }).waitFor();

      const controls = await nav
        .locator('a, [role="button"]')
        .evaluateAll((elements) => elements.map((element) => element.getAttribute('aria-label')));
      // «Saltar al contenido» first (hidden until focused), then Agregar and the destinations.
      assert.deepEqual(controls, [
        'Saltar al contenido',
        'Agregar',
        'Leyendo',
        'Biblioteca',
        'Descubrir',
        'Perfil',
      ]);
      // Agregar is the yellow primary button.
      assert.equal(
        await nav
          .getByRole('button', { name: 'Agregar' })
          .evaluate((element) => getComputedStyle(element).backgroundColor),
        'rgb(255, 203, 46)',
      );
      // The content sits right of the rail.
      const heading = await box(page.getByRole('img', { name: 'Readi' }).last());
      assert.ok(heading.x >= 240, `content under the rail: ${heading.x}`);
    } finally {
      await context.close();
    }
  });

  it('marks and announces the destination the Reader opens, and keeps it when the width changes', async () => {
    const { context, page } = await newPage(1280);
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/`);
      await page.getByRole('link', { name: 'Biblioteca' }).click();
      await page.getByRole('heading', { name: 'Biblioteca', level: 1 }).waitFor();
      await waitForPath(page, '/biblioteca');
      await page.getByText('Tu Biblioteca está vacía.').waitFor();
      assert.deepEqual(await currentPages(page), {
        Leyendo: null,
        Biblioteca: 'page',
        Descubrir: null,
        Perfil: null,
      });
      assert.equal(await page.title(), 'Biblioteca · Readi');
      const railItem = page.getByRole('link', { name: 'Biblioteca' });
      assert.equal(
        await railItem.evaluate((element) => getComputedStyle(element).backgroundColor),
        'rgb(123, 63, 228)',
      );

      // Narrower than 1024: the bottom bar replaces the rail, still on Biblioteca.
      await page.setViewportSize({ width: 800, height: 900 });
      await page.waitForFunction(() => {
        const nav = document.querySelector('[role="navigation"]');
        return nav && nav.getBoundingClientRect().width > 240;
      });
      const bar = await box(mainNavigation(page));
      assert.ok(bar.y > 700, `bar not at the bottom: ${bar.y}`);
      assert.equal(new URL(page.url()).pathname, '/biblioteca');
      assert.equal((await currentPages(page)).Biblioteca, 'page');
      await page.getByRole('heading', { name: 'Biblioteca', level: 1 }).waitFor();
      // 768–1023: the bar is centered with a 480 maximum.
      const container = await box(mainNavigation(page).locator('a').first().locator('..'));
      assert.ok(container.width <= 480, `bar wider than 480: ${container.width}`);
    } finally {
      await context.close();
    }
  });

  it('opens Agregar as a modal flow and goes back to the tab it came from', async () => {
    const { context, page } = await newPage(390);
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/`);
      await page.getByRole('link', { name: 'Descubrir' }).click();
      await page.getByRole('heading', { name: 'Descubrir', level: 1 }).waitFor();
      await page.getByRole('heading', { name: 'Pronto' }).waitFor();

      await page.getByRole('button', { name: 'Agregar', exact: true }).click();
      await page.getByRole('heading', { name: 'Agregar un libro', level: 1 }).waitFor();
      await waitForPath(page, '/agregar');
      await page.getByRole('button', { name: 'Cerrar' }).click();
      await waitForPath(page, '/descubrir');
      await page.getByRole('heading', { name: 'Descubrir', level: 1 }).waitFor();
      assert.equal((await currentPages(page)).Descubrir, 'page');

      // Esc closes it too.
      await page.getByRole('button', { name: 'Agregar', exact: true }).click();
      await page.getByRole('heading', { name: 'Agregar un libro', level: 1 }).waitFor();
      await page.keyboard.press('Escape');
      await waitForPath(page, '/descubrir');

      // Opened directly, closing goes to Leyendo.
      await page.goto(`${baseUrl}/agregar`);
      await page.getByRole('button', { name: 'Cerrar' }).click();
      await waitForPath(page, '/');
      await page.getByRole('heading', { name: 'Leyendo', level: 1 }).waitFor();
    } finally {
      await context.close();
    }
  });

  it('has no Escáner on the web: Agregar opens the ISBN field and /escaner goes there', async () => {
    const { context, page } = await newPage(390);
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/escaner`);
      await waitForPath(page, '/agregar');
      await page.getByRole('heading', { name: 'Agregar un libro', level: 1 }).waitFor();
      await page.getByRole('textbox', { name: 'Buscar por título, autor o ISBN', exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Escribir ISBN' }).count(), 0);
      assert.equal(await page.getByRole('button', { name: 'Linterna' }).count(), 0);
    } finally {
      await context.close();
    }
  });

  it('shows the empty Leyendo, whose action opens Agregar', async () => {
    const { context, page } = await newPage(390);
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/`);
      await page.getByRole('heading', { name: 'Leyendo', level: 1 }).waitFor();
      await page.getByRole('img', { name: 'Readi' }).waitFor();
      await page.getByRole('heading', { name: 'Aún no estás leyendo nada.' }).waitFor();
      await page.getByRole('button', { name: 'Agregar un libro' }).click();
      await page.getByRole('heading', { name: 'Agregar un libro', level: 1 }).waitFor();
      await waitForPath(page, '/agregar');
    } finally {
      await context.close();
    }
  });

  it('uses the Readi fonts and the light tokens', async () => {
    const { context, page } = await newPage(390);
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/`);
      const title = page.getByRole('heading', { name: 'Aún no estás leyendo nada.' });
      await title.waitFor();
      const style = await title.evaluate((element) => {
        const computed = getComputedStyle(element);
        return { font: computed.fontFamily, size: computed.fontSize, color: computed.color };
      });
      assert.match(style.font, /Literata_600SemiBold/);
      assert.equal(style.size, '24px');
      assert.equal(style.color, 'rgb(29, 23, 41)');
      assert.ok(await page.evaluate(() =>
          [...document.fonts].some(
            (face) => face.family.replace(/"/g, '') === 'Nunito_400Regular' && face.status === 'loaded',
          ),
        ));
      const label = page.getByRole('link', { name: 'Biblioteca' }).getByText('Biblioteca');
      assert.match(await label.evaluate((element) => getComputedStyle(element).fontFamily), /Nunito/);
    } finally {
      await context.close();
    }
  });

  it('uses the -dark tokens when the system is in dark mode', async () => {
    const { context, page, errors } = await newPage(390, {}, { colorScheme: 'dark' });
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/`);
      const title = page.getByRole('heading', { name: 'Aún no estás leyendo nada.' });
      await title.waitFor();
      assert.equal(await title.evaluate((element) => getComputedStyle(element).color), 'rgb(246, 242, 255)');
      // Screen background `background-dark` (#15112A).
      const background = await title.evaluate((element) => {
        for (let node = element; node; node = node.parentElement) {
          const color = getComputedStyle(node).backgroundColor;
          if (color !== 'rgba(0, 0, 0, 0)') return color;
        }
        return null;
      });
      assert.equal(background, 'rgb(21, 17, 42)');
      // Active pill `selected-fill-dark` (#C4A6FF), Agregar `primary-dark` (#FFD54A).
      const pill = page.getByRole('link', { name: 'Leyendo' }).locator('div').first();
      assert.equal(
        await pill.evaluate((element) => getComputedStyle(element).backgroundColor),
        'rgb(196, 166, 255)',
      );
      const circle = page.getByRole('button', { name: 'Agregar', exact: true }).locator('div').first();
      assert.equal(
        await circle.evaluate((element) => getComputedStyle(element).backgroundColor),
        'rgb(255, 213, 74)',
      );
      // Perfil too.
      await profileLink(page).click();
      const heading = page.getByRole('heading', { name: 'Perfil' });
      await heading.waitFor();
      assert.equal(await heading.evaluate((element) => getComputedStyle(element).color), 'rgb(246, 242, 255)');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('navigates inside the page on a plain click and leaves modified clicks to the browser', async () => {
    const { context, page } = await newPage(390);
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/`);
      await mainNavigation(page).waitFor();
      await page.evaluate(() => {
        globalThis.sameDocument = true;
      });
      await page.getByRole('link', { name: 'Biblioteca' }).click();
      await waitForPath(page, '/biblioteca');
      await page.getByRole('heading', { name: 'Biblioteca', level: 1 }).waitFor();
      // No reload: the marker set on this document survived the click.
      assert.equal(await page.evaluate(() => globalThis.sameDocument), true);

      // Ctrl-click: the browser opens the link elsewhere; this page stays where it was.
      const popup = context.waitForEvent('page', { timeout: 5000 }).catch(() => null);
      await page.getByRole('link', { name: 'Descubrir' }).click({ modifiers: ['Control'] });
      const opened = await popup;
      await page.waitForTimeout(300);
      assert.equal(new URL(page.url()).pathname, '/biblioteca');
      assert.equal((await currentPages(page)).Biblioteca, 'page');
      assert.equal(await page.evaluate(() => globalThis.sameDocument), true);
      if (opened) assert.equal(new URL(opened.url()).pathname, '/descubrir');
      // Only this tab may hold the local database: close the one the browser opened.
      for (const other of context.pages()) if (other !== page) await other.close();

      // The old address of Perfil (Épica 1) leads to the tab.
      await page.goto(`${baseUrl}/profile`);
      await waitForPath(page, '/perfil');
      await page.getByRole('heading', { name: 'Perfil', level: 1 }).waitFor();
    } finally {
      await context.close();
    }
  });

  it('offers «Saltar al contenido» as the first Tab stop before the side rail', async () => {
    const { context, page } = await newPage(1280);
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Biblioteca', level: 1 }).waitFor();
      // After the first download (Historia 2.5): empty, not loading.
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      await page.keyboard.press('Tab');
      assert.equal(
        await page.evaluate(() => document.activeElement?.getAttribute('aria-label')),
        'Saltar al contenido',
      );
      const skip = await box(page.getByRole('link', { name: 'Saltar al contenido' }));
      assert.ok(skip.height >= 48, `skip link not visible when focused: ${skip.height}`);
      await page.keyboard.press('Enter');
      await page.waitForFunction(
        () => document.activeElement?.getAttribute('data-skip-target') === 'content',
      );
      // The focused content is Biblioteca's.
      assert.ok(
        await page.evaluate(() =>
          document.activeElement?.textContent?.includes('Tu Biblioteca está vacía.'),
        ),
      );
    } finally {
      await context.close();
    }
  });

  it('shows the entry and the onboarding with the -dark tokens', async () => {
    const { context, page } = await newPage(390, { profile: 'missing' }, { colorScheme: 'dark' });
    try {
      /** Background of the nearest painted ancestor and the text color of a heading. */
      const colorsOf = (locator) =>
        locator.evaluate((element) => {
          let background = null;
          for (let node = element; node && !background; node = node.parentElement) {
            const color = getComputedStyle(node).backgroundColor;
            if (color !== 'rgba(0, 0, 0, 0)') background = color;
          }
          return { background, color: getComputedStyle(element).color };
        });
      await page.goto(`${baseUrl}/sign-in`);
      const body = page.getByText('Entra para guardar y organizar tus libros.');
      await body.waitFor();
      assert.deepEqual(await colorsOf(body), {
        background: 'rgb(21, 17, 42)',
        color: 'rgb(173, 165, 201)',
      });
      // Provider buttons: `ink-dark` pill.
      assert.equal(
        await page
          .getByRole('button', { name: 'Continuar con Google' })
          .evaluate((element) => getComputedStyle(element).backgroundColor),
        'rgb(246, 242, 255)',
      );

      await seedSession(page);
      await page.goto(`${baseUrl}/onboarding`);
      const title = page.getByRole('heading', { name: 'Antes de empezar' });
      await title.waitFor();
      assert.deepEqual(await colorsOf(title), {
        background: 'rgb(21, 17, 42)',
        color: 'rgb(246, 242, 255)',
      });
      // Chosen country: `accent-tint-dark` with an `accent-dark` border.
      const colombia = page.getByRole('radio', { name: 'Colombia' });
      assert.deepEqual(
        await colombia.evaluate((element) => {
          const style = getComputedStyle(element);
          return [style.backgroundColor, style.borderTopColor];
        }),
        ['rgb(52, 43, 80)', 'rgb(196, 166, 255)'],
      );
    } finally {
      await context.close();
    }
  });

  it('works under the /library sub-path, as on GitHub Pages', async () => {
    // Its own export with the base URL of the deploy workflow, served at /library without headers.
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'library-web-base-'));
    let subServer;
    let context;
    try {
      const out = path.join(root, 'library');
      const build = spawnSync('npx', ['expo', 'export', '-p', 'web', '--output-dir', out], {
        cwd: ROOT,
        env: { ...process.env, ...BUILD_ENV, EXPO_PUBLIC_BASE_URL: '/library', CI: '1' },
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 600_000,
      });
      assert.equal(build.status, 0, `expo export failed:\n${build.stdout}\n${build.stderr}`);
      // As the deploy workflow does (cp dist/index.html dist/404.html): Pages answers any missing
      // path of the project, such as a Ficha /library/libro/<id>, with its 404.html, the app.
      fs.copyFileSync(path.join(out, 'index.html'), path.join(root, '404.html'));
      subServer = createWebServer({ dir: root, headersFile: null });
      await new Promise((resolve) => subServer.listen(0, '127.0.0.1', resolve));
      const subUrl = `http://127.0.0.1:${subServer.address().port}`;
      const opened = await newPage(390);
      context = opened.context;
      const { page, errors } = opened;
      await seedSession(page);
      await page.goto(`${subUrl}/library/`);
      await mainNavigation(page).waitFor();
      const hrefs = await mainNavigation(page)
        .locator('a')
        .evaluateAll((elements) => elements.map((element) => element.getAttribute('href')));
      assert.deepEqual(hrefs, [
        '/library/',
        '/library/biblioteca',
        '/library/descubrir',
        '/library/perfil',
      ]);
      await page.getByRole('link', { name: 'Biblioteca' }).click();
      await waitForPath(page, '/library/biblioteca');
      await page.getByRole('heading', { name: 'Biblioteca', level: 1 }).waitFor();
      await page.getByRole('button', { name: 'Agregar', exact: true }).click();
      await waitForPath(page, '/library/agregar');
      // The ISBN lookup works from the sub-path too, with the keyboard only (Historia 2.2).
      await page.getByRole('textbox', { name: 'Buscar por título, autor o ISBN', exact: true }).focus();
      await page.keyboard.type('9789584271136');
      await page.keyboard.press('Enter');
      await page.getByRole('heading', { name: 'Lo que no tiene nombre', level: 2 }).waitFor();
      assert.equal(opened.catalogRequests.length, 1);
      await page.getByRole('button', { name: 'Cerrar' }).click();
      await waitForPath(page, '/library/biblioteca');
      // The Ficha's address works under the sub-path, with the bottom bar, and «Volver» stays in it.
      await page.goto(`${subUrl}/library/libro/${CATALOG_BOOK.id}`);
      await page.getByRole('heading', { name: 'Lo que no tiene nombre', level: 1 }).waitFor();
      await mainNavigation(page).waitFor();
      await page.getByRole('button', { name: 'Volver', exact: true }).click();
      await waitForPath(page, '/library/biblioteca');
      // Fonts load from the sub-path too.
      assert.ok(
        await page.evaluate(() =>
          [...document.fonts].some(
            (face) => face.family.replace(/"/g, '') === 'Nunito_400Regular' && face.status === 'loaded',
          ),
        ),
      );
      assert.deepEqual(errors, []);
    } finally {
      await context?.close();
      if (subServer) await new Promise((resolve) => subServer.close(resolve));
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('Agregar: ISBN in the Catálogo (Historia 2.2, catalog-lookup simulated)', () => {
  /** Opens Agregar signed in, on a phone-sized page. */
  async function openAgregar(options = {}, width = 390) {
    const opened = await newPage(width, options);
    await seedSession(opened.page);
    await opened.page.goto(`${baseUrl}/agregar`);
    await opened.page.getByRole('heading', { name: 'Agregar un libro', level: 1 }).waitFor();
    return opened;
  }

  function isbnField(page) {
    return page.getByRole('textbox', { name: 'Buscar por título, autor o ISBN', exact: true });
  }

  it('looks up a typed ISBN with Enter and shows the Libro with its text cover', async () => {
    const { context, page, catalogRequests, errors } = await openAgregar();
    try {
      await isbnField(page).fill('958-42-7113-X');
      await isbnField(page).press('Enter');
      await page.getByRole('heading', { name: 'Lo que no tiene nombre', level: 2 }).waitFor();
      // The author is on the text cover and, for everyone, under the title.
      assert.equal(await page.getByText('Piedad Bonnett', { exact: true }).count(), 2);
      await page.getByText('Alfaguara · 2013').waitFor();
      // The function receives the normalized ISBN-13 and the Reader's token.
      assert.deepEqual(
        catalogRequests.map((request) => request.body),
        [{ isbn: '9789584271136' }],
      );
      assert.equal(catalogRequests[0].authorization, 'Bearer smoke-access-token');
      // No image: the text cover (hidden from screen readers) carries the title, in Literata.
      const title = page.getByRole('heading', { name: 'Lo que no tiene nombre', level: 2 });
      assert.equal(await title.getAttribute('lang'), 'es');
      assert.match(await title.evaluate((el) => getComputedStyle(el).fontFamily), /Literata/);
      assert.equal(await page.locator('img').count(), 0);
      await page.getByRole('status').filter({ hasText: 'Encontramos «Lo que no tiene nombre».' }).waitFor({
        state: 'attached',
      });
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('shows the cover image when the Catálogo has one', async () => {
    const coverUrl = 'https://covers.smoke-test.example/lo-que-no-tiene-nombre.png';
    const { context, page } = await openAgregar({ catalogBook: { ...CATALOG_BOOK, coverUrl } });
    try {
      // A 1×1 PNG.
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQAY3Y2wAAAAAElFTkSuQmCC',
        'base64',
      );
      await page.route(coverUrl, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: png }));
      await isbnField(page).fill('9789584271136');
      await page.getByRole('button', { name: 'Buscar' }).click();
      await page.getByRole('heading', { name: 'Lo que no tiene nombre', level: 2 }).waitFor();
      await page.locator(`img[src="${coverUrl}"]`).waitFor();
    } finally {
      await context.close();
    }
  });

  it('says when no source knows the ISBN and offers «Crearlo a mano» (Historia 2.9)', async () => {
    const { context, page, catalogRequests } = await openAgregar({ catalog: 'not_found' });
    try {
      await isbnField(page).fill('9780306406157');
      await page.getByRole('button', { name: 'Buscar' }).click();
      await page.getByText('No encontramos este ISBN. ¿Lo creas tú? Ya llenamos el número.').waitFor();
      const create = page.getByRole('button', { name: 'Crearlo a mano' });
      assert.notEqual(await create.getAttribute('aria-disabled'), 'true');
      assert.equal(catalogRequests.length, 1);
    } finally {
      await context.close();
    }
  });

  it('shows a notice without connection, and Reintentar looks it up again', async () => {
    const opened = await openAgregar({ catalog: 'offline' });
    const { context, page, catalogRequests, auth } = opened;
    try {
      await isbnField(page).fill('9789584271136');
      await isbnField(page).press('Enter');
      await page.getByText(NETWORK_MESSAGE).waitFor();
      auth.catalog = 'found';
      await page.getByRole('button', { name: 'Reintentar' }).click();
      await page.getByRole('heading', { name: 'Lo que no tiene nombre', level: 2 }).waitFor();
      assert.equal(catalogRequests.length, 2);
    } finally {
      await context.close();
    }
  });

  it('shows the error notice when the sources fail (502), and Reintentar then finds it', async () => {
    const { context, page, catalogRequests, auth } = await openAgregar({ catalog: 'error' });
    try {
      await isbnField(page).fill('9789584271136');
      await isbnField(page).press('Enter');
      await page.getByText('No pudimos consultar el Catálogo. Inténtalo de nuevo.').waitFor();
      auth.catalog = 'found';
      await page.getByRole('button', { name: 'Reintentar' }).click();
      await page.getByRole('heading', { name: 'Lo que no tiene nombre', level: 2 }).waitFor();
      assert.equal(catalogRequests.length, 2);
    } finally {
      await context.close();
    }
  });

  it('shows the skeleton while a slow answer arrives, then the Libro', async () => {
    const { context, page } = await openAgregar({ catalogDelayMs: 1200 });
    try {
      await isbnField(page).fill('9789584271136');
      await isbnField(page).press('Enter');
      await page.getByText('Buscando…').waitFor();
      const skeleton = page.getByTestId('result-skeleton');
      await skeleton.waitFor();
      await page.getByRole('heading', { name: 'Lo que no tiene nombre', level: 2 }).waitFor();
      await skeleton.waitFor({ state: 'detached' });
    } finally {
      await context.close();
    }
  });

  it('says the session expired on a 401 and offers to sign in again', async () => {
    const { context, page } = await openAgregar({ catalog: 'session' });
    try {
      await isbnField(page).fill('9789584271136');
      await isbnField(page).press('Enter');
      await page.getByText('Tu sesión venció. Vuelve a entrar para buscar libros.').waitFor();
      assert.equal(await page.getByRole('button', { name: 'Reintentar' }).count(), 0);
      await page.getByRole('button', { name: 'Volver a entrar' }).click();
      await page.getByRole('button', { name: 'Continuar con Google' }).waitFor();
    } finally {
      await context.close();
    }
  });

  it('rejects an invalid ISBN in the field without calling the network', async () => {
    const { context, page, catalogRequests } = await openAgregar();
    try {
      await isbnField(page).fill('978-958-42-7113-7');
      await page.getByRole('button', { name: 'Buscar' }).click();
      const message = page.getByText(
        'Este ISBN no es válido. Revisa que tenga 10 o 13 dígitos, como aparece en la contraportada.',
      );
      await message.waitFor();
      assert.equal(await isbnField(page).getAttribute('aria-invalid'), 'true');
      const describedBy = await isbnField(page).getAttribute('aria-describedby');
      assert.ok(describedBy?.split(' ').includes(await message.getAttribute('id')));
      // Correcting the number clears the error; nothing was sent.
      await isbnField(page).fill('9789584271136');
      await message.waitFor({ state: 'detached' });
      assert.equal(catalogRequests.length, 0);
    } finally {
      await context.close();
    }
  });
});

describe('Guardar un Libro en mi Biblioteca (Historia 2.3, catalog-lookup simulated)', () => {
  function isbnField(page) {
    return page.getByRole('textbox', { name: 'Buscar por título, autor o ISBN', exact: true });
  }

  /** From Biblioteca, opens Agregar and looks up the simulated ISBN. */
  async function lookUpFromLibrary(page) {
    await page.getByRole('button', { name: 'Agregar', exact: true }).click();
    await page.getByRole('heading', { name: 'Agregar un libro', level: 1 }).waitFor();
    await isbnField(page).fill('9789584271136');
    await isbnField(page).press('Enter');
    await page.getByRole('heading', { name: 'Lo que no tiene nombre', level: 2 }).waitFor();
  }

  function statusGroup(page) {
    return page.getByRole('radiogroup', { name: 'Estado' });
  }

  function libraryRow(page) {
    return page.getByRole('list', { name: 'Tus libros' }).getByRole('listitem');
  }

  it('saves with Tengo in SQLite (OPFS), shows the Toast, goes back and lists it; Leído; reload', async () => {
    const { context, page, errors, syncPushRequests } = await newPage(390);
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Biblioteca', level: 1 }).waitFor();
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      assert.equal(await page.evaluate(() => globalThis.crossOriginIsolated), true);

      await lookUpFromLibrary(page);
      // Not in the Biblioteca yet: Quiero is offered; the five Estados are radios.
      assert.equal(await statusGroup(page).getByRole('radio').count(), 5);
      // Once the saved Estado is known (none yet), Quiero is chosen.
      await statusGroup(page).locator('[aria-checked="true"]', { hasText: 'Quiero' }).waitFor();
      await statusGroup(page).getByRole('radio', { name: 'Tengo' }).click();
      assert.equal(await statusGroup(page).getByRole('radio', { name: 'Tengo' }).getAttribute('aria-checked'), 'true');
      assert.equal(await statusGroup(page).getByRole('radio', { name: 'Quiero' }).getAttribute('aria-checked'), 'false');
      await page.getByRole('button', { name: 'Guardar' }).click();

      // Back to the tab it came from, with the Toast announced as a status.
      await waitForPath(page, '/biblioteca');
      await page.getByRole('status').filter({ hasText: 'Guardado en Tengo.' }).waitFor();
      const row = libraryRow(page);
      await row.filter({ hasText: 'Lo que no tiene nombre' }).waitFor();
      assert.equal(await row.count(), 1);
      await row.getByText('Piedad Bonnett · 2013').waitFor();
      await row.getByText('Tengo', { exact: true }).waitFor();
      assert.equal(await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).count(), 0);

      // Historia 2.4: the outbox goes up by itself to sync_push, with the Reader's token.
      await waitFor(() => syncPushRequests.length >= 1);
      const [first] = syncPushRequests;
      assert.equal(first.authorization, 'Bearer smoke-access-token');
      // Historia 3.1 raised the protocol to 2 (Prestado), Historia 3.2 to 3 (Listas).
      assert.equal(first.body.p_schema_version, 3);
      assert.equal(first.body.p_entries.length, 1);
      const created = first.body.p_entries[0];
      assert.equal(created.seq, 1);
      assert.equal(created.table, 'user_books');
      assert.equal(created.op, 'upsert');
      assert.deepEqual(
        { book_id: created.columns.book_id, status: created.columns.status },
        { book_id: CATALOG_BOOK.id, status: 'own' },
      );
      assert.deepEqual(Object.keys(created.field_clock).sort(), ['book_id', 'created_at', 'status', 'user_id']);

      // Already saved: the Selector shows Tengo; Leído changes only the Estado.
      await lookUpFromLibrary(page);
      await page.getByText('Ya está en tu Biblioteca, en Tengo.').waitFor();
      assert.equal(await statusGroup(page).getByRole('radio', { name: 'Tengo' }).getAttribute('aria-checked'), 'true');
      // Without connection the change is saved all the same (SQLite + outbox).
      await context.setOffline(true);
      // Arrows move the choice (Tengo → Leyendo → Leído).
      await statusGroup(page).getByRole('radio', { name: 'Tengo' }).focus();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      assert.equal(await statusGroup(page).getByRole('radio', { name: 'Leído' }).getAttribute('aria-checked'), 'true');
      assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Leído');
      await page.getByRole('button', { name: 'Guardar' }).click();
      await waitForPath(page, '/biblioteca');
      await page.getByRole('status').filter({ hasText: 'Guardado en Leído.' }).waitFor();
      await libraryRow(page).getByText('Leído', { exact: true }).waitFor();
      assert.equal(await libraryRow(page).count(), 1);
      // Offline the change waits in the outbox; back online, it goes up (only the Estado).
      const pushedBefore = syncPushRequests.length;
      await context.setOffline(false);
      await waitFor(() =>
        syncPushRequests.slice(pushedBefore).some((request) =>
          request.body.p_entries.some((entry) => entry.columns.status === 'read'),
        ),
      );
      const changed = syncPushRequests.at(-1).body.p_entries.at(-1);
      assert.deepEqual(changed.columns, { status: 'read' });
      assert.equal(changed.seq, 2);

      // Kept on the device: after a reload the Libro is still there, read from SQLite.
      await page.reload();
      await page.getByRole('heading', { name: 'Biblioteca', level: 1 }).waitFor();
      await libraryRow(page).filter({ hasText: 'Lo que no tiene nombre' }).waitFor();
      await libraryRow(page).getByText('Leído', { exact: true }).waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('online only (no isolation headers): saves through sync_push and lists the Biblioteca from the server', async () => {
    const { context, page, errors, syncPushRequests, userBooksRequests } = await newPage(390);
    try {
      await seedSession(page);
      await page.goto(`${plainUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Biblioteca', level: 1 }).waitFor();
      assert.equal(await page.evaluate(() => globalThis.crossOriginIsolated), false);
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      assert.ok(userBooksRequests.length > 0);

      await lookUpFromLibrary(page);
      await statusGroup(page).locator('[aria-checked="true"]', { hasText: 'Quiero' }).waitFor();
      await statusGroup(page).getByRole('radio', { name: 'Tengo' }).click();
      const save = page.getByRole('button', { name: 'Guardar' });
      assert.notEqual(await save.getAttribute('aria-disabled'), 'true');
      await save.click();

      await waitForPath(page, '/biblioteca');
      await page.getByRole('status').filter({ hasText: 'Guardado en Tengo.' }).waitFor();
      // One sync_push with the same entry the phone's outbox would send.
      assert.equal(syncPushRequests.length, 1);
      const [entry] = syncPushRequests[0].body.p_entries;
      assert.equal(entry.seq, 1);
      assert.equal(entry.op, 'upsert');
      assert.equal(entry.columns.status, 'own');
      assert.equal(entry.columns.book_id, CATALOG_BOOK.id);
      // The Biblioteca is read back from the server, with its Libro.
      const row = libraryRow(page);
      await row.filter({ hasText: 'Lo que no tiene nombre' }).waitFor();
      await row.getByText('Piedad Bonnett · 2013').waitFor();
      await row.getByText('Tengo', { exact: true }).waitFor();
      assert.deepEqual(await opfsEntries(page), []);

      // Without connection nothing can be saved: «Guardar» is disabled with the reason.
      await lookUpFromLibrary(page);
      await page.getByText('Ya está en tu Biblioteca, en Tengo.').waitFor();
      await context.setOffline(true);
      const reason = 'Sin conexión: no puedes guardar cambios ahora.';
      // By role: the Biblioteca under Agregar is inert (aria-hidden), so only Agregar's notice counts.
      const notice = page.getByRole('status').filter({ hasText: reason });
      await notice.waitFor();
      const offlineSave = page.getByRole('button', { name: 'Guardar' });
      assert.equal(await offlineSave.getAttribute('aria-disabled'), 'true');
      const describedBy = await offlineSave.getAttribute('aria-describedby');
      assert.ok(describedBy);
      assert.equal(await page.locator(`[id="${describedBy}"]`).textContent(), reason);
      await offlineSave.click({ force: true });
      assert.equal(new URL(page.url()).pathname, '/agregar');
      assert.equal(syncPushRequests.length, 1);
      await context.setOffline(false);
      await notice.waitFor({ state: 'detached' });
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('online only: an error from sync_push shows the notice with Reintentar, which saves', async () => {
    const { context, page, auth, syncPushRequests } = await newPage(390, { syncPush: 'offline' });
    try {
      await seedSession(page);
      await page.goto(`${plainUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      await lookUpFromLibrary(page);
      await statusGroup(page).locator('[aria-checked="true"]', { hasText: 'Quiero' }).waitFor();
      await page.getByRole('button', { name: 'Guardar' }).click();
      await page.getByText(NETWORK_MESSAGE).waitFor();
      assert.equal(new URL(page.url()).pathname, '/agregar');
      auth.syncPush = 'ok';
      await page.getByRole('button', { name: 'Reintentar' }).click();
      await waitForPath(page, '/biblioteca');
      await page.getByRole('status').filter({ hasText: 'Guardado en Quiero.' }).waitFor();
      assert.equal(syncPushRequests.length, 2);
    } finally {
      await context.close();
    }
  });
});

describe('Subir mis cambios al servidor (Historia 2.4, Supabase simulated)', () => {
  function isbnField(page) {
    return page.getByRole('textbox', { name: 'Buscar por título, autor o ISBN', exact: true });
  }

  async function saveFromAgregar(page) {
    await page.getByRole('button', { name: 'Agregar', exact: true }).click();
    await isbnField(page).fill('9789584271136');
    await isbnField(page).press('Enter');
    await page.getByRole('heading', { name: 'Lo que no tiene nombre', level: 2 }).waitFor();
    await page
      .getByRole('radiogroup', { name: 'Estado' })
      .locator('[aria-checked="true"]', { hasText: 'Quiero' })
      .waitFor();
    await page.getByRole('button', { name: 'Guardar' }).click();
  }

  it('shows the mandatory update screen when sync_push answers app_outdated (OPFS)', async () => {
    const { context, page, errors, syncPushRequests } = await newPage(390, { syncPush: 'app_outdated' });
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      await saveFromAgregar(page);
      await page.getByRole('heading', { name: 'Actualiza Readi', level: 1 }).waitFor();
      assert.ok(syncPushRequests.length >= 1);
      // Nothing else is reachable: no navigation.
      assert.equal(await mainNavigation(page).count(), 0);
      await page.getByRole('button', { name: 'Recargar' }).waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('shows the mandatory update screen when app_config asks for a newer version (online only)', async () => {
    // Newer than this app's protocol (3 since Historia 3.2).
    const { context, page } = await newPage(390, { minVersion: 4 });
    try {
      await seedSession(page);
      await page.goto(`${plainUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Actualiza Readi', level: 1 }).waitFor();
      await page.getByText('Recarga la página para usar la versión más nueva.', { exact: false }).waitFor();
    } finally {
      await context.close();
    }
  });

  it('signs out and deletes the local database when sync_push answers account_deleted (OPFS)', async () => {
    const { context, page, auth, syncPushRequests } = await newPage(390, { syncPush: 'account_deleted' });
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      await saveFromAgregar(page);
      await page.getByRole('button', { name: 'Continuar con Google' }).waitFor();
      assert.ok(syncPushRequests.length >= 1);
      assert.equal(await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY), null);
      // Signing in again with that account finds an empty device: the local database was deleted
      // (with the Libro and its pending change).
      auth.syncPush = 'ok';
      await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
        SESSION_KEY,
        JSON.stringify(fakeSession('smoke-user')),
      ]);
      await page.goto(`${baseUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      assert.equal(await page.getByRole('list', { name: 'Tus libros' }).count(), 0);
    } finally {
      await context.close();
    }
  });

  it('tells the Reader in Biblioteca and Perfil when the server refused a change for good (OPFS)', async () => {
    const { context, page, auth, syncPushRequests } = await newPage(390, { syncPush: 'reject' });
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      await saveFromAgregar(page);
      const notice = 'Algunos cambios no se pudieron guardar en tu cuenta y quedaron solo en este dispositivo.';
      await page.getByText(notice).waitFor();
      assert.ok(syncPushRequests.length >= 1);
      // The Libro stays in the Biblioteca on this device.
      await page.getByRole('list', { name: 'Tus libros' }).getByRole('listitem').waitFor();
      await profileLink(page).click();
      await page.getByText(notice).waitFor();
      assert.equal(auth.serverRows.size, 0);
    } finally {
      await context.close();
    }
  });
});

describe('Ver mi Biblioteca en otro teléfono (Historia 2.5, Supabase simulated)', () => {
  const SECOND_BOOK = {
    id: '0b6f1f43-55a5-5b0c-9a52-3d0f7c2d7a11',
    isbn13: '9789587438703',
    title: 'Delirio',
    subtitle: null,
    authors: ['Laura Restrepo'],
    publisher: null,
    publishedYear: 2004,
    pageCount: null,
    coverUrl: null,
    language: 'es',
  };

  function libraryRow(page) {
    return page.getByRole('list', { name: 'Tus libros' }).getByRole('listitem');
  }

  /** A row the server already has, as another phone of the Reader uploaded it. */
  function serverRow(auth, book, status, clock) {
    auth.serverSeq += 1;
    const id = `00000000-0000-5000-8000-${String(auth.serverSeq).padStart(12, '0')}`;
    auth.serverRows.set(id, {
      id,
      user_id: auth.userId,
      book_id: book.id,
      status,
      created_at: clock.replace('Z', '+00:00'),
      client_updated_at: clock.replace('Z', '+00:00'),
      field_clock: { book_id: clock, created_at: clock, status: clock },
      server_seq: auth.serverSeq,
      deleted_at: null,
    });
    return id;
  }

  /** The tab goes to the background and comes back (the app's foreground trigger on the web). */
  async function hideAndShowTab(page) {
    await page.evaluate(async () => {
      for (const state of ['hidden', 'visible']) {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
        document.dispatchEvent(new Event('visibilitychange'));
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    });
  }

  it('a new device (OPFS) shows the Biblioteca from the server, and later remote changes on return', async () => {
    const { context, page, auth, errors, pullRequests, booksRequests } = await newPage(390, {
      serverBooks: [SECOND_BOOK],
    });
    const first = serverRow(auth, CATALOG_BOOK, 'own', '2026-12-30T10:00:00.000Z');
    serverRow(auth, SECOND_BOOK, 'want', '2026-12-30T11:00:00.000Z');
    // Another Reader's row: the download asks only for the Reader's own (user_id=eq.…).
    const foreign = serverRow(auth, SECOND_BOOK, 'read', '2026-12-30T12:00:00.000Z');
    auth.serverRows.get(foreign).user_id = 'someone-else';
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Biblioteca', level: 1 }).waitFor();
      assert.equal(await page.evaluate(() => globalThis.crossOriginIsolated), true);
      await libraryRow(page).filter({ hasText: 'Lo que no tiene nombre' }).waitFor();
      await libraryRow(page).filter({ hasText: 'Delirio' }).waitFor();
      assert.equal(await libraryRow(page).count(), 2);
      await libraryRow(page).filter({ hasText: 'Delirio' }).getByText('Laura Restrepo · 2004').waitFor();
      await libraryRow(page).filter({ hasText: 'Lo que no tiene nombre' }).getByText('Tengo', { exact: true }).waitFor();
      // Never the false empty state.
      assert.equal(await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).count(), 0);
      // Asked by server_seq from the start, and the Libros by id.
      assert.equal(new URL(pullRequests[0]).searchParams.get('server_seq'), 'gt.0');
      assert.equal(new URL(pullRequests[0]).searchParams.get('order'), 'server_seq.asc');
      assert.equal(new URL(pullRequests[0]).searchParams.get('user_id'), 'eq.smoke-user');
      assert.ok(booksRequests.length >= 1);

      // Another phone changes the Estado and removes the second Libro.
      const changed = auth.serverRows.get(first);
      changed.status = 'read';
      changed.field_clock = { ...changed.field_clock, status: '2026-12-31T09:00:00.000Z' };
      auth.serverSeq += 1;
      changed.server_seq = auth.serverSeq;
      const removed = [...auth.serverRows.values()].find((row) => row.book_id === SECOND_BOOK.id);
      removed.deleted_at = '2026-12-31T09:00:00+00:00';
      auth.serverSeq += 1;
      removed.server_seq = auth.serverSeq;

      const before = pullRequests.length;
      await hideAndShowTab(page);
      await waitFor(() => pullRequests.slice(before).some((url) => new URL(url).searchParams.get('server_seq') === 'gt.2'));
      await libraryRow(page).getByText('Leído', { exact: true }).waitFor();
      await page.waitForFunction(() => !document.body.innerText.includes('Delirio'));
      assert.equal(await libraryRow(page).count(), 1);

      // Kept on the device: a reload shows it at once from SQLite.
      await page.reload();
      await libraryRow(page).getByText('Leído', { exact: true }).waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('a new device without connection says so with Reintentar, never «Trayendo…» for ever (OPFS)', async () => {
    const { context, page, auth, errors } = await newPage(390, { pull: 'offline' });
    serverRow(auth, CATALOG_BOOK, 'own', '2026-12-30T10:00:00.000Z');
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/biblioteca`);
      // supabase-js retries a failed read a few times first: «Trayendo…» shows meanwhile.
      await page.getByText('No pudimos traer tu Biblioteca. Revisa tu conexión', { exact: false }).waitFor({ timeout: 20_000 });
      // «Agregar» stays at hand next to the notice.
      await page.getByRole('button', { name: 'Agregar un libro' }).waitFor();
      auth.pull = 'ok';
      await page.getByRole('button', { name: 'Reintentar' }).click();
      await libraryRow(page).filter({ hasText: 'Lo que no tiene nombre' }).waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
});

describe('Cerrar sesión sin perder cambios (Historia 2.6, Supabase simulated)', () => {
  function isbnField(page) {
    return page.getByRole('textbox', { name: 'Buscar por título, autor o ISBN', exact: true });
  }

  function libraryRow(page) {
    return page.getByRole('list', { name: 'Tus libros' }).getByRole('listitem');
  }

  function signOutSheet(page) {
    return page.getByRole('dialog', { name: 'Cambios sin subir' });
  }

  /** What `navigator.onLine` says, with the `online` / `offline` event (until the next load). */
  async function setBrowserOnline(page, online) {
    await page.evaluate((value) => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });
      globalThis.dispatchEvent(new Event(value ? 'online' : 'offline'));
    }, online);
  }

  async function saveFromAgregar(page) {
    await page.getByRole('button', { name: 'Agregar', exact: true }).click();
    await isbnField(page).fill('9789584271136');
    await isbnField(page).press('Enter');
    await page.getByRole('heading', { name: 'Lo que no tiene nombre', level: 2 }).waitFor();
    await page
      .getByRole('radiogroup', { name: 'Estado' })
      .locator('[aria-checked="true"]', { hasText: 'Quiero' })
      .waitFor();
    await page.getByRole('button', { name: 'Guardar' }).click();
    await libraryRow(page).waitFor();
  }

  /** Signs in again as `smoke-user` (a stored session) and opens the Biblioteca. */
  async function signInAgain(page) {
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
      SESSION_KEY,
      JSON.stringify(fakeSession('smoke-user')),
    ]);
    await page.goto(`${baseUrl}/biblioteca`);
  }

  it('with pending changes and network uploads them first, signs out and deletes the local database (OPFS)', async () => {
    const { context, page, auth, errors, syncPushRequests, pullRequests } = await newPage(390, { syncPush: 'offline' });
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      await saveFromAgregar(page);
      await waitFor(() => syncPushRequests.length >= 1);
      await profileLink(page).click();
      await page.getByText('1 cambio por subir').waitFor();

      // The server is reachable again: signing out uploads first, then leaves.
      auth.syncPush = 'ok';
      await page.getByRole('button', { name: 'Cerrar sesión' }).click();
      await page.getByRole('button', { name: 'Continuar con Google' }).waitFor();
      assert.equal(await signOutSheet(page).count(), 0);
      assert.equal(auth.serverRows.size, 1);
      assert.equal(await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY), null);

      // Back on this device: a new local database (its download starts from the beginning) and the
      // Biblioteca comes from the server.
      const before = pullRequests.length;
      await signInAgain(page);
      await libraryRow(page).filter({ hasText: 'Lo que no tiene nombre' }).waitFor();
      await waitFor(() => pullRequests.length > before);
      assert.equal(new URL(pullRequests[before]).searchParams.get('server_seq'), 'gt.0');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('offline with pending changes asks with the count; Cancelar keeps them, confirming loses them (OPFS)', async () => {
    const { context, page, auth, errors, syncPushRequests } = await newPage(390, { syncPush: 'offline' });
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      await saveFromAgregar(page);
      await waitFor(() => syncPushRequests.length >= 1);
      await profileLink(page).click();
      await page.getByText('1 cambio por subir').waitFor();

      // The browser says it is offline (the page's own files stay at hand, as from the cache).
      await setBrowserOnline(page, false);
      auth.logout = 'offline';
      await page.getByRole('button', { name: 'Cerrar sesión' }).click();
      const sheet = signOutSheet(page);
      await sheet.waitFor();
      await sheet.getByText('Tienes cambios sin subir. Si cierras sesión sin conexión, se perderán.').waitFor();
      await sheet.getByText('1 cambio por subir.').waitFor();
      assert.equal(await sheet.getAttribute('aria-modal'), 'true');
      // The focus goes to the Hoja's title.
      await page.waitForFunction(() => document.activeElement?.textContent === 'Cambios sin subir');

      // Esc and «Cancelar» touch nothing.
      await page.keyboard.press('Escape');
      await sheet.waitFor({ state: 'detached' });
      await page.getByRole('button', { name: 'Cerrar sesión' }).click();
      await sheet.getByRole('button', { name: 'Cancelar' }).click();
      await sheet.waitFor({ state: 'detached' });
      await page.getByText('1 cambio por subir').waitFor();
      assert.notEqual(await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY), null);

      await page.getByRole('button', { name: 'Cerrar sesión' }).click();
      await sheet.getByRole('button', { name: 'Cerrar sesión y perderlos' }).click();
      await page.getByRole('button', { name: 'Continuar con Google' }).waitFor();
      assert.equal(await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY), null);

      // Back online with the same account: the change was lost with the local database.
      auth.syncPush = 'ok';
      auth.logout = 'ok';
      await signInAgain(page);
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      assert.equal(auth.serverRows.size, 0);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('«Volver a entrar» after a Catálogo 401 with a pending change asks first, without uploading (OPFS)', async () => {
    const { context, page, auth, errors, syncPushRequests } = await newPage(390, { syncPush: 'offline' });
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      await saveFromAgregar(page);
      await waitFor(() => syncPushRequests.length >= 1);

      auth.catalog = 'session';
      await page.getByRole('button', { name: 'Agregar', exact: true }).click();
      await isbnField(page).fill('9789584271136');
      await isbnField(page).press('Enter');
      await page.getByText('Tu sesión venció. Vuelve a entrar para buscar libros.').waitFor();
      await page.getByRole('button', { name: 'Volver a entrar' }).click();
      const sheet = signOutSheet(page);
      await sheet
        .getByText('Tu sesión venció y hay cambios sin subir. Si vuelves a entrar ahora, se perderán.')
        .waitFor();
      await sheet.getByText('1 cambio por subir.').waitFor();
      // The session-expired text is only reached without uploading first (the session cannot upload),
      // and there is no «Reintentar subir». (A background retry of the engine may still call sync_push.)
      assert.equal(await sheet.getByRole('button', { name: 'Reintentar subir' }).count(), 0);
      await sheet.getByRole('button', { name: 'Cancelar' }).click();
      await sheet.waitFor({ state: 'detached' });
      assert.notEqual(await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY), null);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('without pending changes signs out at once and the local database keeps no rows (OPFS)', async () => {
    const { context, page, auth, errors, syncPushRequests } = await newPage(390);
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      await saveFromAgregar(page);
      await waitFor(() => auth.serverRows.size === 1);
      await profileLink(page).click();
      await page.getByRole('heading', { name: 'Perfil' }).waitFor();
      await page.waitForFunction(() => !document.body.innerText.includes('por subir'));
      const pushes = syncPushRequests.length;

      await page.getByRole('button', { name: 'Cerrar sesión' }).click();
      await page.getByRole('button', { name: 'Continuar con Google' }).waitFor();
      assert.equal(await signOutSheet(page).count(), 0);
      assert.equal(syncPushRequests.length, pushes);

      // The server forgets the row: only a local database that survived could still show it.
      auth.serverRows = new Map();
      await signInAgain(page);
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      assert.equal(await page.getByRole('list', { name: 'Tus libros' }).count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
});

describe('Filtrar mi Biblioteca y cambiar Estados (Historia 2.7, Supabase simulated)', () => {
  const SECOND_BOOK = {
    id: '0b6f1f43-55a5-5b0c-9a52-3d0f7c2d7a11',
    isbn13: '9789587438703',
    title: 'Delirio',
    subtitle: null,
    authors: ['Laura Restrepo'],
    publisher: null,
    publishedYear: 2004,
    pageCount: null,
    coverUrl: null,
    language: 'es',
  };

  function libraryRow(page) {
    return page.getByRole('list', { name: 'Tus libros' }).getByRole('listitem');
  }

  function chips(page) {
    return page.getByRole('radiogroup', { name: 'Filtrar por Estado' });
  }

  function chip(page, name) {
    return chips(page).getByRole('radio', { name, exact: true });
  }

  function statusSheet(page) {
    return page.getByRole('dialog', { name: 'Cambiar Estado' });
  }

  /** The id the app gives the Reader's row of a Libro (src/domain/ids.ts `userBookId`). */
  function userBookId(userId, bookId) {
    return uuidv5(`${userId}:${bookId}`, '5951e64e-367e-40eb-ac52-dedc480f62be');
  }

  /** A row the server already has, as another phone of the Reader uploaded it (with its real id). */
  function serverRow(auth, book, status, clock) {
    auth.serverSeq += 1;
    const id = userBookId(auth.userId, book.id);
    auth.serverRows.set(id, {
      id,
      user_id: auth.userId,
      book_id: book.id,
      status,
      created_at: clock.replace('Z', '+00:00'),
      client_updated_at: clock.replace('Z', '+00:00'),
      field_clock: { book_id: clock, created_at: clock, status: clock },
      server_seq: auth.serverSeq,
      deleted_at: null,
    });
    return id;
  }

  /** The Libro's Estado on the server, once the change went up. */
  function serverStatus(auth, book) {
    return [...auth.serverRows.values()].find((row) => row.book_id === book.id)?.status;
  }

  it('filters with counts and changes the Estado with «…», Ctrl+Z and the remembered chip (OPFS)', async () => {
    const { context, page, auth, errors, syncPushRequests } = await newPage(390, { serverBooks: [SECOND_BOOK] });
    serverRow(auth, CATALOG_BOOK, 'want', '2026-12-30T10:00:00.000Z');
    serverRow(auth, SECOND_BOOK, 'read', '2026-12-30T11:00:00.000Z');
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Biblioteca', level: 1 }).waitFor();
      assert.equal(await page.evaluate(() => globalThis.crossOriginIsolated), true);
      await libraryRow(page).filter({ hasText: 'Delirio' }).waitFor();
      assert.equal(await libraryRow(page).count(), 2);

      // «Todos» by default; a chip per Estado with its count, 0 too; «Prestados» last (Historia 3.1).
      assert.equal(await chips(page).getByRole('radio').count(), 7);
      await chip(page, 'Prestados, 0 Libros').waitFor();
      assert.equal(await chip(page, 'Todos, 2 Libros').getAttribute('aria-checked'), 'true');
      assert.equal(await chip(page, 'Quiero, 1 Libro').getAttribute('aria-checked'), 'false');
      await chip(page, 'Leído, 1 Libro').waitFor();
      await chip(page, 'Tengo, 0 Libros').waitFor();
      await chip(page, 'Abandonado, 0 Libros').waitFor();
      // Each row is read whole: title, author and Estado.
      await libraryRow(page).filter({ hasText: 'Delirio, de Laura Restrepo, Estado: Leído' }).waitFor();

      // Filtering announces the result.
      await chip(page, 'Quiero, 1 Libro').click();
      assert.equal(await chip(page, 'Quiero, 1 Libro').getAttribute('aria-checked'), 'true');
      await page.getByRole('status').filter({ hasText: '1 Libro en Quiero' }).waitFor();
      assert.equal(await libraryRow(page).count(), 1);
      await libraryRow(page).filter({ hasText: 'Lo que no tiene nombre' }).waitFor();

      // Arrows move the choice; a chip without Libros says so, with «Ver todos».
      await page.keyboard.press('ArrowRight');
      assert.equal(await chip(page, 'Tengo, 0 Libros').getAttribute('aria-checked'), 'true');
      await page.getByText('No tienes Libros en Tengo.').waitFor();
      await page.getByRole('status').filter({ hasText: '0 Libros en Tengo' }).waitFor();
      assert.equal(await page.getByRole('list', { name: 'Tus libros' }).count(), 0);
      await page.getByRole('button', { name: 'Ver todos' }).click();
      assert.equal(await chip(page, 'Todos, 2 Libros').getAttribute('aria-checked'), 'true');
      assert.equal(await libraryRow(page).count(), 2);

      // «…» opens the Hoja de Estado: buttons, the current one pressed; arrows move only the focus.
      await chip(page, 'Quiero, 1 Libro').click();
      const more = page.getByRole('button', { name: 'Cambiar Estado de Lo que no tiene nombre' });
      await more.click();
      const sheet = statusSheet(page);
      await sheet.waitFor();
      assert.equal(await sheet.getByRole('radio').count(), 0);
      assert.equal(await sheet.getByRole('button', { name: 'Quiero', exact: true }).getAttribute('aria-pressed'), 'true');
      assert.equal(await sheet.getByRole('button', { name: 'Leyendo', exact: true }).getAttribute('aria-pressed'), 'false');
      await sheet.getByRole('button', { name: 'Quiero', exact: true }).focus();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Leyendo');
      assert.equal(await sheet.getByRole('button', { name: 'Quiero', exact: true }).getAttribute('aria-pressed'), 'true');
      // Enter chooses: saved at once, the Hoja closes, the Toast offers «Deshacer».
      await page.keyboard.press('Enter');
      await sheet.waitFor({ state: 'detached' });
      // The shortcut is said with the action.
      await page.getByRole('status').filter({ hasText: 'Guardado en Leyendo. Deshacer disponible, Ctrl+Z.' }).waitFor();
      await page.getByRole('button', { name: 'Deshacer' }).waitFor();
      // It left «Quiero»: the list is empty for that chip, and the counts moved.
      await page.getByText('No tienes Libros en Quiero.').waitFor();
      await chip(page, 'Quiero, 0 Libros').waitFor();
      // The focus, on a row that is gone, goes back to the chosen chip.
      await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Quiero, 0 Libros');
      await chip(page, 'Leyendo, 1 Libro').waitFor();
      await waitFor(() => serverStatus(auth, CATALOG_BOOK) === 'reading');

      // Ctrl+Z undoes while the Toast is there: another write with the previous Estado.
      await page.keyboard.press('Control+z');
      await libraryRow(page).filter({ hasText: 'Lo que no tiene nombre' }).waitFor();
      await chip(page, 'Quiero, 1 Libro').waitFor();
      await page.getByRole('status').filter({ hasText: 'Guardado en Quiero.' }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Deshacer' }).count(), 0);
      await waitFor(() => serverStatus(auth, CATALOG_BOOK) === 'want');
      const statuses = syncPushRequests.flatMap((request) => request.body.p_entries.map((entry) => entry.columns.status));
      assert.deepEqual(statuses, ['reading', 'want']);

      // Without connection it works the same (SQLite + outbox).
      await context.setOffline(true);
      await more.click();
      await statusSheet(page).getByRole('button', { name: 'Tengo', exact: true }).click();
      await page.getByRole('status').filter({ hasText: 'Guardado en Tengo.' }).waitFor();
      await chip(page, 'Tengo, 1 Libro').waitFor();
      await context.setOffline(false);
      await waitFor(() => serverStatus(auth, CATALOG_BOOK) === 'own');

      // The chip is remembered when coming back to the tab.
      await chip(page, 'Leído, 1 Libro').click();
      await page.getByRole('link', { name: 'Perfil' }).click();
      await page.getByRole('heading', { name: 'Perfil' }).waitFor();
      await page.getByRole('link', { name: 'Biblioteca' }).click();
      await page.getByRole('heading', { name: 'Biblioteca', level: 1 }).waitFor();
      assert.equal(await chip(page, 'Leído, 1 Libro').getAttribute('aria-checked'), 'true');
      assert.equal(await libraryRow(page).count(), 1);
      await libraryRow(page).filter({ hasText: 'Delirio' }).waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('online only: changes the Estado through sync_push, «Deshacer» writes it back; offline it is disabled', async () => {
    const { context, page, auth, errors, syncPushRequests } = await newPage(390, { serverBooks: [SECOND_BOOK] });
    serverRow(auth, CATALOG_BOOK, 'want', '2026-12-30T10:00:00.000Z');
    serverRow(auth, SECOND_BOOK, 'read', '2026-12-30T11:00:00.000Z');
    try {
      await seedSession(page);
      await page.goto(`${plainUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Biblioteca', level: 1 }).waitFor();
      assert.equal(await page.evaluate(() => globalThis.crossOriginIsolated), false);
      await libraryRow(page).filter({ hasText: 'Delirio' }).waitFor();
      await chip(page, 'Quiero, 1 Libro').waitFor();

      await page.getByRole('button', { name: 'Cambiar Estado de Delirio' }).click();
      await statusSheet(page).getByRole('button', { name: 'Abandonado', exact: true }).click();
      // A quick pick closes the Hoja at once, and the focus goes back to «…».
      await statusSheet(page).waitFor({ state: 'detached' });
      await page.getByRole('status').filter({ hasText: 'Guardado en Abandonado.' }).waitFor();
      await chip(page, 'Abandonado, 1 Libro').waitFor();
      await chip(page, 'Leído, 0 Libros').waitFor();
      assert.equal(serverStatus(auth, SECOND_BOOK), 'abandoned');

      await page.getByRole('button', { name: 'Deshacer' }).click();
      await chip(page, 'Leído, 1 Libro').waitFor();
      await libraryRow(page).filter({ hasText: 'Delirio, de Laura Restrepo, Estado: Leído' }).waitFor();
      assert.equal(serverStatus(auth, SECOND_BOOK), 'read');
      assert.deepEqual(
        syncPushRequests.map((request) => request.body.p_entries[0].columns),
        [{ status: 'abandoned' }, { status: 'read' }],
      );
      assert.deepEqual(await opfsEntries(page), []);

      // Without connection nothing can be saved: «…» is disabled with the reason.
      await context.setOffline(true);
      const reason = 'Sin conexión: no puedes guardar cambios ahora.';
      await page.getByText(reason).first().waitFor();
      const more = page.getByRole('button', { name: 'Cambiar Estado de Delirio' });
      assert.equal(await more.getAttribute('aria-disabled'), 'true');
      const describedBy = await more.getAttribute('aria-describedby');
      assert.ok(describedBy);
      assert.equal(await page.locator(`[id="${describedBy}"]`).textContent(), reason);
      // Still a Tab stop, so the reason can be read; pressing it opens nothing.
      await more.focus();
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Cambiar Estado de Delirio');
      await more.click({ force: true });
      assert.equal(await statusSheet(page).count(), 0);
      await context.setOffline(false);
      await page.getByText(reason).first().waitFor({ state: 'detached' });
      assert.equal(syncPushRequests.length, 2);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
});

describe('Ficha del libro (Historia 2.8, Supabase simulated)', () => {
  const TITLE = 'Lo que no tiene nombre';

  function userBookId(userId, bookId) {
    return uuidv5(`${userId}:${bookId}`, '5951e64e-367e-40eb-ac52-dedc480f62be');
  }

  /** A row the server already has, as another phone of the Reader uploaded it. */
  function serverRow(auth, book, status, clock) {
    auth.serverSeq += 1;
    const id = userBookId(auth.userId, book.id);
    auth.serverRows.set(id, {
      id,
      user_id: auth.userId,
      book_id: book.id,
      status,
      created_at: clock.replace('Z', '+00:00'),
      client_updated_at: clock.replace('Z', '+00:00'),
      field_clock: { book_id: clock, created_at: clock, status: clock },
      server_seq: auth.serverSeq,
      deleted_at: null,
    });
    return id;
  }

  function serverRowOf(auth) {
    return auth.serverRows.get(userBookId(auth.userId, CATALOG_BOOK.id));
  }

  function pushedEntries(syncPushRequests) {
    return syncPushRequests.flatMap((request) => request.body.p_entries);
  }

  function libraryRow(page) {
    return page.getByRole('list', { name: 'Tus libros' }).getByRole('listitem');
  }

  function statusButton(page, status) {
    return page.getByRole('button', { name: `Estado: ${status}. Cambiar Estado` });
  }

  /** The bottom bar (390) or the side rail (1280) stays on the Ficha, with Biblioteca marked. */
  async function expectNavigation(page, wide) {
    const nav = mainNavigation(page);
    await nav.waitFor();
    const navBox = await box(nav);
    if (wide) {
      assert.equal(navBox.x, 0);
      assert.equal(Math.round(navBox.width), 240);
    } else {
      assert.ok(navBox.y > 700, `bottom bar at y=${navBox.y}`);
    }
    assert.equal(await nav.getByRole('link', { name: 'Biblioteca' }).getAttribute('aria-current'), 'page');
  }

  /** The Ficha's data: title as heading level 1 and each fact with its value. */
  async function expectFicha(page) {
    await page.getByRole('heading', { name: TITLE, level: 1 }).waitFor();
    const facts = page.getByRole('list', { name: 'Datos del Libro' });
    for (const [label, value] of [
      ['Editorial', 'Alfaguara'],
      ['Año', '2013'],
      ['Páginas', '136'],
      ['ISBN', '978-9584271136'],
    ]) {
      await facts.getByRole('listitem').filter({ hasText: label }).getByText(value, { exact: true }).waitFor();
    }
    // The text cover (hidden from screen readers) names the author too; the line is the last one.
    await page.getByText('Piedad Bonnett', { exact: true }).last().waitFor();
  }

  it('opens from a Fila, changes the Estado, removes with confirmation, and a direct link adds it back (OPFS)', async () => {
    const { context, page, auth, errors, syncPushRequests } = await newPage(390);
    serverRow(auth, CATALOG_BOOK, 'want', '2026-12-30T10:00:00.000Z');
    const rowId = userBookId(auth.userId, CATALOG_BOOK.id);
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Biblioteca', level: 1 }).waitFor();
      assert.equal(await page.evaluate(() => globalThis.crossOriginIsolated), true);

      // Touching the row (a link to its Ficha), not its «…».
      const link = page.getByRole('link', { name: `${TITLE}, de Piedad Bonnett, Estado: Quiero` });
      assert.equal(new URL(await link.getAttribute('href'), baseUrl).pathname, `/libro/${CATALOG_BOOK.id}`);
      await link.click();
      await waitForPath(page, `/libro/${CATALOG_BOOK.id}`);
      await expectFicha(page);
      assert.equal(await page.title(), `${TITLE} · Readi`);
      // One column on a phone: no aside; the bottom bar stays.
      assert.equal(await page.getByTestId('ficha-aside').count(), 0);
      await expectNavigation(page, false);
      // «Volver» goes to the Biblioteca.
      await page.getByRole('button', { name: 'Volver', exact: true }).click();
      await waitForPath(page, '/biblioteca');
      await link.click();
      await waitForPath(page, `/libro/${CATALOG_BOOK.id}`);
      await expectFicha(page);

      // The Chip de Estado opens the same Hoja as the Biblioteca, with «Deshacer».
      await statusButton(page, 'Quiero').click();
      const sheet = page.getByRole('dialog', { name: 'Cambiar Estado' });
      await sheet.getByRole('button', { name: 'Leído', exact: true }).click();
      await sheet.waitFor({ state: 'detached' });
      await page.getByRole('status').filter({ hasText: 'Guardado en Leído.' }).waitFor();
      await statusButton(page, 'Leído').waitFor();
      await waitFor(() => serverRowOf(auth)?.status === 'read');
      await page.getByRole('button', { name: 'Deshacer' }).click();
      await statusButton(page, 'Quiero').waitFor();
      await waitFor(() => serverRowOf(auth)?.status === 'want');

      // «…» → «Quitar de mi Biblioteca» asks first; «Cancelar» changes nothing.
      const more = page.getByRole('button', { name: `Más opciones de ${TITLE}` });
      await more.click();
      const menu = page.getByRole('dialog', { name: TITLE });
      await menu.getByRole('button', { name: 'Quitar de mi Biblioteca' }).click();
      const confirm = page.getByRole('dialog', { name: '¿Quitar este Libro?' });
      await confirm
        .getByText(`Se quitará "${TITLE}" de tu Biblioteca. Puedes volver a agregarlo cuando quieras.`)
        .waitFor();
      assert.equal(await menu.count(), 0);
      await confirm.getByRole('button', { name: 'Cancelar' }).click();
      await confirm.waitFor({ state: 'detached' });
      await expectFicha(page);
      assert.equal(pushedEntries(syncPushRequests).filter((entry) => entry.op === 'delete').length, 0);

      // Confirming removes it (op delete, deleted_at) and goes back to the Biblioteca with a Toast.
      await more.click();
      await page.getByRole('dialog', { name: TITLE }).getByRole('button', { name: 'Quitar de mi Biblioteca' }).click();
      await page.getByRole('dialog', { name: '¿Quitar este Libro?' }).getByRole('button', { name: 'Quitar de mi Biblioteca' }).click();
      await waitForPath(page, '/biblioteca');
      await page.getByRole('status').filter({ hasText: 'Quitado de tu Biblioteca.' }).waitFor();
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      await waitFor(() => typeof serverRowOf(auth)?.deleted_at === 'string');
      const removal = pushedEntries(syncPushRequests).find((entry) => entry.op === 'delete');
      assert.equal(removal.row_id, rowId);
      assert.deepEqual(Object.keys(removal.columns), ['deleted_at']);

      // «Deshacer» on the Toast saves it again with its Estado: a restore of the same row.
      await page.getByRole('button', { name: 'Deshacer' }).click();
      await libraryRow(page).filter({ hasText: `${TITLE}, de Piedad Bonnett, Estado: Quiero` }).waitFor();
      await waitFor(() => serverRowOf(auth)?.deleted_at === null);
      const undone = pushedEntries(syncPushRequests).filter((entry) => entry.op === 'restore').at(-1);
      assert.equal(undone.row_id, rowId);
      // A restore never brings an old Prestado back (Historia 3.1): both columns null.
      assert.deepEqual(undone.columns, { status: 'want', deleted_at: null, loaned_to: null, loaned_since: null });

      // Removed again, for the direct link below.
      await link.click();
      await waitForPath(page, `/libro/${CATALOG_BOOK.id}`);
      await more.click();
      await page.getByRole('dialog', { name: TITLE }).getByRole('button', { name: 'Quitar de mi Biblioteca' }).click();
      await page.getByRole('dialog', { name: '¿Quitar este Libro?' }).getByRole('button', { name: 'Quitar de mi Biblioteca' }).click();
      await waitForPath(page, '/biblioteca');
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      await waitFor(() => typeof serverRowOf(auth)?.deleted_at === 'string');

      // A direct link to the removed Libro: the Catálogo's data and «Agregar a mi Biblioteca».
      await page.goto(`${baseUrl}/libro/${CATALOG_BOOK.id}`);
      await expectFicha(page);
      await page.getByText('Este Libro no está en tu Biblioteca.').waitFor();
      assert.equal(await page.getByRole('button', { name: `Más opciones de ${TITLE}` }).count(), 0);
      await page.getByRole('button', { name: 'Agregar a mi Biblioteca' }).click();
      await page.getByRole('heading', { name: 'Agregar un libro', level: 1 }).waitFor();
      await page.getByRole('heading', { name: TITLE, level: 2 }).waitFor();
      await page.getByRole('button', { name: 'Guardar' }).click();
      // Back on the Ficha, in the Biblioteca again: the same row, restored.
      await waitForPath(page, `/libro/${CATALOG_BOOK.id}`);
      await page.getByRole('status').filter({ hasText: 'Guardado en Quiero.' }).waitFor();
      await statusButton(page, 'Quiero').waitFor();
      await waitFor(() => serverRowOf(auth)?.deleted_at === null);
      const restore = pushedEntries(syncPushRequests).filter((entry) => entry.op === 'restore').at(-1);
      assert.equal(restore.row_id, rowId);
      assert.deepEqual(restore.columns, { status: 'want', deleted_at: null, loaned_to: null, loaned_since: null });
      assert.equal(auth.serverRows.size, 1);

      // Agregar with a Libro already in the Biblioteca: says so, with a link to its Ficha.
      await page.goto(`${baseUrl}/agregar?libro=${CATALOG_BOOK.id}`);
      await page.getByText('Ya está en tu Biblioteca, en Quiero.').waitFor();
      assert.equal(await page.getByRole('button', { name: 'Guardar' }).count(), 0);
      await page.getByRole('link', { name: 'Ver su Ficha' }).click();
      await waitForPath(page, `/libro/${CATALOG_BOOK.id}`);
      await statusButton(page, 'Quiero').waitFor();

      // An address that is not a Libro id: «No encontramos este Libro.» without asking anything.
      await page.goto(`${baseUrl}/libro/no-es-un-libro`);
      await page.getByRole('heading', { name: 'No encontramos este Libro.', level: 1 }).waitFor();

      // A Libro the device does not know: «No encontramos este Libro.» with «Volver».
      await page.goto(`${baseUrl}/libro/00000000-0000-5000-8000-000000000000`);
      await page.getByRole('heading', { name: 'No encontramos este Libro.', level: 1 }).waitFor();
      await page.getByRole('button', { name: 'Volver' }).first().waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('online only at 1280 px: two columns, anchored menu, remove through sync_push, re-add by ISBN restores; offline disables', async () => {
    const { context, page, auth, errors, syncPushRequests } = await newPage(1280);
    serverRow(auth, CATALOG_BOOK, 'own', '2026-12-30T10:00:00.000Z');
    const rowId = userBookId(auth.userId, CATALOG_BOOK.id);
    try {
      await seedSession(page);
      await page.goto(`${plainUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Biblioteca', level: 1 }).waitFor();
      assert.equal(await page.evaluate(() => globalThis.crossOriginIsolated), false);
      await page.getByRole('link', { name: `${TITLE}, de Piedad Bonnett, Estado: Tengo` }).click();
      await waitForPath(page, `/libro/${CATALOG_BOOK.id}`);
      await expectFicha(page);
      await expectNavigation(page, true);

      // Two columns: Portada and Estado on the left (320), the data on the right.
      const aside = await box(page.getByTestId('ficha-aside'));
      const main = await box(page.getByTestId('ficha-main'));
      assert.equal(Math.round(aside.width), 320);
      assert.ok(main.x >= aside.x + aside.width, 'the data go right of the aside');
      assert.ok(main.width <= 600);
      const chip = await box(statusButton(page, 'Tengo'));
      assert.ok(chip.x < main.x, 'the Estado is in the left column');
      const heading = await box(page.getByRole('heading', { name: TITLE, level: 1 }));
      assert.ok(heading.x >= main.x);

      await statusButton(page, 'Tengo').click();
      await page.getByRole('dialog', { name: 'Cambiar Estado' }).getByRole('button', { name: 'Leyendo', exact: true }).click();
      await statusButton(page, 'Leyendo').waitFor();
      assert.equal(serverRowOf(auth).status, 'reading');

      // The menu is anchored under «…» on wide screens.
      await page.getByRole('button', { name: `Más opciones de ${TITLE}` }).click();
      const menu = page.getByRole('menu', { name: `Más opciones de ${TITLE}` });
      await menu.waitFor();
      assert.equal(await page.getByRole('dialog', { name: TITLE }).count(), 0);
      // Esc closes it.
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'detached' });
      // Esc gave the focus back to «…».
      assert.equal(
        await page.evaluate(() => document.activeElement?.getAttribute('aria-label')),
        `Más opciones de ${TITLE}`,
      );
      // The removal fails once (no network): the Ficha stays, says so, and «Reintentar» removes it.
      auth.syncPush = 'offline';
      await page.getByRole('button', { name: `Más opciones de ${TITLE}` }).click();
      await page.getByRole('menuitem', { name: 'Quitar de mi Biblioteca' }).click();
      await page.getByRole('dialog', { name: '¿Quitar este Libro?' }).getByRole('button', { name: 'Quitar de mi Biblioteca' }).click();
      await page.getByText('No hay conexión', { exact: false }).filter({ visible: true }).first().waitFor();
      assert.equal(new URL(page.url()).pathname, `/libro/${CATALOG_BOOK.id}`);
      assert.equal(await page.getByRole('status').filter({ hasText: 'Quitado de tu Biblioteca.' }).count(), 0);
      assert.equal(serverRowOf(auth).deleted_at, null);
      auth.syncPush = 'ok';
      await page.getByRole('button', { name: 'Reintentar' }).click();
      await waitForPath(page, '/biblioteca');
      await page.getByRole('status').filter({ hasText: 'Quitado de tu Biblioteca.' }).waitFor();
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      const removal = pushedEntries(syncPushRequests).at(-1);
      assert.equal(removal.op, 'delete');
      assert.equal(removal.row_id, rowId);
      assert.equal(typeof serverRowOf(auth).deleted_at, 'string');

      // Adding it again from Agregar with the same ISBN: op restore on the same id.
      await page.getByRole('button', { name: 'Agregar', exact: true }).click();
      const isbn = page.getByRole('textbox', { name: 'Buscar por título, autor o ISBN', exact: true });
      await isbn.fill('9789584271136');
      await isbn.press('Enter');
      await page.getByRole('heading', { name: TITLE, level: 2 }).waitFor();
      await page.getByRole('button', { name: 'Guardar' }).click();
      await waitForPath(page, '/biblioteca');
      await libraryRow(page).filter({ hasText: TITLE }).waitFor();
      const restore = pushedEntries(syncPushRequests).at(-1);
      assert.equal(restore.op, 'restore');
      assert.equal(restore.row_id, rowId);
      assert.deepEqual(restore.columns, { status: 'want', deleted_at: null, loaned_to: null, loaned_since: null });
      assert.equal(auth.serverRows.size, 1);
      assert.deepEqual(await opfsEntries(page), []);

      // Without connection: the Estado and «Quitar» are disabled with the reason.
      await page.getByRole('link', { name: `${TITLE}, de Piedad Bonnett, Estado: Quiero` }).click();
      await expectFicha(page);
      const pushes = syncPushRequests.length;
      await context.setOffline(true);
      const reason = 'Sin conexión: no puedes guardar cambios ahora.';
      // The Biblioteca under the Ficha keeps its own (hidden) notice: the Ficha's is the visible one.
      await page.getByText(reason).filter({ visible: true }).first().waitFor();
      const chipButton = statusButton(page, 'Quiero');
      assert.equal(await chipButton.getAttribute('aria-disabled'), 'true');
      const describedBy = await chipButton.getAttribute('aria-describedby');
      assert.equal(await page.locator(`[id="${describedBy}"]`).textContent(), reason);
      await chipButton.click({ force: true });
      assert.equal(await page.getByRole('dialog', { name: 'Cambiar Estado' }).count(), 0);
      await page.getByRole('button', { name: `Más opciones de ${TITLE}` }).click();
      const remove = page.getByRole('menuitem', { name: 'Quitar de mi Biblioteca' });
      assert.equal(await remove.getAttribute('aria-disabled'), 'true');
      await remove.click({ force: true });
      assert.equal(await page.getByRole('dialog', { name: '¿Quitar este Libro?' }).count(), 0);
      await page.keyboard.press('Escape');
      await context.setOffline(false);
      assert.equal(syncPushRequests.length, pushes);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
});

describe('Crear un Libro a mano (Historia 2.9, Supabase simulated)', () => {
  const ISBN = '978-628-7641-01-3';
  const BOOK_ID = uuidv5('9786287641013', '357b2334-a904-4d04-bd3e-5ed82ba0aa83');
  const TITLE = 'Cartas a un joven';
  const PENDING = 'Solo tú ves este Libro hasta que lo revisemos.';
  const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  function libraryRow(page) {
    return page.getByRole('list', { name: 'Tus libros' }).getByRole('listitem');
  }

  function field(page, name) {
    return page.getByRole('textbox', { name, exact: true });
  }

  async function openAgregar(page) {
    await page.getByRole('button', { name: 'Agregar', exact: true }).click();
    await page.getByRole('heading', { name: 'Agregar un libro', level: 1 }).waitFor();
  }

  /** Agregar → an ISBN no source knows → «Crearlo a mano». */
  async function createFromNotFound(page) {
    await openAgregar(page);
    await field(page, 'Buscar por título, autor o ISBN').fill(ISBN);
    await field(page, 'Buscar por título, autor o ISBN').press('Enter');
    await page.getByText('No encontramos este ISBN. ¿Lo creas tú? Ya llenamos el número.').waitFor();
    await page.getByRole('button', { name: 'Crearlo a mano' }).click();
    await page.getByRole('heading', { name: 'Crear Libro', level: 2 }).waitFor();
  }

  async function fillRequired(page) {
    await field(page, 'Título (obligatorio)').fill(TITLE);
    await field(page, 'Autores (obligatorio)').fill('Ana Pérez');
  }

  it('from «No encontramos este ISBN»: checks the fields, saves at once, uploads in order and the Ficha says it is pending (OPFS)', async () => {
    const { context, page, errors, bookSubmitRequests, syncPushRequests, writeLog } = await newPage(390, {
      catalog: 'not_found',
    });
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      assert.equal(await page.evaluate(() => globalThis.crossOriginIsolated), true);

      await createFromNotFound(page);
      // The ISBN comes filled in (normalized); every field has its visible label.
      assert.equal(await field(page, 'ISBN').inputValue(), '9786287641013');
      for (const label of ['Título (obligatorio)', 'Autores (obligatorio)', 'Editorial', 'Páginas']) {
        await page.getByText(label, { exact: true }).waitFor();
      }

      // Sending without the required fields says so in each field; nothing is saved.
      await page.getByRole('button', { name: 'Guardar' }).click();
      await page.getByText('Escribe el título del libro.').waitFor();
      await page.getByText('Escribe el autor del libro.').waitFor();
      assert.equal(await field(page, 'Título (obligatorio)').getAttribute('aria-invalid'), 'true');

      // A wrong ISBN is said on leaving the field, and Guardar does not save it.
      await fillRequired(page);
      await field(page, 'ISBN').fill('978-628-7641-01-0');
      await field(page, 'Páginas').focus();
      const invalidIsbn = 'Este ISBN no es válido. Revisa que tenga 10 o 13 dígitos, como aparece en la contraportada.';
      await page.getByText(invalidIsbn).waitFor();
      await page.getByRole('button', { name: 'Guardar' }).click();
      assert.equal(new URL(page.url()).pathname, '/agregar');

      await field(page, 'ISBN').fill(ISBN);
      await field(page, 'Páginas').fill('210');
      await page.getByRole('radiogroup', { name: 'Estado' }).getByRole('radio', { name: 'Tengo' }).click();
      await page.getByRole('button', { name: 'Guardar' }).click();

      // In the Biblioteca at once, read from SQLite.
      await waitForPath(page, '/biblioteca');
      await page.getByRole('status').filter({ hasText: 'Guardado en Tengo.' }).waitFor();
      await libraryRow(page).filter({ hasText: TITLE }).waitFor();
      await libraryRow(page).getByText('Tengo', { exact: true }).waitFor();

      // The outbox goes up by itself: book-submit first, then sync_push with its user_books row.
      await waitFor(() => writeLog.includes('sync_push'));
      assert.deepEqual(writeLog.slice(0, 2), [`book-submit:${BOOK_ID}`, 'sync_push']);
      assert.deepEqual(bookSubmitRequests[0].body, {
        id: BOOK_ID,
        isbn: '9786287641013',
        title: TITLE,
        authors: ['Ana Pérez'],
        publisher: null,
        pageCount: 210,
        hasCover: false,
      });
      assert.equal(bookSubmitRequests[0].authorization, 'Bearer smoke-access-token');
      const entry = syncPushRequests[0].body.p_entries[0];
      assert.deepEqual([entry.table, entry.columns.book_id, entry.columns.status], ['user_books', BOOK_ID, 'own']);

      // Its Ficha tells the creator it is pending.
      await page.getByRole('link', { name: new RegExp(`^${TITLE}, de Ana Pérez`) }).click();
      await waitForPath(page, `/libro/${BOOK_ID}`);
      await page.getByRole('heading', { name: TITLE, level: 1 }).waitFor();
      await page.getByText(PENDING).waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('without connection and without ISBN: saved on the device, no photo in the browser, uploaded in order when the network is back (OPFS)', async () => {
    const { context, page, errors, bookSubmitRequests, syncPushRequests, writeLog } = await newPage(390);
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      // Agregar's code is loaded with the connection (the static site loads each route on demand).
      await openAgregar(page);
      await context.setOffline(true);
      await page.getByRole('button', { name: 'Crear a mano' }).click();
      await page.getByRole('heading', { name: 'Crear Libro', level: 2 }).waitFor();
      assert.equal(await field(page, 'ISBN').inputValue(), '');
      // No photo without connection in a browser, with the reason.
      const photo = page.getByRole('button', { name: 'Elegir foto' });
      assert.equal(await photo.getAttribute('aria-disabled'), 'true');
      const reason = await photo.getAttribute('aria-describedby');
      assert.equal(await page.locator(`[id="${reason}"]`).textContent(), 'Sin conexión no puedes agregar una foto en este navegador.');

      await fillRequired(page);
      await page.getByRole('button', { name: 'Guardar' }).click();
      await waitForPath(page, '/biblioteca');
      await page.getByRole('status').filter({ hasText: 'Guardado en Quiero.' }).waitFor();
      await libraryRow(page).filter({ hasText: TITLE }).waitFor();
      assert.equal(bookSubmitRequests.length, 0);

      await context.setOffline(false);
      await waitFor(() => writeLog.includes('sync_push'), 20_000);
      const [submitted] = bookSubmitRequests;
      assert.match(submitted.body.id, UUID_V7);
      assert.equal(submitted.body.isbn, null);
      assert.deepEqual(writeLog.slice(0, 2), [`book-submit:${submitted.body.id}`, 'sync_push']);
      assert.equal(syncPushRequests.at(-1).body.p_entries[0].columns.book_id, submitted.body.id);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('with a photo: compressed to JPEG and uploaded to covers/<id>.jpg after book-submit and sync_push (OPFS)', async () => {
    const { context, page, errors, bookSubmitRequests, coverUploads, writeLog } = await newPage(390, {
      catalog: 'not_found',
    });
    // A 2 × 1 PNG: the app turns it into a JPEG before keeping it.
    const PNG = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR42mP8z8DwnwEIGGEMAD0BBf8n0QY2AAAAAElFTkSuQmCC',
      'base64',
    );
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      await createFromNotFound(page);
      await fillRequired(page);
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: 'Elegir foto' }).click();
      await (await chooser).setFiles({ name: 'portada.png', mimeType: 'image/png', buffer: PNG });
      await page.getByRole('button', { name: 'Quitar foto' }).waitFor();
      await page.getByRole('button', { name: 'Guardar' }).click();
      await waitForPath(page, '/biblioteca');
      await libraryRow(page).filter({ hasText: TITLE }).waitFor();

      await waitFor(() => coverUploads.length > 0, 20_000);
      // Then the Libro is sent again so its cover_url points to the photo.
      await waitFor(() => bookSubmitRequests.length >= 2, 20_000);
      assert.deepEqual(writeLog.slice(0, 4), [
        `book-submit:${BOOK_ID}`,
        'sync_push',
        `cover:${BOOK_ID}.jpg`,
        `book-submit:${BOOK_ID}`,
      ]);
      assert.equal(bookSubmitRequests[0].body.hasCover, true);
      assert.equal(bookSubmitRequests[1].body.coverUploaded, true);
      assert.equal(coverUploads[0].path, `/storage/v1/object/covers/${BOOK_ID}.jpg`);
      assert.match(coverUploads[0].type ?? '', /image\/jpeg/);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('another Reader’s Libro in review: online only it says so, without Reintentar; with OPFS it waits and the Ficha says it', async () => {
    const message = 'Otro Lector ya creó este Libro y lo estamos revisando. Cuando lo aprobemos, se sincronizará.';
    const online = await newPage(390, { catalog: 'not_found', bookSubmit: 'in_review' });
    try {
      await seedSession(online.page);
      await online.page.goto(`${plainUrl}/biblioteca`);
      await online.page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      await createFromNotFound(online.page);
      await fillRequired(online.page);
      await online.page.getByRole('button', { name: 'Guardar' }).click();
      await online.page.getByText(message).waitFor();
      assert.equal(await online.page.getByRole('button', { name: 'Reintentar' }).count(), 0);
      assert.equal(online.syncPushRequests.length, 0);
    } finally {
      await online.context.close();
    }

    const local = await newPage(390, { catalog: 'not_found', bookSubmit: 'in_review' });
    try {
      await seedSession(local.page);
      await local.page.goto(`${baseUrl}/biblioteca`);
      await local.page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      await createFromNotFound(local.page);
      await fillRequired(local.page);
      await local.page.getByRole('button', { name: 'Guardar' }).click();
      await waitForPath(local.page, '/biblioteca');
      await libraryRow(local.page).filter({ hasText: TITLE }).waitFor();
      await waitFor(() => local.bookSubmitRequests.length >= 1);
      await local.page.getByRole('link', { name: new RegExp(`^${TITLE}, de Ana Pérez`) }).click();
      await local.page.getByText(message).waitFor();
      assert.equal(await local.page.getByText(PENDING).count(), 0);
      assert.equal(local.syncPushRequests.length, 0);
      assert.deepEqual(local.errors, []);
    } finally {
      await local.context.close();
    }
  });

  it('online only: book-submit then sync_push at once, the Biblioteca from the server, the Ficha pending; offline Guardar is disabled', async () => {
    const { context, page, errors, writeLog } = await newPage(1280, { catalog: 'not_found' });
    try {
      await seedSession(page);
      await page.goto(`${plainUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      assert.equal(await page.evaluate(() => globalThis.crossOriginIsolated), false);

      await createFromNotFound(page);
      await fillRequired(page);
      await page.getByRole('button', { name: 'Guardar' }).click();
      await waitForPath(page, '/biblioteca');
      await page.getByRole('status').filter({ hasText: 'Guardado en Quiero.' }).waitFor();
      assert.deepEqual(writeLog, [`book-submit:${BOOK_ID}`, 'sync_push']);
      await page.getByRole('link', { name: new RegExp(`^${TITLE}, de Ana Pérez`) }).click();
      await waitForPath(page, `/libro/${BOOK_ID}`);
      await page.getByRole('heading', { name: TITLE, level: 1 }).waitFor();
      await page.getByText(PENDING).waitFor();
      assert.deepEqual(await opfsEntries(page), []);

      await context.setOffline(true);
      await openAgregar(page);
      await page.getByRole('button', { name: 'Crear a mano' }).click();
      await page.getByRole('heading', { name: 'Crear Libro', level: 2 }).waitFor();
      const save = page.getByRole('button', { name: 'Guardar' });
      await page.getByRole('status').filter({ hasText: 'Sin conexión: no puedes guardar cambios ahora.' }).first().waitFor();
      assert.equal(await save.getAttribute('aria-disabled'), 'true');
      assert.ok(await save.getAttribute('aria-describedby'));
      await context.setOffline(false);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
});

describe('Buscar Libros por título o autor (Historia 2.11, catalog-lookup simulated)', () => {
  const SEARCH_LABEL = 'Buscar por título, autor o ISBN';
  const EXTERNAL = { ...CATALOG_BOOK, source: 'google' };
  delete EXTERNAL.id;
  const FROM_CATALOG = {
    isbn13: null,
    title: 'Cartas de Piedad',
    subtitle: null,
    authors: ['Ana Pérez'],
    publisher: null,
    publishedYear: 2020,
    pageCount: null,
    coverUrl: null,
    language: 'es',
    source: 'catalog',
    bookId: '0191f0a0-0000-7000-8000-000000000001',
  };
  const FROM_OPEN_LIBRARY = {
    ...EXTERNAL,
    isbn13: '9780306406157',
    title: 'Otro libro de Piedad',
    publisher: null,
    publishedYear: null,
    source: 'openlibrary',
  };
  const RESULTS = [FROM_CATALOG, EXTERNAL, FROM_OPEN_LIBRARY];

  function searchField(page) {
    return page.getByRole('textbox', { name: SEARCH_LABEL, exact: true });
  }

  function results(page) {
    return page.getByRole('list', { name: 'Resultados' }).getByRole('listitem');
  }

  function searches(catalogRequests) {
    return catalogRequests.filter((request) => request.body.query !== undefined).map((request) => request.body.query);
  }

  async function openAgregar(options = {}, url = baseUrl) {
    const opened = await newPage(390, { searchResults: RESULTS, ...options });
    await seedSession(opened.page);
    await opened.page.goto(`${url}/agregar`);
    await opened.page.getByRole('heading', { name: 'Agregar un libro', level: 1 }).waitFor();
    return opened;
  }

  it('searches after a pause: one row per Libro, the count announced, «Borrar búsqueda»', async () => {
    const { context, page, catalogRequests, errors } = await openAgregar();
    try {
      await searchField(page).fill('Piedad');
      await results(page).first().waitFor();
      assert.equal(await results(page).count(), 3);
      assert.deepEqual(searches(catalogRequests), ['Piedad']);
      assert.equal(catalogRequests.length, 1);
      assert.equal(catalogRequests[0].authorization, 'Bearer smoke-access-token');
      await page.getByRole('status').filter({ hasText: '3 resultados para "Piedad"' }).waitFor({ state: 'attached' });
      // One row per Libro, in the function's order, each read as one element.
      const labels = [
        'Cartas de Piedad, de Ana Pérez',
        'Lo que no tiene nombre, de Piedad Bonnett',
        'Otro libro de Piedad, de Piedad Bonnett',
      ];
      for (const [index, label] of labels.entries()) {
        await results(page).nth(index).getByRole('button', { name: label, exact: true }).waitFor();
      }
      await results(page).nth(1).getByText('Piedad Bonnett · 2013').waitFor();
      // Nothing is in the Biblioteca: no Chip de Estado.
      assert.equal(await results(page).getByText('Quiero', { exact: true }).count(), 0);

      await page.getByRole('button', { name: 'Borrar búsqueda' }).click();
      assert.equal(await searchField(page).inputValue(), '');
      await results(page).first().waitFor({ state: 'detached' });
      assert.equal(await searchField(page).evaluate((el) => el === document.activeElement), true);
      assert.equal(await page.getByRole('button', { name: 'Borrar búsqueda' }).count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('an ISBN written goes to the ISBN lookup (Historia 2.2), not to the text search', async () => {
    const { context, page, catalogRequests } = await openAgregar();
    try {
      await searchField(page).fill('958-42-7113-X');
      await page.getByRole('heading', { name: 'Lo que no tiene nombre', level: 2 }).waitFor();
      assert.deepEqual(
        catalogRequests.map((request) => request.body),
        [{ isbn: '9789584271136' }],
      );
    } finally {
      await context.close();
    }
  });

  it('an external result is looked up by ISBN and saved; then it shows its Chip and opens the Ficha', async () => {
    const { context, page, catalogRequests, syncPushRequests, errors } = await newPage(390, { searchResults: RESULTS });
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Tu Biblioteca está vacía.' }).waitFor();
      await page.getByRole('button', { name: 'Agregar', exact: true }).click();
      await searchField(page).fill('Piedad');
      await page.getByRole('button', { name: 'Lo que no tiene nombre, de Piedad Bonnett' }).click();
      await page.getByRole('heading', { name: 'Lo que no tiene nombre', level: 2 }).waitFor();
      // Chosen: looked up by its ISBN (which keeps it in the Catálogo).
      assert.deepEqual(catalogRequests.at(-1).body, { isbn: '9789584271136' });
      await page.getByRole('button', { name: 'Volver a los resultados' }).waitFor();
      await page.getByRole('radiogroup', { name: 'Estado' }).locator('[aria-checked="true"]', { hasText: 'Quiero' }).waitFor();
      await page.getByRole('button', { name: 'Guardar' }).click();
      await waitForPath(page, '/biblioteca');
      await page.getByRole('status').filter({ hasText: 'Guardado en Quiero.' }).waitFor();
      await waitFor(() => syncPushRequests.length >= 1);
      assert.equal(syncPushRequests[0].body.p_entries[0].columns.book_id, CATALOG_BOOK.id);

      // Searched again: it is in the Biblioteca (Chip de Estado), and touching it opens its Ficha.
      await page.getByRole('button', { name: 'Agregar', exact: true }).click();
      await searchField(page).fill('Piedad');
      const inLibrary = page.getByRole('button', {
        name: 'Lo que no tiene nombre, de Piedad Bonnett. En tu Biblioteca: Quiero',
      });
      await inLibrary.waitFor();
      await results(page).nth(1).getByText('Quiero', { exact: true }).waitFor();
      const lookups = catalogRequests.length;
      await inLibrary.click();
      await waitForPath(page, `/libro/${CATALOG_BOOK.id}`);
      await page.getByRole('heading', { name: 'Lo que no tiene nombre', level: 1 }).waitFor();
      assert.equal(catalogRequests.length, lookups);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('a result of the Catálogo uses its id (no ISBN lookup); «Volver a los resultados» goes back', async () => {
    const { context, page, catalogRequests } = await openAgregar();
    try {
      await searchField(page).fill('Piedad');
      await page.getByRole('button', { name: 'Cartas de Piedad, de Ana Pérez' }).click();
      await page.getByRole('heading', { name: 'Cartas de Piedad', level: 2 }).waitFor();
      await page.getByRole('button', { name: 'Guardar' }).waitFor();
      assert.deepEqual(searches(catalogRequests), ['Piedad']);
      assert.equal(catalogRequests.length, 1);
      await page.getByRole('button', { name: 'Volver a los resultados' }).click();
      await results(page).first().waitFor();
      assert.equal(await results(page).count(), 3);
      assert.equal(catalogRequests.length, 1);
    } finally {
      await context.close();
    }
  });

  it('nothing found: says so and «Crearlo a mano» opens «Crear Libro» with the title filled', async () => {
    const { context, page } = await openAgregar({ searchResults: [] });
    try {
      await searchField(page).fill('Zzyzx');
      await page.getByText('No encontramos nada con "Zzyzx".').first().waitFor();
      await page.getByRole('status').filter({ hasText: 'No encontramos nada con "Zzyzx".' }).waitFor({ state: 'attached' });
      await page.getByRole('button', { name: 'Crearlo a mano' }).click();
      await page.getByRole('heading', { name: 'Crear Libro', level: 2 }).waitFor();
      assert.equal(await page.getByRole('textbox', { name: 'Título (obligatorio)', exact: true }).inputValue(), 'Zzyzx');
      assert.equal(new URL(page.url()).searchParams.get('titulo'), 'Zzyzx');
    } finally {
      await context.close();
    }
  });

  it('fast typing makes one search, and an older answer never replaces a newer one', async () => {
    const { context, page, catalogRequests, auth } = await openAgregar({
      searchResults: (query) => [{ ...EXTERNAL, title: `Resultado de ${query}` }],
    });
    try {
      // Keys 60 ms apart: a single search, once the Reader stops.
      await searchField(page).pressSequentially('Cien años', { delay: 60 });
      await page.getByRole('button', { name: 'Resultado de Cien años, de Piedad Bonnett' }).waitFor();
      await new Promise((resolve) => setTimeout(resolve, 600));
      assert.deepEqual(searches(catalogRequests), ['Cien años']);

      // «García» answers late; «García Márquez», written meanwhile, answers first and stays.
      auth.searchDelays = { García: 1500 };
      await searchField(page).fill('García');
      await waitFor(() => searches(catalogRequests).includes('García'));
      await searchField(page).fill('García Márquez');
      await page.getByRole('button', { name: 'Resultado de García Márquez, de Piedad Bonnett' }).waitFor();
      await new Promise((resolve) => setTimeout(resolve, 1800));
      assert.equal(await page.getByRole('button', { name: 'Resultado de García, de Piedad Bonnett' }).count(), 0);
      await page.getByRole('button', { name: 'Resultado de García Márquez, de Piedad Bonnett' }).waitFor();
      assert.deepEqual(searches(catalogRequests), ['Cien años', 'García', 'García Márquez']);
    } finally {
      await context.close();
    }
  });

  it('a chosen result that fails to load: Reintentar loads it by ISBN; «Volver a los resultados» from the failure', async () => {
    const { context, page, catalogRequests, auth } = await openAgregar({ catalog: 'offline' });
    try {
      await searchField(page).fill('Piedad');
      const row = page.getByRole('button', { name: 'Lo que no tiene nombre, de Piedad Bonnett' });
      await row.click();
      await page.getByText(NETWORK_MESSAGE).waitFor();
      // Back to the list from the failure, without searching again.
      await page.getByRole('button', { name: 'Volver a los resultados' }).click();
      await results(page).first().waitFor();
      assert.deepEqual(searches(catalogRequests), ['Piedad']);

      await row.click();
      await page.getByText(NETWORK_MESSAGE).waitFor();
      auth.catalog = 'found';
      await page.getByRole('button', { name: 'Reintentar' }).click();
      await page.getByRole('heading', { name: 'Lo que no tiene nombre', level: 2 }).waitFor();
      assert.deepEqual(catalogRequests.at(-1).body, { isbn: '9789584271136' });
      assert.deepEqual(searches(catalogRequests), ['Piedad']);
    } finally {
      await context.close();
    }
  });

  it('a chosen result the Catálogo no longer finds: «No pudimos cargar este Libro.», not «Crearlo a mano»', async () => {
    const { context, page } = await openAgregar({ catalog: 'not_found' });
    try {
      await searchField(page).fill('Piedad');
      await page.getByRole('button', { name: 'Lo que no tiene nombre, de Piedad Bonnett' }).click();
      await page.getByText('No pudimos cargar este Libro.').waitFor();
      await page.getByRole('button', { name: 'Reintentar' }).waitFor();
      await page.getByRole('button', { name: 'Volver a los resultados' }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Crearlo a mano' }).count(), 0);
    } finally {
      await context.close();
    }
  });

  it('when the sources fail (502): the notice with Reintentar', async () => {
    const { context, page, catalogRequests, auth } = await openAgregar({ search: 'error' });
    try {
      await searchField(page).fill('Piedad');
      await page.getByText('No pudimos consultar el Catálogo. Inténtalo de nuevo.').waitFor();
      auth.search = 'ok';
      await page.getByRole('button', { name: 'Reintentar' }).click();
      await results(page).first().waitFor();
      assert.deepEqual(searches(catalogRequests), ['Piedad', 'Piedad']);
    } finally {
      await context.close();
    }
  });

  it('a whole ISBN mistyped is said in the field after the pause and never searched', async () => {
    const { context, page, catalogRequests } = await openAgregar();
    try {
      await searchField(page).fill('978-958-42-7113-7');
      await page
        .getByText('Este ISBN no es válido. Revisa que tenga 10 o 13 dígitos, como aparece en la contraportada.')
        .waitFor();
      assert.equal(await searchField(page).getAttribute('aria-invalid'), 'true');
      await new Promise((resolve) => setTimeout(resolve, 500));
      assert.equal(catalogRequests.length, 0);
    } finally {
      await context.close();
    }
  });

  it('one letter does not search: it asks for 2', async () => {
    const { context, page, catalogRequests } = await openAgregar();
    try {
      await searchField(page).fill('C');
      await page.getByText('Escribe al menos 2 letras.').waitFor();
      await new Promise((resolve) => setTimeout(resolve, 700));
      assert.equal(catalogRequests.length, 0);
    } finally {
      await context.close();
    }
  });

  it('online only without connection: a notice with Reintentar, which searches again', async () => {
    const { context, page, catalogRequests, auth } = await openAgregar({ search: 'offline' }, plainUrl);
    try {
      await searchField(page).fill('Piedad');
      await page.getByText(NETWORK_MESSAGE).waitFor();
      auth.search = 'ok';
      await page.getByRole('button', { name: 'Reintentar' }).click();
      await results(page).first().waitFor();
      assert.deepEqual(searches(catalogRequests), ['Piedad', 'Piedad']);
    } finally {
      await context.close();
    }
  });
});

describe('Marcar un Libro como Prestado (Historia 3.1, Supabase simulated)', () => {
  const TITLE = 'Lo que no tiene nombre';
  const YEAR = new Date().getFullYear();
  // 1 January of this year: never in the future, and said without the year.
  const SINCE = `${YEAR}-01-01`;

  function userBookId(userId, bookId) {
    return uuidv5(`${userId}:${bookId}`, '5951e64e-367e-40eb-ac52-dedc480f62be');
  }

  function serverRow(auth, book, status, clock) {
    auth.serverSeq += 1;
    const id = userBookId(auth.userId, book.id);
    auth.serverRows.set(id, {
      id,
      user_id: auth.userId,
      book_id: book.id,
      status,
      created_at: clock.replace('Z', '+00:00'),
      client_updated_at: clock.replace('Z', '+00:00'),
      field_clock: { book_id: clock, created_at: clock, status: clock },
      server_seq: auth.serverSeq,
      deleted_at: null,
      loaned_to: null,
      loaned_since: null,
    });
    return id;
  }

  function serverRowOf(auth) {
    return auth.serverRows.get(userBookId(auth.userId, CATALOG_BOOK.id));
  }

  function pushedEntries(syncPushRequests) {
    return syncPushRequests.flatMap((request) => request.body.p_entries);
  }

  function libraryRow(page) {
    return page.getByRole('list', { name: 'Tus libros' }).getByRole('listitem');
  }

  function chip(page, name) {
    return page.getByRole('radiogroup', { name: 'Filtrar por Estado' }).getByRole('radio', { name, exact: true });
  }

  function loanRow(page, name) {
    return page.getByRole('button', { name, exact: true });
  }

  function loanSheet(page) {
    return page.getByRole('dialog', { name: 'Prestado', exact: true });
  }

  function statusButton(page, status) {
    return page.getByRole('button', { name: `Estado: ${status}. Cambiar Estado` });
  }

  async function openFicha(page, url, status) {
    await page.goto(`${url}/libro/${CATALOG_BOOK.id}`);
    await page.getByRole('heading', { name: TITLE, level: 1 }).waitFor();
    await statusButton(page, status).waitFor();
  }

  it('marks, edits, filters, returns with «Deshacer», and moving to Quiero removes it with «Deshacer» (OPFS)', async () => {
    const { context, page, auth, errors, syncPushRequests } = await newPage(390);
    serverRow(auth, CATALOG_BOOK, 'read', '2026-12-30T10:00:00.000Z');
    // Privacy: the name may travel only in sync_push, never in any other request nor the console.
    const leaks = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/rest/v1/rpc/sync_push') return;
      const text = `${request.url()} ${request.postData() ?? ''}`;
      if (/Ana(%20|\+| )Mar/.test(text)) leaks.push(request.url());
    });
    page.on('console', (message) => {
      if (message.text().includes('Ana María')) leaks.push(`console: ${message.text()}`);
    });
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Biblioteca', level: 1 }).waitFor();
      assert.equal(await page.evaluate(() => globalThis.crossOriginIsolated), true);
      await chip(page, 'Prestados, 0 Libros').waitFor();
      await openFicha(page, baseUrl, 'Leído');

      // The Fila Prestado under the Estado: a button named «Prestado: no».
      const none = loanRow(page, 'Prestado: no');
      await none.waitFor();
      assert.equal(await none.textContent(), 'Prestado · No');
      await none.click();
      const sheet = loanSheet(page);
      await sheet.waitFor();
      assert.equal(await sheet.getByRole('button', { name: 'Ya me lo devolvieron' }).count(), 0);
      // «Desde» is today (the phone's date) by default.
      const date = sheet.locator('input[type="date"]');
      const today = await page.evaluate(() => {
        const now = new Date();
        const pad = (value) => String(value).padStart(2, '0');
        return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      });
      assert.equal(await date.inputValue(), today);
      assert.equal(await date.getAttribute('max'), today);

      // «¿A quién?» is required: the error is said under the field; nothing is written.
      const pushes = syncPushRequests.length;
      await sheet.getByRole('button', { name: 'Guardar' }).click();
      await sheet.getByText('Escribe a quién se lo prestaste.').waitFor();
      const name = sheet.getByRole('textbox', { name: '¿A quién?' });
      assert.equal(await name.getAttribute('aria-invalid'), 'true');
      // A date after today is refused in its field.
      const tomorrow = await page.evaluate(() => {
        const next = new Date(Date.now() + 86_400_000);
        const pad = (value) => String(value).padStart(2, '0');
        return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
      });
      await date.fill(tomorrow);
      await sheet.getByText('La fecha no puede ser después de hoy.').waitFor();
      assert.equal(syncPushRequests.length, pushes);

      await name.fill('Ana');
      await date.fill(SINCE);
      await sheet.getByRole('button', { name: 'Guardar' }).click();
      await sheet.waitFor({ state: 'detached' });
      const marked = loanRow(page, 'Prestado a Ana desde el 1 de enero');
      await marked.waitFor();
      await waitFor(() => serverRowOf(auth)?.loaned_to === 'Ana');
      assert.equal(serverRowOf(auth).loaned_since, SINCE);
      // One entry with both columns and their clock.
      const loanEntry = pushedEntries(syncPushRequests).find((entry) => 'loaned_to' in entry.columns);
      assert.deepEqual(loanEntry.columns, { loaned_to: 'Ana', loaned_since: SINCE });
      assert.deepEqual(Object.keys(loanEntry.field_clock).sort(), ['loaned_since', 'loaned_to']);
      assert.equal(loanEntry.op, 'upsert');

      // Edit: the Hoja comes filled.
      await marked.click();
      assert.equal(await loanSheet(page).getByRole('textbox', { name: '¿A quién?' }).inputValue(), 'Ana');
      await loanSheet(page).getByRole('textbox', { name: '¿A quién?' }).fill('Ana María');
      await loanSheet(page).getByRole('button', { name: 'Guardar' }).click();
      await loanRow(page, 'Prestado a Ana María desde el 1 de enero').waitFor();
      await waitFor(() => serverRowOf(auth)?.loaned_to === 'Ana María');

      // The Biblioteca: «Prestados» lists it with who and since when.
      await page.getByRole('button', { name: 'Volver', exact: true }).click();
      await waitForPath(page, '/biblioteca');
      await chip(page, 'Prestados, 1 Libro').click();
      await page.getByRole('status').filter({ hasText: '1 Libro prestado' }).waitFor();
      await libraryRow(page).getByText('Prestado a Ana María desde el 1 de enero', { exact: true }).waitFor();
      assert.equal(await libraryRow(page).count(), 1);
      // Said with the row, too.
      await page
        .getByRole('link', { name: `${TITLE}, de Piedad Bonnett, Estado: Leído, Prestado a Ana María desde el 1 de enero` })
        .waitFor();

      // «Ya me lo devolvieron»: cleared, with a Toast and «Deshacer».
      await openFicha(page, baseUrl, 'Leído');
      await loanRow(page, 'Prestado a Ana María desde el 1 de enero').click();
      await loanSheet(page).getByRole('button', { name: 'Ya me lo devolvieron' }).click();
      await loanSheet(page).waitFor({ state: 'detached' });
      await page.getByRole('status').filter({ hasText: 'Se quitó el préstamo. Deshacer disponible' }).waitFor();
      await loanRow(page, 'Prestado: no').waitFor();
      await waitFor(() => serverRowOf(auth)?.loaned_to === null);
      assert.deepEqual(pushedEntries(syncPushRequests).at(-1).columns, { loaned_to: null, loaned_since: null });
      await page.getByRole('button', { name: 'Deshacer' }).click();
      await loanRow(page, 'Prestado a Ana María desde el 1 de enero').waitFor();
      await waitFor(() => serverRowOf(auth)?.loaned_to === 'Ana María');

      // To Quiero: the Estado and the Prestado go in one entry; the Fila Prestado is gone.
      await statusButton(page, 'Leído').click();
      await page.getByRole('dialog', { name: 'Cambiar Estado' }).getByRole('button', { name: 'Quiero', exact: true }).click();
      await page.getByRole('status').filter({ hasText: 'Guardado en Quiero. Se quitó el préstamo.' }).waitFor();
      await statusButton(page, 'Quiero').waitFor();
      assert.equal(await page.getByTestId('prestado-row').count(), 0);
      await waitFor(() => serverRowOf(auth)?.status === 'want');
      assert.deepEqual(pushedEntries(syncPushRequests).at(-1).columns, {
        status: 'want',
        loaned_to: null,
        loaned_since: null,
      });
      assert.equal(serverRowOf(auth).loaned_to, null);
      // «Deshacer» gives both back, in one entry.
      await page.getByRole('button', { name: 'Deshacer' }).click();
      await statusButton(page, 'Leído').waitFor();
      await loanRow(page, 'Prestado a Ana María desde el 1 de enero').waitFor();
      await waitFor(() => serverRowOf(auth)?.status === 'read');
      assert.deepEqual(pushedEntries(syncPushRequests).at(-1).columns, {
        status: 'read',
        loaned_to: 'Ana María',
        loaned_since: SINCE,
      });

      // Without connection it works the same (SQLite + outbox) and goes up later.
      await context.setOffline(true);
      await loanRow(page, 'Prestado a Ana María desde el 1 de enero').click();
      await loanSheet(page).getByRole('button', { name: 'Ya me lo devolvieron' }).click();
      await loanRow(page, 'Prestado: no').waitFor();
      await context.setOffline(false);
      await waitFor(() => serverRowOf(auth)?.loaned_to === null);

      // Another phone marks it: this one gets it with the download.
      const row = serverRowOf(auth);
      const clock = new Date(Date.now() + 60_000).toISOString();
      row.loaned_to = 'Luis';
      row.loaned_since = SINCE;
      row.field_clock = { ...row.field_clock, loaned_to: clock, loaned_since: clock };
      auth.serverSeq += 1;
      row.server_seq = auth.serverSeq;
      await page.reload();
      await loanRow(page, 'Prestado a Luis desde el 1 de enero').waitFor();

      // The name never left for anything but sync_push (nor the console).
      assert.deepEqual(leaks, []);
      assert.ok(pushedEntries(syncPushRequests).some((entry) => entry.columns.loaned_to === 'Ana María'));
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('online only at 1280 px: marks through sync_push in the left column, filters, returns; offline it is disabled', async () => {
    const { context, page, auth, errors, syncPushRequests } = await newPage(1280);
    serverRow(auth, CATALOG_BOOK, 'own', '2026-12-30T10:00:00.000Z');
    try {
      await seedSession(page);
      await page.goto(`${plainUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Biblioteca', level: 1 }).waitFor();
      assert.equal(await page.evaluate(() => globalThis.crossOriginIsolated), false);
      await openFicha(page, plainUrl, 'Tengo');

      // Under the Estado, in the left column.
      const row = loanRow(page, 'Prestado: no');
      const aside = await box(page.getByTestId('ficha-aside'));
      const rowBox = await box(row);
      assert.ok(rowBox.x >= aside.x && rowBox.x + rowBox.width <= aside.x + aside.width + 1, 'in the aside');
      assert.ok(rowBox.y > (await box(statusButton(page, 'Tengo'))).y, 'under the Estado');

      await row.click();
      await loanSheet(page).getByRole('textbox', { name: '¿A quién?' }).fill('Ana');
      await loanSheet(page).locator('input[type="date"]').fill(SINCE);
      await loanSheet(page).getByRole('textbox', { name: '¿A quién?' }).press('Enter');
      await loanRow(page, 'Prestado a Ana desde el 1 de enero').waitFor();
      assert.equal(serverRowOf(auth).loaned_to, 'Ana');
      assert.deepEqual(syncPushRequests.at(-1).body.p_entries[0].columns, { loaned_to: 'Ana', loaned_since: SINCE });
      assert.deepEqual(await opfsEntries(page), []);

      await page.goto(`${plainUrl}/biblioteca`);
      await chip(page, 'Prestados, 1 Libro').click();
      await libraryRow(page).getByText('Prestado a Ana desde el 1 de enero', { exact: true }).waitFor();

      await openFicha(page, plainUrl, 'Tengo');
      await loanRow(page, 'Prestado a Ana desde el 1 de enero').click();
      await loanSheet(page).getByRole('button', { name: 'Ya me lo devolvieron' }).click();
      await page.getByRole('status').filter({ hasText: 'Se quitó el préstamo.' }).waitFor();
      await loanRow(page, 'Prestado: no').waitFor();
      assert.equal(serverRowOf(auth).loaned_to, null);
      // Ctrl+Z undoes while the Toast is there.
      await page.keyboard.press('Control+z');
      await loanRow(page, 'Prestado a Ana desde el 1 de enero').waitFor();
      assert.equal(serverRowOf(auth).loaned_to, 'Ana');

      // Without connection nothing can be saved: the Fila is disabled with the reason.
      const pushes = syncPushRequests.length;
      await context.setOffline(true);
      const reason = 'Sin conexión: no puedes guardar cambios ahora.';
      await page.getByText(reason).filter({ visible: true }).first().waitFor();
      const disabled = loanRow(page, 'Prestado a Ana desde el 1 de enero');
      assert.equal(await disabled.getAttribute('aria-disabled'), 'true');
      const describedBy = await disabled.getAttribute('aria-describedby');
      assert.equal(await page.locator(`[id="${describedBy}"]`).textContent(), reason);
      await disabled.click({ force: true });
      assert.equal(await loanSheet(page).count(), 0);
      await context.setOffline(false);
      assert.equal(syncPushRequests.length, pushes);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
});

describe('Crear, renombrar y borrar Listas (Historia 3.2, Supabase simulated)', () => {
  function userBookId(userId, bookId) {
    return uuidv5(`${userId}:${bookId}`, '5951e64e-367e-40eb-ac52-dedc480f62be');
  }

  function serverRow(auth, book, status, clock) {
    auth.serverSeq += 1;
    const id = userBookId(auth.userId, book.id);
    auth.serverRows.set(id, {
      id,
      user_id: auth.userId,
      book_id: book.id,
      status,
      created_at: clock.replace('Z', '+00:00'),
      client_updated_at: clock.replace('Z', '+00:00'),
      field_clock: { book_id: clock, created_at: clock, status: clock },
      server_seq: auth.serverSeq,
      deleted_at: null,
      loaned_to: null,
      loaned_since: null,
    });
    return id;
  }

  /** A Lista created on another phone (a UUID v7 written by hand). */
  function serverList(auth, name, n) {
    const clock = new Date(Date.now() - 60_000).toISOString();
    auth.serverSeq += 1;
    const id = `01900000-0000-7000-8000-${String(n).padStart(12, '0')}`;
    auth.serverLists.set(id, {
      id,
      user_id: auth.userId,
      name,
      created_at: clock,
      client_updated_at: clock,
      field_clock: { created_at: clock, name: clock },
      server_seq: auth.serverSeq,
      deleted_at: null,
    });
    return id;
  }

  async function waitForAsync(condition, timeout = 10_000) {
    const start = Date.now();
    while (!(await condition())) {
      if (Date.now() - start > timeout) throw new Error('waitFor timed out');
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }

  const liveList = (auth, name) =>
    [...auth.serverLists.values()].find((row) => row.name === name && row.deleted_at === null);

  function listEntries(syncPushRequests) {
    return syncPushRequests.flatMap((request) => request.body.p_entries).filter((entry) => entry.table === 'lists');
  }

  function myLists(page) {
    return page.getByRole('list', { name: 'Tus Listas' }).getByRole('listitem');
  }

  function nameSheet(page, title) {
    return page.getByRole('dialog', { name: title, exact: true });
  }

  /** «Renombrar» or «Borrar» from a Lista's Menú «…» (a Hoja below 1024 px, anchored from 1024). */
  async function menuOption(page, list, option, wide) {
    await page.getByRole('button', { name: `Más opciones de la Lista ${list}`, exact: true }).first().click();
    if (wide) await page.getByRole('menuitem', { name: option, exact: true }).click();
    else await page.getByRole('dialog', { name: list, exact: true }).getByRole('button', { name: option, exact: true }).click();
  }

  it('creates, refuses empty and repeated names, renames, deletes with confirmation, offline too (OPFS)', async () => {
    const { context, page, auth, errors, syncPushRequests } = await newPage(390);
    serverRow(auth, CATALOG_BOOK, 'read', '2026-12-30T10:00:00.000Z');
    try {
      await seedSession(page);
      await page.goto(`${baseUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Biblioteca', level: 1 }).waitFor();
      assert.equal(await page.evaluate(() => globalThis.crossOriginIsolated), true);

      // Without Listas, the Biblioteca's row says «Crear una Lista» and opens Mis Listas with the Hoja.
      await page.getByTestId('lists-row').filter({ hasText: 'Crear una Lista' }).click();
      await waitForPath(page, '/listas');
      await page.getByRole('heading', { name: 'Mis Listas', level: 1 }).waitFor();
      // Pushed inside the Biblioteca: the bar is still there, with Biblioteca marked.
      assert.equal(await mainNavigation(page).getByRole('link', { name: 'Biblioteca' }).getAttribute('aria-current'), 'page');
      const create = nameSheet(page, 'Crear una Lista');
      await create.waitFor();

      // Empty: said under the field; nothing is written.
      await create.getByRole('button', { name: 'Guardar' }).click();
      await create.getByText('Escribe un nombre para la Lista.').waitFor();
      assert.equal(await create.getByRole('textbox', { name: 'Nombre' }).getAttribute('aria-invalid'), 'true');
      assert.equal(listEntries(syncPushRequests).length, 0);

      await create.getByRole('textbox', { name: 'Nombre' }).fill('Para  regalar ');
      await create.getByRole('button', { name: 'Guardar' }).click();
      await create.waitFor({ state: 'detached' });
      await page.getByRole('status').filter({ hasText: 'Se creó la Lista Para regalar.' }).waitFor();
      await myLists(page).filter({ hasText: 'Para regalar' }).waitFor();
      await waitFor(() => liveList(auth, 'Para regalar'));
      const created = listEntries(syncPushRequests)[0];
      assert.equal(created.op, 'upsert');
      assert.deepEqual(Object.keys(created.columns).sort(), ['created_at', 'name', 'user_id']);
      assert.match(created.row_id, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

      // Repeated, without regard to case or accents: refused under the field.
      await page.getByRole('button', { name: 'Crear una Lista', exact: true }).click();
      await nameSheet(page, 'Crear una Lista').getByRole('textbox', { name: 'Nombre' }).fill('para regalár');
      await nameSheet(page, 'Crear una Lista').getByRole('button', { name: 'Guardar' }).click();
      await nameSheet(page, 'Crear una Lista').getByText('Ya tienes una Lista con ese nombre.').waitFor();
      await nameSheet(page, 'Crear una Lista').getByRole('button', { name: 'Cerrar' }).click();
      assert.equal(listEntries(syncPushRequests).length, 1);

      // Renombrar: the Hoja comes filled.
      await menuOption(page, 'Para regalar', 'Renombrar', false);
      const rename = nameSheet(page, 'Renombrar Lista');
      assert.equal(await rename.getByRole('textbox', { name: 'Nombre' }).inputValue(), 'Para regalar');
      await rename.getByRole('textbox', { name: 'Nombre' }).fill('Regalos');
      await rename.getByRole('textbox', { name: 'Nombre' }).press('Enter');
      await page.getByRole('status').filter({ hasText: 'Ahora la Lista se llama Regalos.' }).waitFor();
      await waitFor(() => liveList(auth, 'Regalos'));
      assert.deepEqual(listEntries(syncPushRequests).at(-1).columns, { name: 'Regalos' });

      // The Biblioteca's row writes the names; it is a link to Mis Listas.
      await page.getByRole('button', { name: 'Volver', exact: true }).click();
      await waitForPath(page, '/biblioteca');
      const row = page.getByRole('link', { name: 'Mis Listas, 1 Lista: Regalos' });
      await row.waitFor();
      assert.equal(await row.getAttribute('href'), '/listas');

      // Without connection it works the same (SQLite + outbox) and goes up later.
      await context.setOffline(true);
      await row.click();
      await waitForPath(page, '/listas');
      await page.getByRole('button', { name: 'Crear una Lista', exact: true }).click();
      await nameSheet(page, 'Crear una Lista').getByRole('textbox', { name: 'Nombre' }).fill('Club de lectura');
      await nameSheet(page, 'Crear una Lista').getByRole('button', { name: 'Guardar' }).click();
      await myLists(page).filter({ hasText: 'Club de lectura' }).waitFor();
      assert.equal(liveList(auth, 'Club de lectura'), undefined);
      await context.setOffline(false);
      await waitFor(() => liveList(auth, 'Club de lectura'));

      // Borrar asks first, saying the Libros stay; «Cancelar» changes nothing.
      await menuOption(page, 'Regalos', 'Borrar', false);
      const confirm = page.getByRole('dialog', { name: '¿Borrar la Lista?' });
      await confirm.getByText('Se borrará la Lista "Regalos". Tus Libros siguen en tu Biblioteca.').waitFor();
      await confirm.getByRole('button', { name: 'Cancelar' }).click();
      await confirm.waitFor({ state: 'detached' });
      assert.ok(liveList(auth, 'Regalos'));
      await menuOption(page, 'Regalos', 'Borrar', false);
      await page.getByRole('dialog', { name: '¿Borrar la Lista?' }).getByRole('button', { name: 'Borrar Lista' }).click();
      await page.getByRole('status').filter({ hasText: 'Se borró la Lista Regalos.' }).waitFor();
      await waitForAsync(async () => (await myLists(page).filter({ hasText: 'Regalos' }).count()) === 0);
      await waitFor(() => !liveList(auth, 'Regalos'));
      const deleted = listEntries(syncPushRequests).at(-1);
      assert.equal(deleted.op, 'delete');
      assert.deepEqual(Object.keys(deleted.columns), ['deleted_at']);

      // Another phone creates one: this one gets it with the download.
      serverList(auth, 'Club de los martes', 1);
      await page.reload();
      await myLists(page).filter({ hasText: 'Club de los martes' }).waitFor();

      // Two phones without network create the same name: the server refuses the second; it says
      // so here, and renaming it sends it again.
      await context.setOffline(true);
      await page.getByRole('button', { name: 'Crear una Lista', exact: true }).click();
      await nameSheet(page, 'Crear una Lista').getByRole('textbox', { name: 'Nombre' }).fill('Favoritos');
      await nameSheet(page, 'Crear una Lista').getByRole('button', { name: 'Guardar' }).click();
      await myLists(page).filter({ hasText: 'Favoritos' }).waitFor();
      serverList(auth, 'Favoritos', 2);
      await context.setOffline(false);
      const conflicted = myLists(page).filter({ hasText: 'Ya tienes otra Lista con este nombre en otro dispositivo.' });
      await conflicted.waitFor();
      await waitForAsync(async () => (await myLists(page).filter({ hasText: 'Favoritos' }).count()) === 2);
      await conflicted.getByRole('button', { name: 'Más opciones de la Lista Favoritos' }).click();
      await page.getByRole('dialog', { name: 'Favoritos', exact: true }).getByRole('button', { name: 'Renombrar' }).click();
      await nameSheet(page, 'Renombrar Lista').getByRole('textbox', { name: 'Nombre' }).fill('Favoritos de Ana');
      await nameSheet(page, 'Renombrar Lista').getByRole('button', { name: 'Guardar' }).click();
      await waitFor(() => liveList(auth, 'Favoritos de Ana'));
      await waitForAsync(async () => (await conflicted.count()) === 0);

      // The Libros stay in the Biblioteca with their Estado.
      await page.getByRole('button', { name: 'Volver', exact: true }).click();
      await page.getByRole('link', { name: /^Lo que no tiene nombre, de Piedad Bonnett, Estado: Leído/ }).waitFor();
      assert.equal(auth.serverRows.get(userBookId(auth.userId, CATALOG_BOOK.id)).status, 'read');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  it('online only at 1280 px: writes through sync_push with table lists; offline the actions are disabled', async () => {
    const { context, page, auth, errors, syncPushRequests } = await newPage(1280);
    serverList(auth, 'Para Regalar', 1);
    try {
      await seedSession(page);
      await page.goto(`${plainUrl}/biblioteca`);
      await page.getByRole('heading', { name: 'Biblioteca', level: 1 }).waitFor();
      assert.equal(await page.evaluate(() => globalThis.crossOriginIsolated), false);
      // An empty Biblioteca with Listas still opens them.
      await page.getByRole('link', { name: 'Mis Listas, 1 Lista: Para Regalar' }).click();
      await waitForPath(page, '/listas');
      await myLists(page).filter({ hasText: 'Para Regalar' }).waitFor();

      // Repeated (folded): refused before asking the server.
      await page.getByRole('button', { name: 'Crear una Lista', exact: true }).click();
      await nameSheet(page, 'Crear una Lista').getByRole('textbox', { name: 'Nombre' }).fill('PARA regalar');
      await nameSheet(page, 'Crear una Lista').getByRole('button', { name: 'Guardar' }).click();
      await nameSheet(page, 'Crear una Lista').getByText('Ya tienes una Lista con ese nombre.').waitFor();
      assert.equal(listEntries(syncPushRequests).length, 0);
      await nameSheet(page, 'Crear una Lista').getByRole('textbox', { name: 'Nombre' }).fill('Club');
      await nameSheet(page, 'Crear una Lista').getByRole('button', { name: 'Guardar' }).click();
      await myLists(page).filter({ hasText: 'Club' }).waitFor();
      assert.ok(liveList(auth, 'Club'));
      assert.deepEqual(syncPushRequests.at(-1).body.p_entries.map((entry) => [entry.table, entry.op]), [['lists', 'upsert']]);
      assert.deepEqual(await opfsEntries(page), []);

      // Renombrar and Borrar from the anchored menu.
      await menuOption(page, 'Club', 'Renombrar', true);
      await nameSheet(page, 'Renombrar Lista').getByRole('textbox', { name: 'Nombre' }).fill('Club de lectura');
      await nameSheet(page, 'Renombrar Lista').getByRole('button', { name: 'Guardar' }).click();
      await myLists(page).filter({ hasText: 'Club de lectura' }).waitFor();
      assert.ok(liveList(auth, 'Club de lectura'));
      await menuOption(page, 'Club de lectura', 'Borrar', true);
      await page.getByRole('dialog', { name: '¿Borrar la Lista?' }).getByRole('button', { name: 'Borrar Lista' }).click();
      await waitForAsync(async () => (await myLists(page).filter({ hasText: 'Club de lectura' }).count()) === 0);
      assert.equal(liveList(auth, 'Club de lectura'), undefined);
      assert.equal(syncPushRequests.at(-1).body.p_entries[0].op, 'delete');

      // Without connection nothing can be saved: disabled, pointing at the reason.
      const pushes = syncPushRequests.length;
      await context.setOffline(true);
      const reason = 'Sin conexión: no puedes guardar cambios ahora.';
      await page.getByText(reason).filter({ visible: true }).first().waitFor();
      const createButton = page.getByRole('button', { name: 'Crear una Lista', exact: true });
      assert.equal(await createButton.getAttribute('aria-disabled'), 'true');
      const describedBy = await createButton.getAttribute('aria-describedby');
      assert.equal(await page.locator(`[id="${describedBy}"]`).textContent(), reason);
      await createButton.click({ force: true });
      assert.equal(await nameSheet(page, 'Crear una Lista').count(), 0);
      await context.setOffline(false);
      assert.equal(syncPushRequests.length, pushes);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
});
