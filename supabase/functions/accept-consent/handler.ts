/**
 * accept-consent: records that the Reader accepted the privacy policy (Ley 1581) and creates their
 * profile with the chosen country, both in one transaction (`accept_consent` in SQL). Until this
 * answers 204 the app does not leave the onboarding (AD-11).
 *
 * Pure request handling with injected dependencies (index.ts wires Deno and Supabase), so every row
 * of the spec's matrix is tested without network. Called from the browser too, so it answers the
 * CORS preflight and adds the CORS headers to every response.
 */
import { isCountryCode } from '../_shared/countries.ts';
import { CURRENT_POLICY_VERSION } from '../_shared/policy.ts';

export interface HandlerDeps {
  /** Validates the Supabase access token. Returns the user id (`sub`), or null when invalid. */
  verifyUser(jwt: string): Promise<string | null>;
  /** Calls `accept_consent` (consent + profile in one transaction). Throws on failure. */
  acceptConsent(userId: string, country: string, policyVersion: string): Promise<void>;
  /** CORS headers added to every response (the web app calls this function). */
  corsHeaders?: Record<string, string>;
  /** Logs an outcome. Never receives tokens, emails or ids. */
  log?(event: string, detail?: Record<string, string | number>): void;
}

interface ConsentRequest {
  country: string;
  policyVersion: string;
}

type BodyResult = { ok: true; value: ConsentRequest } | { ok: false; reason: string };

function bearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization');
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

async function readBody(request: Request): Promise<BodyResult> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { ok: false, reason: 'invalid_json' };
  }
  if (typeof body !== 'object' || body === null) return { ok: false, reason: 'invalid_json' };
  const { country, policyVersion } = body as { country?: unknown; policyVersion?: unknown };
  if (!isCountryCode(country)) return { ok: false, reason: 'invalid_country' };
  if (policyVersion !== CURRENT_POLICY_VERSION) return { ok: false, reason: 'invalid_policy_version' };
  return { ok: true, value: { country, policyVersion } };
}

export function createHandler(deps: HandlerDeps): (request: Request) => Promise<Response> {
  const log = deps.log ?? (() => {});
  const cors = deps.corsHeaders ?? {};

  function empty(status: number, headers: Record<string, string> = {}): Response {
    return new Response(null, { status, headers: { ...cors, ...headers } });
  }

  function json(status: number, error: string): Response {
    return new Response(JSON.stringify({ error }), {
      status,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  return async (request) => {
    if (request.method === 'OPTIONS') return empty(204);
    if (request.method !== 'POST') return empty(405, { Allow: 'POST, OPTIONS' });

    // 1. Who is accepting: the JWT is validated here, in code (AD-11).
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

    // 2. What is accepted: a listed country and the current policy version.
    const body = await readBody(request);
    if (!body.ok) {
      log('bad_request', { reason: body.reason });
      return json(400, body.reason);
    }

    // 3. Consent and profile in one transaction. The user id always comes from the JWT.
    try {
      await deps.acceptConsent(userId, body.value.country, body.value.policyVersion);
    } catch {
      log('save_failed');
      return json(500, 'save_failed');
    }

    log('accepted', { country: body.value.country, policyVersion: body.value.policyVersion });
    return empty(204);
  };
}
