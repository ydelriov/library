/** First wait after a failed upload. */
export const RETRY_BASE_MS = 2_000;

/**
 * Longest wait between two attempts. Short enough that, on the phone (where no event says the
 * network is back), the changes go up within a minute of recovering it.
 */
export const RETRY_MAX_MS = 60_000;

/**
 * How long to wait before attempt `failures + 1` after `failures` failures in a row: doubles each
 * time from RETRY_BASE_MS up to RETRY_MAX_MS, with jitter (between half and all of it) so many
 * phones coming back at once do not retry together. `random` is in [0, 1).
 */
export function retryDelay(failures: number, random: () => number = Math.random): number {
  const exponent = Math.max(0, Math.min(failures - 1, 30));
  const ceiling = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** exponent);
  const jitter = 0.5 + Math.min(Math.max(random(), 0), 1) / 2;
  return Math.round(ceiling * jitter);
}
