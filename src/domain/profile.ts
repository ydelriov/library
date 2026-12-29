import type { CountryCode } from './countries';

/**
 * The Reader's profile (Supabase `public.profiles`, one row per Reader, created by
 * `accept_consent`). Kept on the device in the local database (Historia 1.7). Dates are ISO 8601
 * UTC strings; `fieldClock` maps a field name to the time it last changed (sync, Épica 2).
 */
export interface Profile {
  id: string;
  country: CountryCode;
  createdAt: string;
  clientUpdatedAt: string;
  fieldClock: Record<string, string>;
  serverSeq: number;
  deletedAt: string | null;
}
