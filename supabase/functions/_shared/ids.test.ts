import assert from 'node:assert/strict';

import fixture from '../../../tests/fixtures/ids-cases.json' with { type: 'json' };
import { authorIdFromName, bookIdFromIsbn13 } from './ids.ts';

// The same cases as src/domain/__tests__/ids.test.ts (Jest): app and function compute equal ids.
for (const { isbn13, id } of fixture.books) {
  Deno.test(`bookIdFromIsbn13(${isbn13})`, () => {
    assert.equal(bookIdFromIsbn13(isbn13), id);
  });
}

for (const { name, id } of fixture.authors) {
  Deno.test(`authorIdFromName(${JSON.stringify(name)})`, () => {
    assert.equal(authorIdFromName(name), id);
  });
}

Deno.test('bookIdFromIsbn13 refuses an ISBN that is not normalized', () => {
  assert.throws(() => bookIdFromIsbn13('0306406152'));
});
