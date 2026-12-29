import * as ExpoCrypto from 'expo-crypto';

type DigestFn = (algorithm: string, data: BufferSource) => Promise<ArrayBuffer>;

interface CryptoLike {
  getRandomValues?: <T extends ArrayBufferView | null>(array: T) => T;
  subtle?: { digest?: DigestFn } & Record<string, unknown>;
}

/**
 * Supabase's PKCE flow (Apple on Android) uses `crypto.getRandomValues` for the code verifier and
 * `crypto.subtle.digest` for the S256 challenge. Without them it silently falls back to
 * Math.random and the `plain` method, so the missing pieces are filled in with expo-crypto.
 * Existing implementations are never replaced.
 */
export function installCryptoPolyfill(target: { crypto?: unknown } = globalThis): void {
  const crypto = (target.crypto ?? {}) as CryptoLike;

  if (typeof crypto.getRandomValues !== 'function') {
    crypto.getRandomValues = (<T extends ArrayBufferView | null>(array: T): T =>
      ExpoCrypto.getRandomValues(array as unknown as Uint8Array) as unknown as T);
  }

  if (typeof crypto.subtle?.digest !== 'function') {
    const digest: DigestFn = (algorithm, data) =>
      ExpoCrypto.digest(algorithm as ExpoCrypto.CryptoDigestAlgorithm, data);
    crypto.subtle = { ...(crypto.subtle ?? {}), digest };
  }

  if (!target.crypto) target.crypto = crypto;
}
