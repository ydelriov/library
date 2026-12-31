import { isCountryCode } from '@/domain/countries';
import type { ReadingList } from '@/domain/list';
import { loanFromColumns } from '@/domain/loan';
import type { Profile } from '@/domain/profile';
import { isReadingStatus } from '@/domain/reading-status';
import type { UserBook } from '@/domain/user-book';

/** `client_updated_at` → `clientUpdatedAt`. */
export function snakeToCamel(name: string): string {
  return name.replace(/_([a-z0-9])/g, (_, char: string) => char.toUpperCase());
}

/** `clientUpdatedAt` → `client_updated_at`. */
export function camelToSnake(name: string): string {
  return name.replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`);
}

/** Renames every key of a row from `snake_case` to `camelCase` (values unchanged). */
export function keysToCamel(row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [snakeToCamel(key), value]));
}

/** Renames every key of an object from `camelCase` to `snake_case` (values unchanged). */
export function keysToSnake(value: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [camelToSnake(key), item]));
}

/** A `profiles` row in SQLite (JSON as text, dates as ISO text). */
export interface ProfileRow {
  id: string;
  country: string;
  created_at: string;
  client_updated_at: string;
  field_clock: string;
  server_seq: number;
  deleted_at: string | null;
}

function parseFieldClock(value: unknown): Record<string, string> | null {
  let parsed = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const entries = Object.entries(parsed);
  if (entries.some(([, item]) => typeof item !== 'string')) return null;
  return Object.fromEntries(entries) as Record<string, string>;
}

/**
 * A profile from a `snake_case` row: the SQLite row (`field_clock` as JSON text) or the Supabase
 * one (`field_clock` as an object). Null when the row is not a valid profile.
 */
export function profileFromRow(row: Record<string, unknown> | null | undefined): Profile | null {
  if (!row) return null;
  const value = keysToCamel(row);
  const fieldClock = parseFieldClock(value.fieldClock ?? '{}');
  const serverSeq = Number(value.serverSeq ?? 0);
  if (
    typeof value.id !== 'string' ||
    !isCountryCode(value.country) ||
    typeof value.createdAt !== 'string' ||
    typeof value.clientUpdatedAt !== 'string' ||
    fieldClock === null ||
    !Number.isSafeInteger(serverSeq) ||
    (value.deletedAt !== null && value.deletedAt !== undefined && typeof value.deletedAt !== 'string')
  ) {
    return null;
  }
  return {
    id: value.id,
    country: value.country,
    createdAt: value.createdAt,
    clientUpdatedAt: value.clientUpdatedAt,
    fieldClock,
    serverSeq,
    deletedAt: (value.deletedAt as string | null | undefined) ?? null,
  };
}

/** The SQLite row of a profile. */
export function profileToRow(profile: Profile): ProfileRow {
  const row = keysToSnake({ ...profile, fieldClock: JSON.stringify(profile.fieldClock) });
  return row as unknown as ProfileRow;
}

/**
 * A Libro of the Biblioteca from a `snake_case` `user_books` row (`field_clock` as JSON text or as
 * an object). Null when the row is not valid.
 */
export function userBookFromRow(row: Record<string, unknown> | null | undefined): UserBook | null {
  if (!row) return null;
  const value = keysToCamel(row);
  const fieldClock = parseFieldClock(value.fieldClock ?? '{}');
  const serverSeq = Number(value.serverSeq ?? 0);
  if (
    typeof value.id !== 'string' ||
    typeof value.userId !== 'string' ||
    typeof value.bookId !== 'string' ||
    !isReadingStatus(value.status) ||
    typeof value.createdAt !== 'string' ||
    typeof value.clientUpdatedAt !== 'string' ||
    fieldClock === null ||
    !Number.isSafeInteger(serverSeq) ||
    (value.deletedAt !== null && value.deletedAt !== undefined && typeof value.deletedAt !== 'string')
  ) {
    return null;
  }
  return {
    id: value.id,
    userId: value.userId,
    bookId: value.bookId,
    status: value.status,
    createdAt: value.createdAt,
    clientUpdatedAt: value.clientUpdatedAt,
    fieldClock,
    serverSeq,
    deletedAt: (value.deletedAt as string | null | undefined) ?? null,
    loan: loanFromColumns(value.loanedTo, value.loanedSince),
  };
}

/**
 * A Lista from a `snake_case` `lists` row (SQLite, or Supabase with `field_clock` as an object).
 * Null when the row is not valid.
 */
export function listFromRow(row: Record<string, unknown> | null | undefined): ReadingList | null {
  if (!row) return null;
  const value = keysToCamel(row);
  const fieldClock = parseFieldClock(value.fieldClock ?? '{}');
  const serverSeq = Number(value.serverSeq ?? 0);
  if (
    typeof value.id !== 'string' ||
    typeof value.userId !== 'string' ||
    typeof value.name !== 'string' ||
    value.name.trim() === '' ||
    typeof value.createdAt !== 'string' ||
    typeof value.clientUpdatedAt !== 'string' ||
    fieldClock === null ||
    !Number.isSafeInteger(serverSeq) ||
    (value.deletedAt !== null && value.deletedAt !== undefined && typeof value.deletedAt !== 'string')
  ) {
    return null;
  }
  return {
    id: value.id,
    userId: value.userId,
    name: value.name,
    createdAt: value.createdAt,
    clientUpdatedAt: value.clientUpdatedAt,
    fieldClock,
    serverSeq,
    deletedAt: (value.deletedAt as string | null | undefined) ?? null,
  };
}
