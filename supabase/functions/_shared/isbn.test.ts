import assert from 'node:assert/strict';

import fixture from '../../../tests/fixtures/isbn-cases.json' with { type: 'json' };
import { formatIsbn13, isIsbn13, normalizeIsbn } from './isbn.ts';

// The same cases as src/domain/__tests__/isbn.test.ts (Jest): app and function normalize alike.
for (const { input, expected, why } of fixture.cases) {
  Deno.test(`normalizeIsbn: ${why}`, () => {
    assert.equal(normalizeIsbn(input), expected);
  });
}

for (const { input, expected, why } of fixture.format) {
  Deno.test(`formatIsbn13: ${why}`, () => {
    assert.equal(formatIsbn13(input), expected);
  });
}

Deno.test('isIsbn13 accepts only normalized ISBN-13', () => {
  assert.equal(isIsbn13('9780306406157'), true);
  assert.equal(isIsbn13('0306406152'), false);
  assert.equal(isIsbn13('9780306406158'), false);
});
