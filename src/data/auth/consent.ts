import {
  FunctionsFetchError,
  isAuthRetryableFetchError,
  type SupabaseClient,
} from '@supabase/supabase-js';

import { isCountryCode, type CountryCode } from '@/domain/countries';
import { CURRENT_POLICY_VERSION } from '@/domain/policy';
import { appError, err, ok, type AppErrorCode, type Result } from '@/domain/result';

import { getSupabase, sessionStorage } from '../supabase/client';
import { readStoredUserId } from './session';

export const ACCEPT_CONSENT_FUNCTION = 'accept-consent';

/** How long the profile check may take before the Reader is treated as offline. */
export const ONBOARDING_CHECK_TIMEOUT_MS = 10_000;

/** `required`: no profile yet, the onboarding must be completed. `done`: consent registered. */
export type OnboardingStatus = 'required' | 'done';

/**
 * Per-`uid` marker that this device already saw the Reader's profile, so the app opens offline
 * without the onboarding. Historia 1.7 replaces it with the profile kept in SQLite.
 */
const ONBOARDED_KEY_PREFIX = 'library-onboarded.';
const ONBOARDED_VALUE = '1';

// Only characters that expo-secure-store accepts in a key.
function onboardedKey(userId: string): string {
  return `${ONBOARDED_KEY_PREFIX}${userId.replace(/[^A-Za-z0-9._-]/g, '_')}`;
}

type Listener = (userId: string) => void;
const listeners = new Set<Listener>();

/** Called when a Reader's consent is registered on this device (use-onboarding listens). */
export function onOnboarded(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function rememberOnboarded(userId: string): Promise<void> {
  try {
    await sessionStorage.setItem(onboardedKey(userId), ONBOARDED_VALUE);
  } catch {
    // Not remembered: the next start asks Supabase again.
  }
}

/**
 * Removes the stored Reader's marker. Called by sign-out (src/data/auth/google*.ts) before the
 * session is deleted, so nothing about that Reader is left on the device.
 */
export async function forgetOnboardedForStoredUser(): Promise<void> {
  try {
    const userId = await readStoredUserId();
    if (userId) await sessionStorage.removeItem(onboardedKey(userId));
  } catch {
    // Nothing that could be removed.
  }
}

/** A failure to reach Supabase at all (offline, timeout), as opposed to an answer with an error. */
function isNetworkFailure(cause: unknown): boolean {
  if (isAuthRetryableFetchError(cause)) return true;
  // By name too: the class may come from another realm or copy of the code.
  const name = (cause as { name?: unknown } | null)?.name;
  return cause instanceof TypeError || name === 'TypeError' || name === 'AbortError';
}

async function isRememberedOnboarded(userId: string): Promise<boolean> {
  try {
    return (await sessionStorage.getItem(onboardedKey(userId))) === ONBOARDED_VALUE;
  } catch {
    return false;
  }
}

async function readOwnProfile(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ found: boolean; error: unknown; network: boolean }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ONBOARDING_CHECK_TIMEOUT_MS);
  try {
    // A soft-deleted profile (deleted_at set) does not count as a registered consent.
    const { data, error, status } = await supabase
      .from('profiles')
      .select('id')
      .eq('id', userId)
      .is('deleted_at', null)
      .abortSignal(controller.signal)
      .maybeSingle();
    // supabase-js reports a fetch that never got an answer (offline, aborted) with status 0; any
    // HTTP answer, 5xx included, is a server error.
    return { found: data !== null && data !== undefined, error, network: status === 0 };
  } catch (cause) {
    return { found: false, error: cause, network: isNetworkFailure(cause) };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Whether the Reader `userId` still has to complete the onboarding. Reads the Reader's own row in
 * `profiles` (RLS: only their own), which `accept_consent` creates together with the consent. Once
 * seen, it is remembered for this `uid`, so later starts (also offline) do not ask again.
 *
 * Errors: `consent_network` when Supabase cannot be reached (or does not answer in time),
 * `consent_unknown` for any other failure. The caller shows the onboarding with a way to retry.
 */
export async function fetchOnboardingStatus(userId: string): Promise<Result<OnboardingStatus>> {
  if (await isRememberedOnboarded(userId)) return ok('done');

  const supabase = getSupabase();
  if (!supabase) return err(appError('consent_unknown', new Error('Supabase is not configured')));

  const { found, error, network } = await readOwnProfile(supabase, userId);
  if (error) return err(appError(network ? 'consent_network' : 'consent_unknown', error));
  if (!found) return ok('required');
  await rememberOnboarded(userId);
  return ok('done');
}

/**
 * "Aceptar" in the onboarding: sends the chosen country and the current policy version to the
 * `accept-consent` Edge Function, which creates `consents` and `profiles` in one transaction.
 * Needs a connection: without it nothing is registered and `consent_network` is returned.
 * On success the Reader is remembered as onboarded and the listeners are told.
 */
export async function acceptConsent(country: CountryCode): Promise<Result<void>> {
  if (!isCountryCode(country)) {
    return err(appError('consent_unknown', new Error('Unknown country code')));
  }
  const supabase = getSupabase();
  if (!supabase) return err(appError('consent_unknown', new Error('Supabase is not configured')));

  // The function needs a valid access token; an expired one is refreshed here, which also
  // needs the network.
  let userId: string | undefined;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      return err(appError(isAuthRetryableFetchError(error) ? 'consent_network' : 'consent_unknown', error));
    }
    userId = data.session?.user.id;
  } catch (cause) {
    return err(appError(isNetworkFailure(cause) ? 'consent_network' : 'consent_unknown', cause));
  }
  if (!userId) return err(appError('consent_unknown', new Error('No session')));

  let error: unknown;
  try {
    ({ error } = await supabase.functions.invoke(ACCEPT_CONSENT_FUNCTION, {
      body: { country, policyVersion: CURRENT_POLICY_VERSION },
    }));
  } catch (cause) {
    error = new FunctionsFetchError(cause);
  }
  if (error) {
    // By name, not instanceof: the error class may come from another copy of the package.
    const name = (error as { name?: unknown }).name;
    const code: AppErrorCode = name === 'FunctionsFetchError' ? 'consent_network' : 'consent_unknown';
    return err(appError(code, error));
  }

  await rememberOnboarded(userId);
  for (const listener of [...listeners]) listener(userId);
  return ok(undefined);
}
