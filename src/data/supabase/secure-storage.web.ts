import type { SupportedStorage } from './secure-storage';

export type { SupportedStorage } from './secure-storage';

/** The subset of the Web Storage API this adapter uses (injectable for tests). */
export interface WebKeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * `localStorage`, or null when the browser does not offer it: reading the property itself throws
 * in some strict private modes and when storage is blocked for the site.
 */
function browserStorage(): WebKeyValueStore | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Supabase session storage on the web, on top of `localStorage` (expo-secure-store does not exist
 * in the browser and must stay out of the web bundle). Never throws: without storage, reads return
 * null and writes are dropped, so the Reader just stays signed out.
 */
export function createSecureStorage(
  store: () => WebKeyValueStore | null = browserStorage,
): SupportedStorage {
  return {
    async getItem(key) {
      try {
        return store()?.getItem(key) ?? null;
      } catch {
        return null;
      }
    },

    async setItem(key, value) {
      try {
        store()?.setItem(key, value);
      } catch {
        // Quota exceeded or storage blocked: the session only lives in memory.
      }
    },

    async removeItem(key) {
      try {
        store()?.removeItem(key);
      } catch {
        // Nothing stored that could be removed.
      }
    },
  };
}
