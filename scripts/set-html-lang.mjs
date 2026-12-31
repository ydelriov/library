#!/usr/bin/env node
/**
 * Sets lang="es-CO" on every exported web page so screen readers read the interface with
 * Spanish pronunciation (WCAG 3.1.1). Expo's static export writes lang="en", and a custom
 * app/+html.tsx stops Expo from injecting the bundle scripts, so the export is patched here.
 *
 * Usage: node scripts/set-html-lang.mjs [dir]   (default: dist)
 */
import fs from 'node:fs';
import path from 'node:path';

const LANG = 'es-CO';

export function setHtmlLang(html, lang = LANG) {
  if (/<html\b[^>]*\blang=/i.test(html)) {
    return html.replace(/(<html\b[^>]*\blang=)("[^"]*"|'[^']*')/i, `$1"${lang}"`);
  }
  return html.replace(/<html\b/i, `<html lang="${lang}"`);
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.name.endsWith('.html') ? [full] : [];
  });
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (invokedDirectly) {
  const dir = path.resolve(process.argv[2] ?? 'dist');
  const files = walk(dir);
  for (const file of files) fs.writeFileSync(file, setHtmlLang(fs.readFileSync(file, 'utf8')));
  console.log(`lang="${LANG}" en ${files.length} páginas de ${dir}`);
}
