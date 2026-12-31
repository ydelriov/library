import { READING_STATUSES, isReadingStatus } from '../reading-status';

describe('READING_STATUSES', () => {
  it('are the five Estado codes, in the order of the Selector de Estado', () => {
    expect(READING_STATUSES).toEqual(['want', 'own', 'reading', 'read', 'abandoned']);
  });
});

describe('isReadingStatus', () => {
  it.each(READING_STATUSES)('accepts %s', (code) => {
    expect(isReadingStatus(code)).toBe(true);
  });

  it.each([['Quiero'], ['WANT'], [''], [null], [undefined], [1], ['toString'], [['want']]])(
    'refuses %p',
    (value) => {
      expect(isReadingStatus(value)).toBe(false);
    },
  );
});
