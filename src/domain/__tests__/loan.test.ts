import {
  canBeLoaned,
  cleanLoanName,
  isCalendarDate,
  LOAN_NAME_MAX,
  loanFromColumns,
  loanDateParts,
  localDate,
  validateLoan,
} from '../loan';

describe('canBeLoaned', () => {
  it('allows Tengo, Leyendo and Leído only', () => {
    expect(['want', 'own', 'reading', 'read', 'abandoned'].filter((status) => canBeLoaned(status as never))).toEqual([
      'own',
      'reading',
      'read',
    ]);
  });
});

describe('cleanLoanName', () => {
  it('trims and collapses spaces and new lines', () => {
    expect(cleanLoanName('  Ana \n  María\t ')).toBe('Ana María');
    expect(cleanLoanName('   ')).toBe('');
  });
});

describe('isCalendarDate', () => {
  it.each(['2026-12-31', '2024-02-29', '1999-01-01'])('accepts %s', (value) => {
    expect(isCalendarDate(value)).toBe(true);
  });
  it.each(['2026-02-30', '2025-02-29', '2026-13-01', '31/12/2026', '2026-1-3', '', null, 20261231])(
    'refuses %p',
    (value) => {
      expect(isCalendarDate(value)).toBe(false);
    },
  );
});

describe('localDate', () => {
  it('is the phone’s local calendar date', () => {
    expect(localDate(new Date(2027, 0, 3, 23, 59))).toBe('2027-01-03');
  });
});

describe('validateLoan', () => {
  const today = '2026-12-31';

  it('accepts a name and today or an earlier date, cleaned', () => {
    expect(validateLoan({ to: ' Ana ', since: today }, today)).toEqual({ ok: true, loan: { to: 'Ana', since: today } });
    expect(validateLoan({ to: 'Ana', since: '2026-01-03' }, today)).toMatchObject({ ok: true });
  });

  it('says what is wrong with each field', () => {
    expect(validateLoan({ to: '  ', since: today }, today)).toEqual({ ok: false, name: 'name_required', date: null });
    expect(validateLoan({ to: 'A'.repeat(LOAN_NAME_MAX + 1), since: '2027-01-01' }, today)).toEqual({
      ok: false,
      name: 'name_too_long',
      date: 'date_future',
    });
    expect(validateLoan({ to: 'Ana', since: '2026-02-30' }, today)).toEqual({ ok: false, name: null, date: 'date_invalid' });
  });

  it('counts characters, not UTF-16 units (an emoji is one)', () => {
    expect(validateLoan({ to: '😀'.repeat(LOAN_NAME_MAX), since: today }, today)).toMatchObject({ ok: true });
  });
});

describe('loanFromColumns', () => {
  it('reads both columns, or none when one is missing or invalid', () => {
    expect(loanFromColumns('Ana', '2026-12-30')).toEqual({ to: 'Ana', since: '2026-12-30' });
    expect(loanFromColumns('Ana', '2026-12-30T00:00:00+00:00')).toEqual({ to: 'Ana', since: '2026-12-30' });
    expect(loanFromColumns(null, null)).toBeNull();
    expect(loanFromColumns('Ana', null)).toBeNull();
    expect(loanFromColumns(null, '2026-12-30')).toBeNull();
    expect(loanFromColumns('', '2026-12-30')).toBeNull();
    expect(loanFromColumns('Ana', 'ayer')).toBeNull();
  });
});

describe('loanDateParts', () => {
  it('gives the year only when it is not the current one', () => {
    expect(loanDateParts('2027-01-03', '2027-02-01')).toEqual({ day: 3, month: 1, year: null });
    expect(loanDateParts('2026-12-31', '2027-01-01')).toEqual({ day: 31, month: 12, year: 2026 });
  });
});
