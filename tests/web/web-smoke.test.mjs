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

async function newPage(width = 1440) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(`${SUPABASE_URL}/**`, (route) =>
    route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*' } }),
  );
  return { context, page, errors };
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
    for (const file of ['index.html', 'sign-in.html', '_headers']) {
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

  it('is cross-origin isolated and shows the sign-in screen', async () => {
    const { context, page, errors } = await newPage();
    try {
      await page.goto(`${baseUrl}/`);
      const google = page.getByRole('button', { name: 'Continuar con Google' });
      await google.waitFor();
      assert.equal(await page.evaluate(() => globalThis.crossOriginIsolated), true);
      assert.equal(new URL(page.url()).pathname, '/sign-in');

      // Google: visible, dimmed, announcing and showing its message; Apple: hidden.
      assert.equal(
        await google.getAttribute('aria-label'),
        'Continuar con Google. Pronto podrás entrar desde la web',
      );
      assert.equal(
        await google.evaluate((element) => getComputedStyle(element).backgroundColor),
        'rgb(140, 140, 140)',
      );
      assert.ok(await page.getByText('Pronto podrás entrar desde la web', { exact: true }).isVisible());
      assert.equal(await page.getByRole('button', { name: 'Continuar con Apple' }).count(), 0);

      // Pressing it calls nothing: no request, no popup, no navigation and no error.
      const requests = [];
      page.on('request', (request) => requests.push(request.url()));
      const popups = [];
      page.on('popup', (popup) => popups.push(popup));
      await google.click();
      await google.press('Enter');
      await page.waitForTimeout(300);
      assert.deepEqual(requests, []);
      assert.deepEqual(popups, []);
      assert.equal(new URL(page.url()).pathname, '/sign-in');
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
      assert.match(focused.label ?? '', /^Continuar con Google/);
      assert.notEqual(focused.outlineStyle, 'none');
      assert.ok(focused.outlineWidth >= 3, `outline ${focused.outlineWidth}px`);
    } finally {
      await context.close();
    }
  });

  it('keeps the session in localStorage and removes it on sign-out', async () => {
    const { context, page } = await newPage();
    try {
      const now = Math.floor(Date.now() / 1000);
      const session = {
        access_token: 'smoke-access-token',
        refresh_token: 'smoke-refresh-token',
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: now + 3600,
        user: { id: 'smoke-user', aud: 'authenticated', role: 'authenticated' },
      };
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
