/**
 * The Estado of a Libro in the Reader's Biblioteca (AD-7): exactly one per Libro, stored only as
 * one of these codes. The labels («Quiero», «Tengo»…) live in i18n (`status.<code>`), never here.
 * Order: the order the Selector de Estado shows them.
 */
export const READING_STATUSES = ['want', 'own', 'reading', 'read', 'abandoned'] as const;

export type ReadingStatus = (typeof READING_STATUSES)[number];

/** Whether an untrusted value (a database row, a URL parameter) is a known Estado code. */
export function isReadingStatus(value: unknown): value is ReadingStatus {
  return (READING_STATUSES as readonly unknown[]).includes(value);
}
