// Web smoke test (`npm run test:web`): exports the static site, serves it with the same headers as
// Cloudflare Pages (scripts/serve-web.mjs + public/_headers) and checks it in headless Chromium.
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
 * exchange — `session`, `invalid` (400) or `offline` (network failure). Both can change mid-test.
 */
async function newPage(width = 1440, auth = { authorize: 'code', token: 'session' }) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  const authorizeRequests = [];
  const tokenRequests = [];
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
          body: JSON.stringify(fakeSession()),
        });
      }
      return;
    }
    await route.fulfill({ status: 204, headers: CORS });
  });
  return { context, page, errors, auth, authorizeRequests, tokenRequests };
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

  server = createWebServer({ dir: OUT });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  await new Promise((resolve) => (server ? server.close(resolve) : resolve()));
  fs.rmSync(OUT, { recursive: true, force: true });
});

describe('static export', () => {
  it('writes one HTML file per route and copies _headers', () => {
    for (const file of ['index.html', 'sign-in.html', 'auth-callback.html', '_headers']) {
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
      const session = fakeSession();
      await page.addInitScript(
        ([key, value]) => {
          if (!sessionStorage.getItem('seeded')) {
            localStorage.setItem(key, value);
            sessionStorage.setItem('seeded', '1');
          }
        },
        [SESSION_KEY, JSON.stringify(session)],
      );
      await page.goto(`${baseUrl}/`);
      const signOut = page.getByRole('button', { name: 'Cerrar sesión' });
      await signOut.waitFor();
      await signOut.click();
      await page.getByRole('button', { name: 'Continuar con Google' }).waitFor();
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
        const signOut = page.getByRole('button', { name: 'Cerrar sesión' });
        await signOut.waitFor();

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

        await signOut.click();
        await page.getByRole('button', { name: 'Continuar con Google' }).waitFor();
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
      await page.getByRole('button', { name: 'Cerrar sesión' }).waitFor();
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
      await page.getByRole('button', { name: 'Cerrar sesión' }).waitFor();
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
      await page.getByRole('button', { name: 'Cerrar sesión' }).waitFor();

      // Signed in: the spent code fails, the stored session lets the Reader in.
      auth.token = 'invalid';
      await page.goto(`${baseUrl}/auth-callback?code=smoke-code-1`);
      await waitForPath(page, '/');
      await page.getByRole('button', { name: 'Cerrar sesión' }).waitFor();

      // Signed out: back to the sign-in screen with the generic message.
      await page.getByRole('button', { name: 'Cerrar sesión' }).click();
      await page.getByRole('button', { name: 'Continuar con Google' }).waitFor();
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
