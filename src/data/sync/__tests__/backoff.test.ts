import { RETRY_BASE_MS, RETRY_MAX_MS, retryDelay } from '../backoff';

describe('retryDelay', () => {
  it('doubles after each failure, from the base up to the ceiling', () => {
    const top = () => 1;
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((failures) => retryDelay(failures, top))).toEqual([
      2000, 4000, 8000, 16000, 32000, 60000, 60000, 60000,
    ]);
    expect(retryDelay(1000, top)).toBe(RETRY_MAX_MS);
  });

  it('adds jitter: between half and all of the wait', () => {
    expect(retryDelay(1, () => 0)).toBe(RETRY_BASE_MS / 2);
    expect(retryDelay(3, () => 0.5)).toBe(6000);
    for (let i = 0; i < 50; i += 1) {
      const delay = retryDelay(4);
      expect(delay).toBeGreaterThanOrEqual(8000);
      expect(delay).toBeLessThanOrEqual(16000);
    }
  });

  it('treats zero failures like the first one', () => {
    expect(retryDelay(0, () => 1)).toBe(RETRY_BASE_MS);
  });
});
