#!/usr/bin/env node
// Local preview of the static web export (`npm run web:build`), served like Cloudflare Pages:
// the headers come from public/_headers (the same file Cloudflare reads), `/sign-in` serves
// `sign-in.html`, and an unknown path gets `404.html` with status 404 or, when the export has no
// `404.html` (Expo writes `+not-found.html`), `index.html` with status 200 as Cloudflare's
// single-page-app fallback does; Expo Router then shows its not-found screen in the browser.
//
// With `--no-headers` it serves no headers at all, like GitHub Pages: the page is then not
// `crossOriginIsolated` (as in Safari/WebKit) and the app runs online only, without SQLite.
//
// Usage: npm run web:serve [-- --port 4173] [--dir dist] [--no-headers]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * Parses a Cloudflare Pages `_headers` file: a URL pattern on its own line, then indented
 * `Name: value` lines. Lines starting with `#` are comments. Patterns support `*` (any text) and `:name`
 * placeholders (one path segment), like Cloudflare.
 * @returns {{ pattern: string, test: (pathname: string) => boolean, headers: [string, string][] }[]}
 */
export function parseHeadersFile(text) {
  const rules = [];
  let current = null;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine;
    // Only whole-line comments, like Cloudflare: `#` inside a value is kept.
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      const pattern = line.trim();
      const source = pattern
        .split(/(\*|:[A-Za-z_][A-Za-z0-9_]*)/)
        .map((part) => {
          if (part === '*') return '.*';
          if (part.startsWith(':')) return '[^/]+';
          return part.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
        })
        .join('');
      const regex = new RegExp(`^${source}$`);
      current = { pattern, test: (pathname) => regex.test(pathname), headers: [] };
      rules.push(current);
      continue;
    }
    const separator = line.indexOf(':');
    if (!current || separator === -1) {
      throw new Error(`_headers: unexpected line "${rawLine.trim()}"`);
    }
    current.headers.push([line.slice(0, separator).trim(), line.slice(separator + 1).trim()]);
  }
  return rules;
}

/** Headers that apply to a path: every matching rule, in file order. */
export function headersFor(rules, pathname) {
  const result = {};
  for (const rule of rules) {
    if (!rule.test(pathname)) continue;
    for (const [name, value] of rule.headers) result[name] = value;
  }
  return result;
}

function isFile(file) {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

/** Resolves a URL path to a file in `dir` the way Cloudflare Pages serves a static site. */
function resolveFile(dir, pathname) {
  const relative = path.normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, '');
  const base = path.join(dir, relative);
  if (base !== dir && !base.startsWith(dir + path.sep)) return null;
  const candidates = [base, path.join(base, 'index.html'), `${base.replace(/[/\\]$/, '')}.html`];
  return candidates.find(isFile) ?? null;
}

/**
 * Creates (without starting) the preview server. `headersFile: null` serves without the `_headers`
 * rules (GitHub Pages, which cannot send COOP/COEP).
 * @param {{ dir?: string, headersFile?: string | null }} [options]
 */
export function createWebServer({
  dir = path.join(ROOT, 'dist'),
  headersFile = path.join(ROOT, 'public', '_headers'),
} = {}) {
  const root = path.resolve(dir);
  const rules = headersFile ? parseHeadersFile(fs.readFileSync(headersFile, 'utf8')) : [];

  return http.createServer((req, res) => {
    let pathname;
    try {
      pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
      decodeURIComponent(pathname);
    } catch {
      res.writeHead(400).end('Bad request');
      return;
    }
    for (const [name, value] of Object.entries(headersFor(rules, pathname))) {
      res.setHeader(name, value);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }

    // Cloudflare reads _headers but never serves it.
    let file = pathname === '/_headers' ? null : resolveFile(root, pathname);
    let status = 200;
    if (pathname === '/_headers') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    if (!file && isFile(path.join(root, '404.html'))) {
      status = 404;
      file = path.join(root, '404.html');
    } else if (!file && isFile(path.join(root, 'index.html'))) {
      file = path.join(root, 'index.html');
    }
    if (!file) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    res.writeHead(status, {
      'Content-Type': CONTENT_TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(file);
    stream.on('error', () => {
      // Headers are already sent: end the response instead of crashing the server.
      res.destroy();
    });
    stream.pipe(res);
  });
}

function readOption(args, name, fallback) {
  const index = args.indexOf(`--${name}`);
  return index !== -1 && args[index + 1] ? args[index + 1] : fallback;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2);
  const rawPort = readOption(args, 'port', process.env.PORT ?? '4173');
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(`Puerto no válido: "${rawPort}". Usa un número entre 0 y 65535.`);
    process.exit(1);
  }
  const dir = path.resolve(ROOT, readOption(args, 'dir', 'dist'));
  if (!fs.existsSync(path.join(dir, 'index.html'))) {
    console.error(`No hay export web en ${dir}. Ejecuta primero: npm run web:build`);
    process.exit(1);
  }
  const withHeaders = !args.includes('--no-headers');
  const server = createWebServer({ dir, headersFile: withHeaders ? undefined : null });
  server.on('error', (error) => {
    console.error(
      error.code === 'EADDRINUSE'
        ? `El puerto ${port} ya está en uso. Prueba con otro: npm run web:serve -- --port 5000`
        : `No se pudo iniciar la vista previa: ${error.message}`,
    );
    process.exit(1);
  });
  server.listen(port, () => {
    console.log(
      withHeaders
        ? `Vista previa web en http://localhost:${port} (encabezados de public/_headers)`
        : `Vista previa web en http://localhost:${port} (sin encabezados, como GitHub Pages: solo en línea)`,
    );
  });
}
