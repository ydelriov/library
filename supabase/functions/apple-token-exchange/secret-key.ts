/**
 * The project's secret key (`sb_secret_…`) for the function's Supabase client. Legacy
 * service_role JWTs are never accepted (AD-13).
 *
 * Sources, in order: the `SB_SECRET_KEY` function secret, then `SUPABASE_SECRET_KEYS` (a JSON
 * object Supabase may provide), taking its `default` entry first and otherwise the first value
 * that is a secret key.
 */
const SECRET_PREFIX = 'sb_secret_';

function isSecretKey(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(SECRET_PREFIX);
}

export function readSecretKey(getEnv: (name: string) => string | undefined): string | null {
  const explicit = getEnv('SB_SECRET_KEY');
  if (isSecretKey(explicit)) return explicit;

  const provided = getEnv('SUPABASE_SECRET_KEYS');
  if (!provided) return null;
  let keys: unknown;
  try {
    keys = JSON.parse(provided);
  } catch {
    return null;
  }
  if (typeof keys !== 'object' || keys === null) return null;
  const record = keys as Record<string, unknown>;
  const candidates = ['default' in record ? record.default : undefined, ...Object.values(record)];
  return candidates.find(isSecretKey) ?? null;
}
