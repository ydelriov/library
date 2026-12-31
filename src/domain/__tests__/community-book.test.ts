import { isPendingOwnBook, type CatalogBook } from '../catalog';
import { EMPTY_DRAFT, parseAuthors, validateDraft, validateDraftField } from '../community-book';

const draft = (overrides = {}) => ({ ...EMPTY_DRAFT, title: 'Cartas', author: 'Ana Pérez', ...overrides });

describe('validateDraftField', () => {
  it('requires title and author', () => {
    expect(validateDraftField('title', EMPTY_DRAFT)).toBe('required');
    expect(validateDraftField('author', draft({ author: '   ' }))).toBe('required');
    expect(validateDraftField('title', draft())).toBeNull();
  });

  it('limits lengths by code points', () => {
    expect(validateDraftField('title', draft({ title: '📚'.repeat(1000) }))).toBeNull();
    expect(validateDraftField('title', draft({ title: 'x'.repeat(1001) }))).toBe('too_long');
    expect(validateDraftField('author', draft({ author: 'x'.repeat(501) }))).toBe('too_long');
    expect(validateDraftField('publisher', draft({ publisher: 'x'.repeat(501) }))).toBe('too_long');
    expect(validateDraftField('publisher', draft())).toBeNull();
  });

  it('takes an empty ISBN, or a valid ISBN-10/13 with hyphens; refuses a wrong one', () => {
    expect(validateDraftField('isbn', draft())).toBeNull();
    expect(validateDraftField('isbn', draft({ isbn: '978-628-7641-01-3' }))).toBeNull();
    expect(validateDraftField('isbn', draft({ isbn: '958-42-7113-X' }))).toBeNull();
    expect(validateDraftField('isbn', draft({ isbn: '978-628-7641-01-0' }))).toBe('invalid_isbn');
    expect(validateDraftField('isbn', draft({ isbn: '978-628-xxx' }))).toBe('invalid_isbn');
  });

  it('takes pages from 1 to 100000, digits only', () => {
    for (const pages of ['', '1', '100000', ' 210 ']) expect(validateDraftField('pages', draft({ pages }))).toBeNull();
    for (const pages of ['0', '100001', '12.5', '-3', 'doce']) {
      expect(validateDraftField('pages', draft({ pages }))).toBe('invalid_pages');
    }
  });
});

describe('authors', () => {
  it('takes several names separated by commas, semicolons, «y» or «&»', () => {
    expect(parseAuthors(' Ana Pérez,  Luis Gómez y Marta Ruiz ; Yolanda & Iván ')).toEqual([
      'Ana Pérez',
      'Luis Gómez',
      'Marta Ruiz',
      'Yolanda',
      'Iván',
    ]);
    expect(parseAuthors(' , y ')).toEqual([]);
    expect(validateDraftField('author', draft({ author: Array.from({ length: 21 }, (_, i) => `A${i}`).join(', ') }))).toBe(
      'too_many',
    );
    expect(validateDraft(draft({ author: 'Ana y Luis' }))).toMatchObject({ ok: true, value: { authors: ['Ana', 'Luis'] } });
  });
});

describe('validateDraft', () => {
  it('returns the Libro trimmed, with the ISBN-13 and the pages as a number', () => {
    expect(
      validateDraft(draft({ title: '  Cartas   a un joven ', publisher: '  ', isbn: '978-628-7641-01-3', pages: '210' })),
    ).toEqual({
      ok: true,
      value: {
        title: 'Cartas a un joven',
        authors: ['Ana Pérez'],
        publisher: null,
        isbn13: '9786287641013',
        pageCount: 210,
      },
    });
  });

  it('returns every invalid field', () => {
    expect(validateDraft({ ...EMPTY_DRAFT, isbn: '123', pages: '0' })).toEqual({
      ok: false,
      errors: { title: 'required', author: 'required', isbn: 'invalid_isbn', pages: 'invalid_pages' },
    });
  });
});

describe('isPendingOwnBook', () => {
  const book: CatalogBook = {
    id: 'b',
    isbn13: null,
    title: 'Cartas',
    subtitle: null,
    authors: [],
    publisher: null,
    publishedYear: null,
    pageCount: null,
    coverUrl: null,
    language: null,
    moderationStatus: 'pending',
    createdBy: 'ABC',
  };

  it('is false when the Libro did not reach the Catálogo (in review or rejected)', () => {
    expect(isPendingOwnBook({ ...book, submitState: 'in_review' }, 'abc')).toBe(false);
    expect(isPendingOwnBook({ ...book, submitState: 'rejected' }, 'abc')).toBe(false);
  });

  it('is true only for the creator while pending', () => {
    expect(isPendingOwnBook(book, 'abc')).toBe(true);
    expect(isPendingOwnBook(book, 'other')).toBe(false);
    expect(isPendingOwnBook(book, null)).toBe(false);
    expect(isPendingOwnBook({ ...book, moderationStatus: 'approved' }, 'abc')).toBe(false);
    expect(isPendingOwnBook({ ...book, moderationStatus: undefined }, 'abc')).toBe(false);
  });
});
