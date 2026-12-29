import { CHUNK_BYTES, createSecureStorage, splitByBytes, type KeyValueStore } from '../secure-storage';

function memoryStore() {
  const data = new Map<string, string>();
  const store: KeyValueStore = {
    getItemAsync: async (key) => data.get(key) ?? null,
    setItemAsync: async (key, value) => {
      if (new TextEncoder().encode(value).length > 2048) throw new Error('value too large');
      data.set(key, value);
    },
    deleteItemAsync: async (key) => {
      data.delete(key);
    },
  };
  return { data, store };
}

const KEY = 'sb-library-auth';

describe('splitByBytes', () => {
  it('keeps every piece within the byte limit without cutting characters', () => {
    const value = 'ñá€😀'.repeat(400);
    const pieces = splitByBytes(value, CHUNK_BYTES);
    expect(pieces.join('')).toBe(value);
    for (const piece of pieces) {
      expect(new TextEncoder().encode(piece).length).toBeLessThanOrEqual(CHUNK_BYTES);
    }
  });

  it('returns one empty piece for an empty string', () => {
    expect(splitByBytes('', CHUNK_BYTES)).toEqual(['']);
  });
});

describe('createSecureStorage', () => {
  it('stores and reads a small value directly', async () => {
    const { data, store } = memoryStore();
    const storage = createSecureStorage(store);
    await storage.setItem(KEY, '{"a":1}');
    expect(data.get(KEY)).toBe('{"a":1}');
    expect(await storage.getItem(KEY)).toBe('{"a":1}');
  });

  it('returns null for a missing key', async () => {
    const storage = createSecureStorage(memoryStore().store);
    expect(await storage.getItem(KEY)).toBeNull();
  });

  it('splits a value over 2 KB into chunks and reads it back whole', async () => {
    const { data, store } = memoryStore();
    const storage = createSecureStorage(store);
    const big = JSON.stringify({ token: 'x'.repeat(5000), name: 'Señora Peña' });
    await storage.setItem(KEY, big);
    expect(data.get(KEY)).toMatch(/^__chunked_v1__:3$/);
    expect(data.has(`${KEY}.2`)).toBe(true);
    expect(await storage.getItem(KEY)).toBe(big);
  });

  it('cleans leftover chunks when a smaller value is written', async () => {
    const { data, store } = memoryStore();
    const storage = createSecureStorage(store);
    await storage.setItem(KEY, 'x'.repeat(5000));
    await storage.setItem(KEY, 'y'.repeat(2500));
    expect(data.has(`${KEY}.1`)).toBe(true);
    expect(data.has(`${KEY}.2`)).toBe(false);
    expect(await storage.getItem(KEY)).toBe('y'.repeat(2500));

    await storage.setItem(KEY, 'small');
    expect([...data.keys()]).toEqual([KEY]);
    expect(await storage.getItem(KEY)).toBe('small');
  });

  it('removes the value and all its chunks', async () => {
    const { data, store } = memoryStore();
    const storage = createSecureStorage(store);
    await storage.setItem(KEY, 'x'.repeat(5000));
    await storage.setItem('other', 'keep');
    await storage.removeItem(KEY);
    expect([...data.keys()]).toEqual(['other']);
    expect(await storage.getItem(KEY)).toBeNull();
  });

  it('treats a value with a missing chunk as absent', async () => {
    const { data, store } = memoryStore();
    const storage = createSecureStorage(store);
    await storage.setItem(KEY, 'x'.repeat(5000));
    data.delete(`${KEY}.1`);
    expect(await storage.getItem(KEY)).toBeNull();
  });
});
