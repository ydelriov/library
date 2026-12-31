/**
 * @jest-environment node
 */
/// <reference types="node" />
// Historia 3.1: the longest Prestado name is the same everywhere — the app (LOAN_NAME_MAX), the
// server's constraint and check (Postgres migration), the local triggers (SQLite 0005) — and the
// error text says it from LOAN_NAME_MAX.
import fs from 'node:fs';
import path from 'node:path';

import { migration0005 } from '../src/data/db/migrations/0005-loans';
import { LOAN_NAME_MAX } from '../src/domain/loan';
import esCO from '../src/i18n/locales/es-CO.json';

const migrations = path.resolve(__dirname, '../supabase/migrations');
const loansSql = fs.readFileSync(
  path.join(migrations, fs.readdirSync(migrations).find((name) => name.endsWith('_loans.sql'))!),
  'utf8',
);

it('the Postgres migration limits loaned_to to LOAN_NAME_MAX characters (constraint and sync_apply_user_book)', () => {
  const limits = [...loansSql.matchAll(/between 1 and (\d+)/g)].map((match) => Number(match[1]));
  expect(limits.length).toBeGreaterThanOrEqual(2);
  expect(new Set(limits)).toEqual(new Set([LOAN_NAME_MAX]));
});

it('the SQLite triggers use the same limit', () => {
  const limits = [...migration0005.sql.matchAll(/BETWEEN 1 AND (\d+)/g)].map((match) => Number(match[1]));
  expect(limits).toEqual([LOAN_NAME_MAX, LOAN_NAME_MAX]);
});

it('the «too long» message takes the limit from LOAN_NAME_MAX', () => {
  expect(esCO.loan.problem.name_too_long).toContain('{{max}}');
});
