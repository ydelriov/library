// Chips de filtro of the Biblioteca: counts and filtered list from the same read, and the chip
// remembered per Reader during the app session (Historia 2.7).
import type { ReadingStatus } from '@/domain/reading-status';
import type { LibraryEntry } from '@/domain/user-book';

import {
  countByStatus,
  filterEntries,
  inFilter,
  isLoaned,
  LIBRARY_FILTERS,
  rememberedFilter,
  rememberFilter,
  resetRememberedFilters,
  selectLibrary,
} from '../library-filter';

function entry(id: string, status: ReadingStatus): LibraryEntry {
  return {
    userBook: {
      id,
      userId: 'u',
      bookId: `b-${id}`,
      status,
      createdAt: '2026-12-30T10:00:00.000Z',
      clientUpdatedAt: '2026-12-30T10:00:00.000Z',
      fieldClock: {},
      serverSeq: 0,
      deletedAt: null,
      loan: null,
    },
    title: `Libro ${id}`,
    authors: [],
    publishedYear: null,
    coverUrl: null,
    language: null,
  };
}

const ENTRIES = [entry('1', 'want'), entry('2', 'read'), entry('3', 'want'), entry('4', 'reading')];

afterEach(() => resetRememberedFilters());

describe('library filter', () => {
  it('offers «Todos» first, then the five Estados in order, then «Prestados» (Historia 3.1)', () => {
    expect(LIBRARY_FILTERS).toEqual(['all', 'want', 'own', 'reading', 'read', 'abandoned', 'loaned']);
  });

  it('counts every chip, Estados without Libros with 0', () => {
    expect(countByStatus(ENTRIES)).toEqual({ all: 4, want: 2, own: 0, reading: 1, read: 1, abandoned: 0, loaned: 0 });
    expect(countByStatus([])).toEqual({ all: 0, want: 0, own: 0, reading: 0, read: 0, abandoned: 0, loaned: 0 });
  });

  it('filters keeping the list order', () => {
    expect(filterEntries(ENTRIES, 'want').map((item) => item.userBook.id)).toEqual(['1', '3']);
    expect(filterEntries(ENTRIES, 'all').map((item) => item.userBook.id)).toEqual(['1', '2', '3', '4']);
    expect(filterEntries(ENTRIES, 'abandoned')).toEqual([]);
  });

  it('gives counts and list from the same read, so they always agree', () => {
    for (const filter of LIBRARY_FILTERS) {
      const { counts, visible } = selectLibrary(ENTRIES, filter);
      expect(visible).toHaveLength(counts[filter]);
    }
  });

  it('a Libro that changes Estado leaves its chip and joins the other one', () => {
    const changed = ENTRIES.map((item) => (item.userBook.id === '1' ? entry('1', 'read') : item));
    const { counts, visible } = selectLibrary(changed, 'want');
    expect(visible.map((item) => item.userBook.id)).toEqual(['3']);
    expect(counts).toMatchObject({ want: 1, read: 2, all: 4 });
  });

  it('«Prestados» lists the Libros with a Prestado in Tengo, Leyendo or Leído only (Historia 3.1)', () => {
    const ana = { to: 'Ana', since: '2026-12-30' };
    const loaned = (item: LibraryEntry) => ({ ...item, userBook: { ...item.userBook, loan: ana } });
    const entries = [loaned(entry('1', 'read')), entry('2', 'read'), loaned(entry('3', 'want')), loaned(entry('4', 'own'))];
    expect(filterEntries(entries, 'loaned').map((item) => item.userBook.id)).toEqual(['1', '4']);
    expect(countByStatus(entries).loaned).toBe(2);
    expect(isLoaned(entries[2])).toBe(false);
    // A Libro moved to Quiero leaves «Prestados»; between Tengo, Leyendo and Leído it stays.
    expect(inFilter('loaned', 'want', true)).toBe(false);
    expect(inFilter('loaned', 'reading', true)).toBe(true);
    expect(inFilter('loaned', 'reading', false)).toBe(false);
    rememberFilter('u1', 'loaned');
    expect(rememberedFilter('u1')).toBe('loaned');
  });

  it('remembers the chip per Reader, «Todos» by default', () => {
    expect(rememberedFilter('a')).toBe('all');
    rememberFilter('a', 'read');
    rememberFilter('b', 'want');
    expect(rememberedFilter('a')).toBe('read');
    expect(rememberedFilter('b')).toBe('want');
    expect(rememberedFilter(null)).toBe('all');
    rememberFilter(null, 'own');
    expect(rememberedFilter(null)).toBe('all');
  });
});
