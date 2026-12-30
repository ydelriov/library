// Web smoke test (`npm run test:web`): exports the static site, serves it with the same headers as
// Cloudflare Pages (scripts/serve-web.mjs + public/_headers) and checks it in headless Chromium.
// A second server sends no headers, like GitHub Pages: the page is not `crossOriginIsolated` (as in
// Safari) and the app runs online only, without SQLite (Historia 1.7).
// Runs with node:test, not Jest: it builds the whole site and drives a real browser.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';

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
 * the `accept-consent` Edge Function — `ok` (204, the profile then exists) or `offline`. All of them
 * can change mid-test.
 */
async function newPage(width = 1440, options = {}) {
  const auth = {
    authorize: 'code',
    token: 'session',
    userId: 'smoke-user',
    profile: 'exists',
    countries: {},
    consent: 'ok',
    ...options,
  };
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  await routeSupabase(page, auth);
  return { context, page, auth, ...page.requests };
}

/** Simulates Supabase for one page (see newPage); a second tab of the same context calls it too. */
async function routeSupabase(page, auth) {
  const errors = [];
  const authorizeRequests = [];
  const tokenRequests = [];
  const profileRequests = [];
  const consentRequests = [];
  page.requests = { errors, authorizeRequests, tokenRequests, profileRequests, consentRequests };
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

/** The home screen's link to Perfil: visible only signed in with the onboarding completed. */
function profileLink(page) {
  return page.getByRole('link', { name: 'Perfil' });
}

/** Signs out from Perfil and waits for the sign-in screen. */
async function signOutFromProfile(page) {
  await profileLink(page).click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await page.getByRole('button', { name: 'Continuar con Google' }).waitFor();
}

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
    for (const file of ['index.html', 'sign-in.html', 'onboarding.html', 'profile.html', 'privacidad.html']) {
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
      'profile.html',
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

      // Both active (not the dimmed disabled color), no "coming soon" text, no message.
      for (const button of [google, apple]) {
        assert.equal(
          await button.evaluate((element) => getComputedStyle(element).backgroundColor),
          'rgb(26, 26, 26)',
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
      const heading = page.getByRole('heading', { name: 'Biblioteca' });
      await heading.waitFor();
      const box = await heading.evaluate((element) => {
        const rect = element.parentElement.getBoundingClientRect();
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
      for (const pathname of ['/', '/profile', '/sign-in']) {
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
      await page.getByRole('button', { name: 'Volver' }).click();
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
      await page.getByRole('button', { name: 'Volver' }).click();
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
      assert.equal(new URL(page.url()).pathname, '/profile');
      await page.getByRole('link', { name: 'privacidad@example.com' }).waitFor();
      await page.getByRole('button', { name: 'Cerrar sesión' }).waitFor();

      await page.getByRole('link', { name: 'Política de privacidad' }).click();
      await page.getByRole('heading', { name: 'Política de privacidad' }).waitFor();
      await page.getByRole('button', { name: 'Volver' }).click();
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
const TAB_LOCKED_TITLE = 'La app ya está abierta en otra pestaña';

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

      // Back home and into Perfil again, now offline: Perfil reads Supabase again and fails.
      auth.profile = 'offline';
      await page.getByRole('button', { name: 'Volver' }).click();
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
