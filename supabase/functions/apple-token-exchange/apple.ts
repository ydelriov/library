/**
 * Apple's token endpoint: client secret (ES256 JWT signed with the `.p8` key, via Web Crypto) and
 * the exchange of an authorization code for a refresh token.
 * https://developer.apple.com/documentation/accountorganizationaldatasharing/generate-and-validate-tokens
 */
import type { AppleExchangeResult } from './handler.ts';

export const APPLE_TOKEN_URL = 'https://appleid.apple.com/auth/token';
const APPLE_AUDIENCE = 'https://appleid.apple.com';
// The secret is created per request, so it only needs to live a few minutes (Apple allows 6 months).
const CLIENT_SECRET_TTL_SECONDS = 300;
// A hung Apple endpoint must not keep the function busy until the platform kills it.
export const APPLE_TIMEOUT_MS = 10_000;

export interface ClientSecretOptions {
  teamId: string;
  keyId: string;
  /** Contents of the `.p8` file (PKCS#8 PEM). Escaped `\n` sequences are accepted. */
  privateKeyPem: string;
  /** The app's bundle ID: the client the iPhone's authorization code was issued for. */
  clientId: string;
  /** Seconds since epoch; injectable for tests. */
  now?: number;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlJson(value: unknown): string {
  return base64UrlEncode(new TextEncoder().encode(JSON.stringify(value)));
}

function pemToDer(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem
    .replace(/\\n/g, '\n')
    .replace(/-----BEGIN [^-]+-----/, '')
    .replace(/-----END [^-]+-----/, '')
    .replace(/\s+/g, '');
  const binary = atob(body);
  const der = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) der[i] = binary.charCodeAt(i);
  return der;
}

/** Signs Apple's client secret. Web Crypto's ECDSA output (r || s) is already the JWS format. */
export async function createClientSecret(options: ClientSecretOptions): Promise<string> {
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(options.privateKeyPem),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const iat = options.now ?? Math.floor(Date.now() / 1000);
  const header = base64UrlJson({ alg: 'ES256', kid: options.keyId });
  const payload = base64UrlJson({
    iss: options.teamId,
    iat,
    exp: iat + CLIENT_SECRET_TTL_SECONDS,
    aud: APPLE_AUDIENCE,
    sub: options.clientId,
  });
  const signingInput = `${header}.${payload}`;
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(signingInput),
  );
  return `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`;
}

export interface ExchangeOptions {
  clientId: string;
  clientSecret: string;
  authorizationCode: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/** Exchanges an authorization code for Apple tokens. Only the refresh token is returned. */
export async function exchangeAuthorizationCode(
  options: ExchangeOptions,
): Promise<AppleExchangeResult> {
  const doFetch = options.fetch ?? fetch;
  let response: Response;
  try {
    response = await doFetch(APPLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: options.clientId,
        client_secret: options.clientSecret,
        code: options.authorizationCode,
        grant_type: 'authorization_code',
      }),
      signal: AbortSignal.timeout(options.timeoutMs ?? APPLE_TIMEOUT_MS),
    });
  } catch (cause) {
    // Same outcome as any other network failure; the reason is kept for the log.
    const timedOut = cause instanceof DOMException && cause.name === 'TimeoutError';
    return { ok: false, error: timedOut ? 'timeout' : 'network' };
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  const fields = (typeof body === 'object' && body !== null ? body : {}) as {
    refresh_token?: unknown;
    error?: unknown;
  };

  if (!response.ok) {
    // Apple's `error` is a fixed code such as `invalid_grant`: safe to log.
    return {
      ok: false,
      status: response.status,
      error: typeof fields.error === 'string' ? fields.error : 'http_error',
    };
  }
  if (typeof fields.refresh_token !== 'string' || !fields.refresh_token) {
    return { ok: false, status: response.status, error: 'missing_refresh_token' };
  }
  return { ok: true, refreshToken: fields.refresh_token };
}

/**
 * Signs the client secret and exchanges the code. A secret that cannot be signed (malformed
 * APPLE_PRIVATE_KEY, wrong format) is reported as `config`, so setup problems are not mistaken
 * for Apple or network failures.
 */
export async function exchangeCodeWithApple(
  config: Omit<ClientSecretOptions, 'now'>,
  authorizationCode: string,
  options: { fetch?: typeof fetch; timeoutMs?: number } = {},
): Promise<AppleExchangeResult> {
  let clientSecret: string;
  try {
    clientSecret = await createClientSecret(config);
  } catch {
    return { ok: false, error: 'config' };
  }
  return exchangeAuthorizationCode({
    clientId: config.clientId,
    clientSecret,
    authorizationCode,
    ...options,
  });
}
