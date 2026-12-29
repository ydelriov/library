import { getGreetingPeriod } from '../greeting';

const at = (hour: number, minute = 0) => new Date(2026, 0, 15, hour, minute);

describe('getGreetingPeriod', () => {
  it('returns morning from 05:00 to 11:59', () => {
    expect(getGreetingPeriod(at(5))).toBe('morning');
    expect(getGreetingPeriod(at(11, 59))).toBe('morning');
  });

  it('returns afternoon from 12:00 to 18:59', () => {
    expect(getGreetingPeriod(at(12))).toBe('afternoon');
    expect(getGreetingPeriod(at(18, 59))).toBe('afternoon');
  });

  it('returns evening from 19:00 to 04:59', () => {
    expect(getGreetingPeriod(at(19))).toBe('evening');
    expect(getGreetingPeriod(at(0))).toBe('evening');
    expect(getGreetingPeriod(at(4, 59))).toBe('evening');
  });
});
