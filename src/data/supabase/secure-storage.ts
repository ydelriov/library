import * as SecureStore from 'expo-secure-store';

/**
 * Supabase session storage on top of expo-secure-store.
 *
 * SecureStore warns (and may fail on some Android devices) for values over 2048 bytes, and a
 * Supabase session can be larger. Values over CHUNK_BYTES are split into `<key>.<n>` entries and
 * the main key keeps a marker with the chunk count. Chunks left over from a previous, larger
 * value are removed on every write and on delete.
 */
export const CHUNK_BYTES = 2000;
const CHUNK_MARKER = '__chunked_v1__:';

/** The subset of expo-secure-store this adapter uses (injectable for tests). */
export interface KeyValueStore {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

/** The storage interface Supabase Auth expects. */
export interface SupportedStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

function utf8Bytes(codePoint: number): number {
  if (codePoint < 0x80) return 1;
  if (codePoint < 0x800) return 2;
  if (codePoint < 0x10000) return 3;
  return 4;
}

/** Splits text into pieces of at most `maxBytes` UTF-8 bytes, never cutting a character. */
export function splitByBytes(value: string, maxBytes: number): string[] {
  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;
  for (const char of value) {
    const bytes = utf8Bytes(char.codePointAt(0) ?? 0);
    if (currentBytes + bytes > maxBytes) {
      chunks.push(current);
      current = '';
      currentBytes = 0;
    }
    current += char;
    currentBytes += bytes;
  }
  if (current.length > 0 || chunks.length === 0) chunks.push(current);
  return chunks;
}

const chunkKey = (key: string, index: number) => `${key}.${index}`;

function parseChunkCount(stored: string | null): number {
  if (stored == null || !stored.startsWith(CHUNK_MARKER)) return 0;
  const count = Number.parseInt(stored.slice(CHUNK_MARKER.length), 10);
  return Number.isFinite(count) && count > 0 ? count : 0;
}

export function createSecureStorage(store: KeyValueStore = SecureStore): SupportedStorage {
  async function removeChunks(key: string, from: number, to: number) {
    for (let i = from; i < to; i += 1) {
      await store.deleteItemAsync(chunkKey(key, i));
    }
  }

  return {
    async getItem(key) {
      const stored = await store.getItemAsync(key);
      if (stored == null || !stored.startsWith(CHUNK_MARKER)) return stored;
      const count = parseChunkCount(stored);
      const parts: string[] = [];
      for (let i = 0; i < count; i += 1) {
        const part = await store.getItemAsync(chunkKey(key, i));
        // A missing chunk means the value is corrupt: treat it as absent.
        if (part == null) return null;
        parts.push(part);
      }
      return parts.join('');
    },

    async setItem(key, value) {
      const previousCount = parseChunkCount(await store.getItemAsync(key));
      const chunks = splitByBytes(value, CHUNK_BYTES);
      if (chunks.length === 1) {
        await store.setItemAsync(key, value);
        await removeChunks(key, 0, previousCount);
        return;
      }
      // Chunks first, then the marker: an interrupted write never points at missing chunks
      // of the new value.
      for (let i = 0; i < chunks.length; i += 1) {
        await store.setItemAsync(chunkKey(key, i), chunks[i]);
      }
      await store.setItemAsync(key, `${CHUNK_MARKER}${chunks.length}`);
      await removeChunks(key, chunks.length, previousCount);
    },

    async removeItem(key) {
      const previousCount = parseChunkCount(await store.getItemAsync(key));
      await store.deleteItemAsync(key);
      await removeChunks(key, 0, previousCount);
    },
  };
}
