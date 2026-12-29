import { createSecureStorage, type WebKeyValueStore } from '../secure-storage.web';

const KEY = 'sb-library-auth';

function memoryStore() {
  const data = new Map<string, string>();
  const store: WebKeyValueStore = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
  return { data, store };
}

function throwingStore(): WebKeyValueStore {
  const fail = () => {
    throw new Error('SecurityError');
  };
  return { getItem: fail, setItem: fail, removeItem: fail };
}

describe('createSecureStorage (web)', () => {
  it('stores, reads and removes a value, also large ones, without chunks', async () => {
    const { data, store } = memoryStore();
    const storage = createSecureStorage(() => store);
    const big = 'x'.repeat(10_000);
    await storage.setItem(KEY, big);
    expect(data.get(KEY)).toBe(big);
    expect(data.size).toBe(1);
    await expect(storage.getItem(KEY)).resolves.toBe(big);
    await storage.removeItem(KEY);
    await expect(storage.getItem(KEY)).resolves.toBeNull();
  });

  it('returns null for a missing key', async () => {
    const { store } = memoryStore();
    await expect(createSecureStorage(() => store).getItem(KEY)).resolves.toBeNull();
  });

  it('reads null and never throws when localStorage is unavailable', async () => {
    const storage = createSecureStorage(() => null);
    await expect(storage.getItem(KEY)).resolves.toBeNull();
    await expect(storage.setItem(KEY, 'v')).resolves.toBeUndefined();
    await expect(storage.removeItem(KEY)).resolves.toBeUndefined();
  });

  it('never throws when the browser blocks storage access', async () => {
    const storage = createSecureStorage(() => throwingStore());
    await expect(storage.getItem(KEY)).resolves.toBeNull();
    await expect(storage.setItem(KEY, 'v')).resolves.toBeUndefined();
    await expect(storage.removeItem(KEY)).resolves.toBeUndefined();
  });

  it('never throws when reading the localStorage property itself throws', async () => {
    const storage = createSecureStorage(() => {
      throw new Error('SecurityError');
    });
    await expect(storage.getItem(KEY)).resolves.toBeNull();
    await expect(storage.setItem(KEY, 'v')).resolves.toBeUndefined();
  });

  it('uses the global localStorage by default', async () => {
    const { data, store } = memoryStore();
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { value: store, configurable: true });
    try {
      await createSecureStorage().setItem(KEY, 'session');
      expect(data.get(KEY)).toBe('session');
    } finally {
      if (original) Object.defineProperty(globalThis, 'localStorage', original);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });

  it('reads null when the localStorage property getter throws', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      get() {
        throw new Error('SecurityError');
      },
      configurable: true,
    });
    try {
      await expect(createSecureStorage().getItem(KEY)).resolves.toBeNull();
    } finally {
      if (original) Object.defineProperty(globalThis, 'localStorage', original);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });
});
