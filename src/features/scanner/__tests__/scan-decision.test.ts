import type { CatalogLookup } from '@/data/catalog/catalog';
import { appError, err, ok } from '@/domain/result';

import {
  decideScanOutcome,
  readScannedCode,
  scanCompletion,
  SAME_CODE_COOLDOWN_MS,
  shouldHandleScan,
} from '../scan-decision';

const LOOKUP: CatalogLookup = {
  source: 'cache',
  book: {
    id: '41149475-6937-55d4-8678-44aaea2d66b2',
    isbn13: '9789584271136',
    title: 'Lo que no tiene nombre',
    subtitle: null,
    authors: ['Piedad Bonnett'],
    publisher: 'Alfaguara',
    publishedYear: 2013,
    pageCount: 136,
    coverUrl: null,
    language: 'es',
  },
};

describe('readScannedCode', () => {
  it('takes an EAN-13 that is an ISBN (978 and 979)', () => {
    expect(readScannedCode('9789584271136')).toEqual({ kind: 'isbn', isbn13: '9789584271136' });
    expect(readScannedCode('9791032305690')).toEqual({ kind: 'isbn', isbn13: '9791032305690' });
  });

  it('converts an ISBN-10 that arrives as text', () => {
    expect(readScannedCode('958-42-7113-X')).toEqual({ kind: 'isbn', isbn13: '9789584271136' });
  });

  it('refuses the EAN-13 of another product, a wrong check digit and anything else', () => {
    expect(readScannedCode('7702004003508')).toEqual({ kind: 'not_isbn' });
    expect(readScannedCode('9789584271137')).toEqual({ kind: 'not_isbn' });
    expect(readScannedCode('')).toEqual({ kind: 'not_isbn' });
    expect(readScannedCode(undefined)).toEqual({ kind: 'not_isbn' });
  });
});

describe('shouldHandleScan', () => {
  it('takes a first read', () => {
    expect(shouldHandleScan('9789584271136', 1000, null, false)).toBe(true);
  });

  it('never takes a read while a result is looked up or open', () => {
    expect(shouldHandleScan('9789584271136', 1000, null, true)).toBe(false);
    expect(shouldHandleScan('9791032305690', 99_000, { data: '9789584271136', at: 0 }, true)).toBe(false);
  });

  it('ignores the same code for a moment, but not another one', () => {
    const last = { data: '9789584271136', at: 1000 };
    expect(shouldHandleScan('9789584271136', 1000 + SAME_CODE_COOLDOWN_MS - 1, last, false)).toBe(false);
    expect(shouldHandleScan('9789584271136', 1000 + SAME_CODE_COOLDOWN_MS, last, false)).toBe(true);
    expect(shouldHandleScan('9791032305690', 1001, last, false)).toBe(true);
  });

  it('ignores an empty read', () => {
    expect(shouldHandleScan('', 1000, null, false)).toBe(false);
  });
});

describe('decideScanOutcome', () => {
  const isbn13 = '9789584271136';

  it('shows the Libro found', () => {
    expect(decideScanOutcome(isbn13, ok(LOOKUP), ok(false))).toEqual({ kind: 'show', lookup: LOOKUP });
  });

  it('opens the Ficha of a Libro already in the Biblioteca', () => {
    expect(decideScanOutcome(isbn13, ok(LOOKUP), ok(true))).toEqual({ kind: 'in_library', bookId: LOOKUP.book.id });
  });

  it('offers to create it by hand when no source knows it', () => {
    expect(decideScanOutcome(isbn13, err(appError('catalog_not_found')), null)).toEqual({
      kind: 'not_found',
      isbn13,
    });
  });

  it('says there is no connection, with the ISBN read', () => {
    expect(decideScanOutcome(isbn13, err(appError('catalog_network')), null)).toEqual({ kind: 'offline', isbn13 });
  });

  it('asks to sign in again when the session expired', () => {
    expect(decideScanOutcome(isbn13, err(appError('catalog_session')), null)).toEqual({ kind: 'session', isbn13 });
  });

  it('never offers «Guardar» when the Biblioteca cannot be read', () => {
    expect(decideScanOutcome(isbn13, ok(LOOKUP), err(appError('db_unavailable')))).toEqual({
      kind: 'error',
      code: 'db_unavailable',
      isbn13,
    });
    expect(decideScanOutcome(isbn13, ok(LOOKUP), null)).toEqual({ kind: 'error', code: 'db_unavailable', isbn13 });
  });

  it('shows any other error with its code', () => {
    expect(decideScanOutcome(isbn13, err(appError('catalog_unknown')), null)).toEqual({
      kind: 'error',
      code: 'catalog_unknown',
      isbn13,
    });
  });
});

describe('scanCompletion', () => {
  it('counts found (also already in the Biblioteca) as resolved and not found as not', () => {
    expect(scanCompletion({ kind: 'show', lookup: LOOKUP })).toEqual({ resolved: true });
    expect(scanCompletion({ kind: 'in_library', bookId: LOOKUP.book.id })).toEqual({ resolved: true });
    expect(scanCompletion({ kind: 'not_found', isbn13: '9789584271136' })).toEqual({ resolved: false });
  });

  it('does not count no connection, an expired session or an error', () => {
    expect(scanCompletion({ kind: 'offline', isbn13: '9789584271136' })).toBeNull();
    expect(scanCompletion({ kind: 'session', isbn13: '9789584271136' })).toBeNull();
    expect(scanCompletion({ kind: 'error', code: 'catalog_unknown', isbn13: '9789584271136' })).toBeNull();
  });
});
