import type { ReadingStatus } from './reading-status';

/**
 * The Prestado mark of a Libro (FR-10, Historia 3.1): a private note of who has it and since when.
 * Two columns of `user_books` (`loaned_to`, `loaned_since`), both set or both null. The name is
 * personal data: it never goes to analytics, logs or error reports (only ids and codes).
 */
export interface Loan {
  /** Who has it, cleaned (see cleanLoanName): 1 to LOAN_NAME_MAX characters. */
  to: string;
  /** Since when: a calendar date `YYYY-MM-DD`, never after today. */
  since: string;
}

/** The Estados in which a Libro can be Prestado (the Fila Prestado shows only in these). */
export const LOANABLE_STATUSES: readonly ReadingStatus[] = ['own', 'reading', 'read'];

/** The longest name «¿A quién?» accepts, in characters (after cleaning). */
export const LOAN_NAME_MAX = 100;

/** Whether a Libro in this Estado can be Prestado (Tengo, Leyendo, Leído). */
export function canBeLoaned(status: ReadingStatus): boolean {
  return LOANABLE_STATUSES.includes(status);
}

/** «¿A quién?» as it is kept: spaces at both ends removed and runs of spaces (or new lines) as one. */
export function cleanLoanName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Whether `value` is a real calendar date written `YYYY-MM-DD` (not 2026-02-30). */
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** The phone's local calendar date of `date` as `YYYY-MM-DD` (the Reader's «hoy»). */
export function localDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The calendar day `days` after `date` (`YYYY-MM-DD`). */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** Why a Prestado cannot be saved (each is said under its field). */
export type LoanProblem = 'name_required' | 'name_too_long' | 'date_invalid' | 'date_future';

/**
 * Checks what the Reader wrote in the Hoja «Prestado»: the cleaned name (1 to LOAN_NAME_MAX
 * characters) and a real date not after `today` (`YYYY-MM-DD`, the phone's local date) plus
 * `slackDays` (the repositories allow 1, like the server: a phone east of UTC). A date equal to the
 * stored one (`stored`, unchanged) is always accepted, even if it is «tomorrow» here (written by a
 * phone in another time zone). Returns the Prestado to save, or the problem of each field.
 */
export function validateLoan(
  input: { to: string; since: string },
  today: string,
  options: { stored?: string | null; slackDays?: number } = {},
): { ok: true; loan: Loan } | { ok: false; name: LoanProblem | null; date: LoanProblem | null } {
  const to = cleanLoanName(input.to);
  let name: LoanProblem | null = null;
  if (to === '') name = 'name_required';
  else if ([...to].length > LOAN_NAME_MAX) name = 'name_too_long';
  let date: LoanProblem | null = null;
  if (!isCalendarDate(input.since)) date = 'date_invalid';
  else if (input.since !== options.stored && input.since > addDays(today, options.slackDays ?? 0)) date = 'date_future';
  if (name || date) return { ok: false, name, date };
  return { ok: true, loan: { to, since: input.since } };
}

/**
 * The Prestado of a stored row (`loaned_to`, `loaned_since`), or null when there is none or the
 * pair is not valid (one without the other, a bad date): never shown half.
 */
export function loanFromColumns(loanedTo: unknown, loanedSince: unknown): Loan | null {
  if (typeof loanedTo !== 'string' || typeof loanedSince !== 'string') return null;
  // Postgres may answer a date with a time part in some clients: only the date counts.
  const since = loanedSince.slice(0, 10);
  // As stored (already clean: the server and the local triggers refuse anything else).
  if (loanedTo.trim() === '' || !isCalendarDate(since)) return null;
  return { to: loanedTo, since };
}

/**
 * What the Ficha and the Biblioteca say of a Prestado's date («desde el 3 de enero»): the day, the
 * month (1–12) and the year only when it is not the current one («3 de enero de 2025»). The words
 * come from i18n.
 */
export function loanDateParts(since: string, today: string): { day: number; month: number; year: number | null } {
  const [year, month, day] = since.split('-').map(Number);
  const currentYear = Number(today.slice(0, 4));
  return { day, month, year: year === currentYear ? null : year };
}

/** Whether two Prestados are the same (or both none). */
export function sameLoan(a: Loan | null, b: Loan | null): boolean {
  return a === null || b === null ? a === b : a.to === b.to && a.since === b.since;
}
