import { READING_STATUSES, type ReadingStatus } from '@/domain/reading-status';
import type { LibraryEntry } from '@/domain/user-book';

/** A Chip de filtro of the Biblioteca: every Libro, or the Libros in one Estado. */
export type LibraryFilter = 'all' | ReadingStatus;

/** The chips in order: «Todos» first, then the Estados in the Selector's order. */
export const LIBRARY_FILTERS: readonly LibraryFilter[] = ['all', ...READING_STATUSES];

export type LibraryCounts = Record<LibraryFilter, number>;

/** How many Libros each chip has (Estados with none count 0), from the list the screen shows. */
export function countByStatus(entries: readonly LibraryEntry[]): LibraryCounts {
  const counts = Object.fromEntries(LIBRARY_FILTERS.map((filter) => [filter, 0])) as LibraryCounts;
  for (const entry of entries) {
    counts.all += 1;
    counts[entry.userBook.status] += 1;
  }
  return counts;
}

/** The Libros of a chip, in the list's order. */
export function filterEntries(entries: readonly LibraryEntry[], filter: LibraryFilter): LibraryEntry[] {
  return filter === 'all' ? [...entries] : entries.filter((entry) => entry.userBook.status === filter);
}

/**
 * The chips and the list of one read of the Biblioteca: counts and filtered list come from the same
 * entries, so they never disagree (no extra query).
 */
export function selectLibrary(
  entries: readonly LibraryEntry[],
  filter: LibraryFilter,
): { counts: LibraryCounts; visible: LibraryEntry[] } {
  return { counts: countByStatus(entries), visible: filterEntries(entries, filter) };
}

// The chosen chip of each Reader, kept in memory while the app runs (EXPERIENCE.md § Chip de
// filtro: remembered when coming back to the tab). Not stored: a new app session starts in «Todos».
const remembered = new Map<string, LibraryFilter>();

/** The chip the Reader chose last in this app session, or «Todos». */
export function rememberedFilter(userId: string | null): LibraryFilter {
  return (userId && remembered.get(userId)) || 'all';
}

/** Remembers the Reader's chip for the rest of the app session. */
export function rememberFilter(userId: string | null, filter: LibraryFilter): void {
  if (userId) remembered.set(userId, filter);
}

/** Forgets every remembered chip (tests). */
export function resetRememberedFilters(): void {
  remembered.clear();
}
