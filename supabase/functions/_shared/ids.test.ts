import assert from 'node:assert/strict';

import fixture from '../../../tests/fixtures/ids-cases.json' with { type: 'json' };
import { authorIdFromName, bookIdFromIsbn13, isUuidV7, newBookId, userBookId } from './ids.ts';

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

for (const { userId, bookId, id } of fixture.userBooks) {
  Deno.test(`userBookId(${userId}, ${bookId})`, () => {
    assert.equal(userBookId(userId, bookId), id);
  });
}

Deno.test('userBookId refuses an empty id', () => {
  assert.throws(() => userBookId('', '41149475-6937-55d4-8678-44aaea2d66b2'));
  assert.throws(() => userBookId('8d3c2f1e-5b6a-4c7d-9e8f-0a1b2c3d4e5f', ' '));
});

Deno.test('userBookId refuses an id with the separator', () => {
  assert.throws(() => userBookId('a:b', '41149475-6937-55d4-8678-44aaea2d66b2'));
});

Deno.test('bookIdFromIsbn13 refuses an ISBN that is not normalized', () => {
  assert.throws(() => bookIdFromIsbn13('0306406152'));
});

Deno.test('newBookId is a UUID v7 that isUuidV7 accepts, and never a v5 of an ISBN', () => {
  const id = newBookId();
  assert.equal(isUuidV7(id), true);
  assert.notEqual(newBookId(), id);
  assert.equal(isUuidV7(bookIdFromIsbn13('9780306406157')), false);
});
