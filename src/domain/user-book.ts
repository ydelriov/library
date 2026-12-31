import type { Loan } from './loan';
import type { ReadingStatus } from './reading-status';

/**
 * A Libro in the Reader's Biblioteca (`user_books`, one row per Reader and Libro, AD-7). The id is
 * deterministic (src/domain/ids.ts `userBookId`): saving the same Libro again finds the same row,
 * and a row with `deletedAt` comes back with a `restore`. Dates are ISO 8601 UTC strings;
 * `fieldClock` maps each column to the time it last changed on this phone (AD-3).
 */
export interface UserBook {
  id: string;
  userId: string;
  bookId: string;
  status: ReadingStatus;
  createdAt: string;
  clientUpdatedAt: string;
  fieldClock: Record<string, string>;
  serverSeq: number;
  deletedAt: string | null;
  /**
   * Prestado (Historia 3.1): who has it and since when, or null. Kept as it was written; shown
   * only while the Estado is Tengo, Leyendo or Leído (src/domain/loan.ts `canBeLoaned`).
   */
  loan: Loan | null;
}

/** A row of the Biblioteca: the Reader's Libro and what the Fila de libro shows of it. */
export interface LibraryEntry {
  userBook: UserBook;
  title: string;
  /** In order; may be empty. */
  authors: string[];
  publishedYear: number | null;
  coverUrl: string | null;
  /** BCP 47 language of the title, or null. */
  language: string | null;
}
