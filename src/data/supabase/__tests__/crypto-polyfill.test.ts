import { installCryptoPolyfill } from '../crypto-polyfill';

const mockExpoCrypto = {
  getRandomValues: jest.fn(<T>(array: T) => array),
  digest: jest.fn((..._args: unknown[]) => Promise.resolve(new ArrayBuffer(32))),
};
// Delegates lazily: the module is imported (hoisted) before mockExpoCrypto is initialized.
jest.mock('expo-crypto', () => ({
  getRandomValues: (array: unknown) => mockExpoCrypto.getRandomValues(array),
  digest: (...args: unknown[]) => mockExpoCrypto.digest(...args),
}));

beforeEach(() => jest.clearAllMocks());

describe('installCryptoPolyfill', () => {
  it('installs getRandomValues and subtle.digest backed by expo-crypto when missing', async () => {
    const target: { crypto?: unknown } = {};
    installCryptoPolyfill(target);
    const crypto = target.crypto as Crypto;

    const array = new Uint32Array(4);
    expect(crypto.getRandomValues(array)).toBe(array);
    expect(mockExpoCrypto.getRandomValues).toHaveBeenCalledWith(array);

    const data = new Uint8Array([1, 2, 3]);
    await crypto.subtle.digest('SHA-256', data);
    expect(mockExpoCrypto.digest).toHaveBeenCalledWith('SHA-256', data);
  });

  it('fills in only what is missing', () => {
    const getRandomValues = jest.fn();
    const target: { crypto?: unknown } = { crypto: { getRandomValues } };
    installCryptoPolyfill(target);
    const crypto = target.crypto as { getRandomValues: unknown; subtle: { digest: unknown } };
    expect(crypto.getRandomValues).toBe(getRandomValues);
    expect(typeof crypto.subtle.digest).toBe('function');
  });

  it('never replaces an existing implementation', () => {
    const existing = {
      getRandomValues: jest.fn(),
      subtle: { digest: jest.fn(), sign: jest.fn() },
    };
    const target: { crypto?: unknown } = { crypto: existing };
    installCryptoPolyfill(target);
    expect(target.crypto).toBe(existing);
    expect(existing.subtle.digest).not.toBe(mockExpoCrypto.digest);
    expect(typeof existing.subtle.sign).toBe('function');
  });
});
