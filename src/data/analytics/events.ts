/**
 * Product analytics (AD-14): the only place where events are declared. Event names are
 * `snake_case`; properties carry ids, codes and numbers only — never names, emails, ISBNs, titles
 * or any text the Reader wrote.
 *
 * Nothing is sent without `EXPO_PUBLIC_POSTHOG_KEY`. The PostHog transport is wired with
 * `setAnalyticsTransport` once the key exists (deferred until then, by the founder's decision);
 * until both exist, `track()` does nothing.
 */
import type { CatalogSource } from '@/domain/catalog';
import type { AppErrorCode } from '@/domain/result';

export interface AnalyticsEvents {
  /**
   * A Catálogo lookup by ISBN finished: found (`source` says where), not found (`none`) or failed
   * (`none` + `error_code`). Measures the coverage of Colombian ISBNs (P-2).
   */
  catalog_lookup_completed: {
    source: CatalogSource | 'none';
    duration_ms: number;
    error_code?: AppErrorCode;
  };
}

export type AnalyticsEventName = keyof AnalyticsEvents;

/** Every declared event (tests check they are `snake_case`). */
export const ANALYTICS_EVENT_NAMES = ['catalog_lookup_completed'] as const satisfies readonly AnalyticsEventName[];

export type AnalyticsProperties = Record<string, string | number | boolean>;

/** Sends one event (e.g. to PostHog). Must not throw; failures are ignored. */
export type AnalyticsTransport = (event: AnalyticsEventName, properties: AnalyticsProperties) => void;

let transport: AnalyticsTransport | null = null;

/** Installs (or, with null, removes) the transport that sends events. */
export function setAnalyticsTransport(next: AnalyticsTransport | null): void {
  transport = next;
}

/** Whether analytics may send anything: only with a PostHog key in the build. */
export function isAnalyticsEnabled(): boolean {
  // Literal `process.env.EXPO_PUBLIC_…` so Expo inlines it in the bundle.
  return Boolean(process.env.EXPO_PUBLIC_POSTHOG_KEY);
}

/** Records an event. Without a PostHog key (or a transport) nothing leaves the device. */
export function track<E extends AnalyticsEventName>(event: E, properties: AnalyticsEvents[E]): void {
  if (!isAnalyticsEnabled() || !transport) return;
  const clean: AnalyticsProperties = {};
  for (const [name, value] of Object.entries(properties)) {
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      clean[name] = value;
    }
  }
  try {
    transport(event, clean);
  } catch {
    // Analytics never breaks what the Reader is doing.
  }
}
