import { formatIsbn13, isIsbn13, normalizeIsbn } from '../isbn';

// The full shared cases (tests/fixtures/isbn-cases.json, also run by Deno) are in
// tests/shared-twins.test.ts: the layer rules keep src/ from importing tests/.
const CASES: [string, string | null][] = [
  ['9780306406157', '9780306406157'],
  ['978-0-306-40615-7', '9780306406157'],
  ['978 958 42 7113 6', '9789584271136'],
  ['ISBN-13: 9789584271136', '9789584271136'],
  ['0306406152', '9780306406157'],
  ['958-42-7113-X', '9789584271136'],
  ['84-376-0494-x', '9788437604947'],
  ['9780306406158', null],
  ['958-04-2010-X', null],
  ['9770306406156', null],
  ['97803064061577', null],
  ['', null],
];

describe('normalizeIsbn', () => {
  it.each(CASES)('«%s» → %s', (input, expected) => {
    expect(normalizeIsbn(input)).toBe(expected);
  });
});

describe('normalizeIsbn', () => {
  it('rejects values that are not text', () => {
    for (const value of [null, undefined, 9780306406157, {}, []]) expect(normalizeIsbn(value)).toBeNull();
  });

  it('always returns a normalized ISBN-13', () => {
    for (const [input, expected] of CASES) {
      if (expected !== null) expect(isIsbn13(normalizeIsbn(input))).toBe(true);
    }
  });
});

describe('isIsbn13', () => {
  it('accepts only normalized ISBN-13', () => {
    expect(isIsbn13('9780306406157')).toBe(true);
    expect(isIsbn13('978-0-306-40615-7')).toBe(false);
    expect(isIsbn13('0306406152')).toBe(false);
    expect(isIsbn13('9780306406158')).toBe(false);
    expect(isIsbn13(null)).toBe(false);
  });
});

describe('formatIsbn13', () => {
  it('sets off the 978/979 prefix of a normalized ISBN-13 (3-10)', () => {
    expect(formatIsbn13('9789584271136')).toBe('978-9584271136');
    expect(formatIsbn13('9791032305690')).toBe('979-1032305690');
  });

  it('leaves anything else as it is', () => {
    expect(formatIsbn13('978-0-306-40615-7')).toBe('978-0-306-40615-7');
    expect(formatIsbn13('9780306406158')).toBe('9780306406158');
    expect(formatIsbn13('')).toBe('');
  });
});
