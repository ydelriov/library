import assert from 'node:assert/strict';

import { storedBook, type BookRow } from './stored-book.ts';

// A row shaped like PostgREST's answer to BOOK_COLUMNS.
const ROW: BookRow = {
  id: '41149475-6937-55d4-8678-44aaea2d66b2',
  isbn13: '9789584271136',
  title: 'Lo que no tiene nombre',
  subtitle: null,
  publisher: 'Alfaguara',
  published_year: 2013,
  page_count: 136,
  cover_url: 'https://books.google.com/c.jpg',
  language: 'es',
  moderation_status: 'approved',
  created_by: null,
  deleted_at: null,
  book_authors: [
    { position: 2, authors: [{ name: 'Tercera' }] },
    { position: 0, authors: { name: 'Primera' } },
    { position: 1, authors: { name: 'Segundo' } },
    { position: 3, authors: null },
  ],
};

Deno.test('maps snake_case columns to the camelCase Libro, authors in position order', () => {
  assert.deepEqual(storedBook(ROW), {
    book: {
      id: ROW.id,
      isbn13: '9789584271136',
      title: 'Lo que no tiene nombre',
      subtitle: null,
      authors: ['Primera', 'Segundo', 'Tercera'],
      publisher: 'Alfaguara',
      publishedYear: 2013,
      pageCount: 136,
      coverUrl: 'https://books.google.com/c.jpg',
      language: 'es',
    },
    moderationStatus: 'approved',
    createdBy: null,
    deletedAt: null,
  });
});

Deno.test('keeps who may see it, and a row without embedded authors', () => {
  const stored = storedBook({
    ...ROW,
    moderation_status: 'pending',
    created_by: '22222222-2222-2222-2222-222222222222',
    deleted_at: '2026-12-31T10:00:00Z',
    book_authors: undefined,
  });
  assert.deepEqual(stored.book.authors, []);
  assert.equal(stored.moderationStatus, 'pending');
  assert.equal(stored.createdBy, '22222222-2222-2222-2222-222222222222');
  assert.equal(stored.deletedAt, '2026-12-31T10:00:00Z');
});
