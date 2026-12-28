/**
 * apple-token-exchange: receives the `authorizationCode` that Sign in with Apple gives the iPhone
 * app, exchanges it with Apple and keeps the refresh token in `apple_tokens`, so the account can be
 * revoked with Apple when the Reader deletes it (Historia 10.1).
 *
 * Pure request handling with injected dependencies (index.ts wires Deno, Supabase and Apple), so
 * every row of the spec's matrix is tested without network.
 */

/** Result of exchanging an authorization code with Apple. */
export type AppleExchangeResult =
  | { ok: true; refreshToken: string }
  | { ok: false; status?: number; error?: string };

export interface HandlerDeps {
  /** Validates the Supabase access token. Returns the user id (`sub`), or null when invalid. */
  verifyUser(jwt: string): Promise<string | null>;
  /** Exchanges the authorization code with Apple's token endpoint. */
  exchangeCode(authorizationCode: string): Promise<AppleExchangeResult>;
  /** Upserts the Reader's refresh token. Throws on failure. */
  saveRefreshToken(userId: string, refreshToken: string): Promise<void>;
  /** Logs an outcome. Never receives tokens, codes, emails or ids. */
  log?(event: string, detail?: Record<string, string | number>): void;
}

// Apple's authorization codes are short; anything much longer is not one.
const MAX_CODE_LENGTH = 4096;

function empty(status: number): Response {
  return new Response(null, { status });
}

function json(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function bearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization');
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

async function readAuthorizationCode(request: Request): Promise<string | null> {
  try {
    const body: unknown = await request.json();
    if (typeof body !== 'object' || body === null) return null;
    const code = (body as { authorizationCode?: unknown }).authorizationCode;
    if (typeof code !== 'string') return null;
    const trimmed = code.trim();
    if (!trimmed || trimmed.length > MAX_CODE_LENGTH) return null;
    return trimmed;
  } catch {
    return null;
  }
}

export function createHandler(deps: HandlerDeps): (request: Request) => Promise<Response> {
  const log = deps.log ?? (() => {});

  return async (request) => {
    if (request.method !== 'POST') {
      return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    }

    // 1. Who is calling: the JWT is validated here, in code (AD-11).
    const jwt = bearerToken(request);
    if (!jwt) {
      log('unauthorized', { reason: 'missing_token' });
      return json(401, 'unauthorized');
    }
    let userId: string | null;
    try {
      userId = await deps.verifyUser(jwt);
    } catch {
      userId = null;
    }
    if (!userId) {
      log('unauthorized', { reason: 'invalid_token' });
      return json(401, 'unauthorized');
    }

    // 2. What to exchange.
    const authorizationCode = await readAuthorizationCode(request);
    if (!authorizationCode) {
      log('bad_request', { reason: 'missing_code' });
      return json(400, 'missing_authorization_code');
    }

    // 3. Exchange with Apple.
    let exchange: AppleExchangeResult;
    try {
      exchange = await deps.exchangeCode(authorizationCode);
    } catch {
      exchange = { ok: false, error: 'network' };
    }
    if (!exchange.ok) {
      const detail: Record<string, string | number> = {};
      if (exchange.status !== undefined) detail.status = exchange.status;
      if (exchange.error) detail.error = exchange.error;
      log('apple_rejected', detail);
      return json(502, 'apple_exchange_failed');
    }

    // 4. Keep it. The user id always comes from the JWT, never from the body.
    try {
      await deps.saveRefreshToken(userId, exchange.refreshToken);
    } catch {
      log('save_failed');
      return json(500, 'save_failed');
    }

    log('saved');
    return empty(204);
  };
}
