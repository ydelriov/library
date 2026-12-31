import {
  AUTHOR_NAMESPACE,
  BOOK_NAMESPACE,
  USER_BOOK_NAMESPACE,
  authorIdFromName,
  bookIdFromIsbn13,
  isUuidV7,
  newBookId,
  normalizeAuthorName,
  userBookId,
} from '../ids';

// The full shared cases (tests/fixtures/ids-cases.json, also run by Deno) are in
// tests/shared-twins.test.ts: the layer rules keep src/ from importing tests/.
describe('bookIdFromIsbn13', () => {
  it.each([
    ['9780306406157', '4d2de942-0197-58c2-86cb-32585e3e96f4'],
    ['9789584271136', '41149475-6937-55d4-8678-44aaea2d66b2'],
  ])('%s → %s', (isbn13, id) => {
    expect(bookIdFromIsbn13(isbn13)).toBe(id);
  });

  it('is a UUID v5', () => {
    expect(bookIdFromIsbn13('9780306406157')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('refuses an ISBN that is not normalized', () => {
    for (const value of ['0306406152', '978-0-306-40615-7', '', ' 9780306406157']) {
      expect(() => bookIdFromIsbn13(value)).toThrow();
    }
  });
});

describe('authorIdFromName', () => {
  it.each([
    ['Gabriel García Márquez', '729d6bab-e6a5-5887-b0f2-cb54fcdd091c'],
    ['  gabriel   GARCÍA márquez ', '729d6bab-e6a5-5887-b0f2-cb54fcdd091c'],
    ['Piedad Bonnett', 'cf305995-3f10-521f-a163-4f766705c5df'],
  ])('«%s» → %s', (name, id) => {
    expect(authorIdFromName(name)).toBe(id);
  });

  it('keeps accents: García and Garcia are different names', () => {
    expect(authorIdFromName('Gabriel Garcia Marquez')).not.toBe(authorIdFromName('Gabriel García Márquez'));
  });

  it('refuses an empty name', () => {
    expect(() => authorIdFromName('   ')).toThrow();
  });

  it('normalizes spaces, case and Unicode form', () => {
    expect(normalizeAuthorName('  Piedad\u00a0  BONNETT ')).toBe('piedad bonnett');
  });
});

describe('userBookId', () => {
  const user = '8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f';
  const book = '41149475-6937-55d4-8678-44aaea2d66b2';

  it('is the UUID v5 of user and book', () => {
    expect(userBookId(user, book)).toBe('623ea0ab-d171-51f2-87ee-34fb3da4c8a7');
  });

  it('ignores the case of the ids', () => {
    expect(userBookId(user.toUpperCase(), book.toUpperCase())).toBe(userBookId(user, book));
  });

  it('differs per Reader and per Libro', () => {
    expect(userBookId(user, book)).not.toBe(userBookId('0f9e8d7c-6b5a-4938-8271-605f4e3d2c1b', book));
    expect(userBookId(user, book)).not.toBe(userBookId(user, '4d2de942-0197-58c2-86cb-32585e3e96f4'));
  });

  it('refuses empty ids or ids with the separator', () => {
    expect(() => userBookId('', book)).toThrow();
    expect(() => userBookId(user, ' ')).toThrow();
    expect(() => userBookId('a:b', book)).toThrow();
  });
});

describe('namespaces', () => {
  it('are fixed and different', () => {
    expect(BOOK_NAMESPACE).toBe('357b2334-a904-4d04-bd3e-5ed82ba0aa83');
    expect(AUTHOR_NAMESPACE).toBe('a6b5183c-d32d-46cc-8f4b-e158e12b7311');
    expect(USER_BOOK_NAMESPACE).toBe('5951e64e-367e-40eb-ac52-dedc480f62be');
    expect(new Set([BOOK_NAMESPACE, AUTHOR_NAMESPACE, USER_BOOK_NAMESPACE]).size).toBe(3);
  });
});

describe('newBookId (Libro without ISBN)', () => {
  it('is a lowercase UUID v7, different every time', () => {
    const ids = new Set(Array.from({ length: 50 }, () => newBookId()));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(isUuidV7(id)).toBe(true);
  });

  it('never looks like the id of a Libro with ISBN (v5)', () => {
    expect(isUuidV7(bookIdFromIsbn13('9780306406157'))).toBe(false);
    for (const value of ['', null, 42, newBookId().toUpperCase()]) expect(isUuidV7(value)).toBe(false);
  });
});
