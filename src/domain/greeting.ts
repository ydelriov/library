export type GreetingPeriod = 'morning' | 'afternoon' | 'evening';

/**
 * Returns the part of the day used to greet the Reader, based on the local hour.
 * Morning: 05:00–11:59, afternoon: 12:00–18:59, evening: 19:00–04:59.
 */
export function getGreetingPeriod(date: Date): GreetingPeriod {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 19) return 'afternoon';
  return 'evening';
}
