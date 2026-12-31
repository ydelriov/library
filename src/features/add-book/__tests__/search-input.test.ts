import { classifySearch } from '../search-input';

describe('classifySearch', () => {
  it.each(['', '   '])('«%s» is empty', (raw) => {
    expect(classifySearch(raw)).toEqual({ kind: 'empty' });
  });

  it.each([
    ['9789584271136', '9789584271136'],
    ['958-42-7113-X', '9789584271136'],
    ['ISBN 978 958 42 7113 6', '9789584271136'],
  ])('«%s» is the ISBN %s', (raw, isbn13) => {
    expect(classifySearch(raw)).toEqual({ kind: 'isbn', isbn13 });
  });

  it.each([
    ['978-958-42-7113-7', true],
    ['9789584200109', true],
    ['0306406153', true],
    ['978-958-42', false],
    ['ISBN 97895', false],
    ['978 958-42', false],
  ])('«%s» is an invalid ISBN (complete: %s), never searched as text', (raw, complete) => {
    expect(classifySearch(raw)).toEqual({ kind: 'invalid_isbn', complete });
  });

  it.each(['a', ' b ', '📚'])('«%s» is too short', (raw) => {
    expect(classifySearch(raw)).toEqual({ kind: 'short' });
  });

  it.each([
    ['García', 'García'],
    ['  Cien   años ', 'Cien años'],
    ['1984', '1984'],
    ['2666', '2666'],
    ['12345', '12345'],
    ['97895842', '97895842'],
    ['100 años', '100 años'],
    ['ab', 'ab'],
  ])('«%s» is the text «%s»', (raw, query) => {
    expect(classifySearch(raw)).toEqual({ kind: 'text', query });
  });

  it('cuts a text to 200 characters', () => {
    const result = classifySearch(`${'a'.repeat(199)}📚📚`);
    expect(result.kind).toBe('text');
    expect(result.kind === 'text' && Array.from(result.query)).toHaveLength(200);
  });
});
