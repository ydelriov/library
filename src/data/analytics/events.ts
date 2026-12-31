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

/**
 * What started a Catálogo lookup by ISBN: the Escáner (Historia 2.10), the ISBN written (2.2) or a
 * search result chosen (2.11).
 */
export type LookupTrigger = 'scan' | 'typed' | 'search';

export interface AnalyticsEvents {
  /**
   * A Catálogo lookup by ISBN finished: found (`source` says where), not found (`none`) or failed
   * (`none` + `error_code`). Measures the coverage of Colombian ISBNs (P-2).
   */
  catalog_lookup_completed: {
    source: CatalogSource | 'none';
    duration_ms: number;
    error_code?: AppErrorCode;
    trigger: LookupTrigger;
  };
  /**
   * A search by title or author finished (Historia 2.11): how many results, how long, and which
   * sources answered (`catalog,google,openlibrary`, comma-separated; empty when it failed, then with
   * `error_code`). Never the text searched nor what was found.
   */
  catalog_search_completed: {
    result_count: number;
    duration_ms: number;
    sources: string;
    error_code?: AppErrorCode;
  };
  /**
   * The Escáner read an ISBN that no source of the Catálogo knows (Historia 2.10): measures the
   * Catálogo's coverage of scanned Libros (goal 80 %). No properties: never the ISBN.
   */
  scan_unresolved: Record<string, never>;
  /**
   * The Escáner got the Catálogo's answer for an ISBN it read (Historia 2.10): found (`resolved`,
   * also when it was already in the Biblioteca) or not. Once per ISBN per visit to the Escáner; the
   * denominator of the coverage of scanned Libros (SM-5). Never the ISBN.
   */
  scan_completed: {
    resolved: boolean;
  };
  /**
   * An upload of pending changes failed for a transient reason (no network, server error); the
   * changes stay on the phone and are retried. Only the code.
   */
  sync_failed: {
    error_code: AppErrorCode;
  };
  /**
   * The server refused a pending change for good; it moved to `outbox_dead` and the Reader is told.
   * Only the table and the server's code (never the row or its values).
   */
  outbox_dead_added: {
    table: string;
    error_code: string;
  };
  /**
   * The Reader signed out and accepted to lose changes this device had not uploaded (offline, or the
   * upload did not end). Only how many: pending ones and ones the server had refused.
   */
  sign_out_with_pending: {
    pending: number;
    dead: number;
  };
}

export type AnalyticsEventName = keyof AnalyticsEvents;

/** Every declared event (tests check they are `snake_case`). */
export const ANALYTICS_EVENT_NAMES = [
  'catalog_lookup_completed',
  'catalog_search_completed',
  'scan_unresolved',
  'scan_completed',
  'sync_failed',
  'outbox_dead_added',
  'sign_out_with_pending',
] as const satisfies readonly AnalyticsEventName[];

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
