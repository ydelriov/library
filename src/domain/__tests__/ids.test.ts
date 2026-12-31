import {
  AUTHOR_NAMESPACE,
  BOOK_NAMESPACE,
  authorIdFromName,
  bookIdFromIsbn13,
  normalizeAuthorName,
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

describe('namespaces', () => {
  it('are fixed and different', () => {
    expect(BOOK_NAMESPACE).toBe('357b2334-a904-4d04-bd3e-5ed82ba0aa83');
    expect(AUTHOR_NAMESPACE).toBe('a6b5183c-d32d-46cc-8f4b-e158e12b7311');
  });
});
