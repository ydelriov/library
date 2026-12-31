/**
 * @jest-environment node
 */
/// <reference types="node" />
// Historia 3.2: the longest Lista name is the same everywhere — the app (LIST_NAME_MAX), the
// server's check and sync_apply_list (Postgres migration), the local triggers (SQLite 0006) — and
// the error text says it from LIST_NAME_MAX.
import fs from 'node:fs';
import path from 'node:path';

import { migration0006 } from '../src/data/db/migrations/0006-lists';
import { LIST_NAME_MAX } from '../src/domain/list';
import esCO from '../src/i18n/locales/es-CO.json';

const migrations = path.resolve(__dirname, '../supabase/migrations');
const listsSql = fs.readFileSync(
  path.join(migrations, fs.readdirSync(migrations).find((name) => name.endsWith('_lists.sql'))!),
  'utf8',
);

it('the Postgres migration limits name to LIST_NAME_MAX characters (check and sync_apply_list)', () => {
  const limits = [...listsSql.matchAll(/between 1 and (\d+)/g)].map((match) => Number(match[1]));
  expect(limits.length).toBeGreaterThanOrEqual(2);
  expect(new Set(limits)).toEqual(new Set([LIST_NAME_MAX]));
});

it('the SQLite triggers use the same limit', () => {
  const limits = [...migration0006.sql.matchAll(/BETWEEN 1 AND (\d+)/g)].map((match) => Number(match[1]));
  expect(limits).toEqual([LIST_NAME_MAX, LIST_NAME_MAX]);
});

it('the «too long» message takes the limit from LIST_NAME_MAX', () => {
  expect(esCO.lists.problem.name_too_long).toContain('{{max}}');
});
