import { FunctionsFetchError, isAuthRetryableFetchError } from '@supabase/supabase-js';

import { isCountryCode, type CountryCode } from '@/domain/countries';
import { CURRENT_POLICY_VERSION } from '@/domain/policy';
import { appError, err, ok, type AppErrorCode, type Result } from '@/domain/result';

import { readLocalProfile, storeProfile } from '../db/session-database';
import { profileFromRow } from '../db/case';
import { fetchRemoteProfile, fetchRemoteProfileRow } from '../repositories/profile-repository';
import { getSupabase } from '../supabase/client';
import { isNetworkFailure } from '../supabase/network';

export const ACCEPT_CONSENT_FUNCTION = 'accept-consent';

/** `required`: no profile yet, the onboarding must be completed. `done`: consent registered. */
export type OnboardingStatus = 'required' | 'done';

type Listener = (userId: string) => void;
const listeners = new Set<Listener>();

/** Called when a Reader's consent is registered on this device (use-onboarding listens). */
export function onOnboarded(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Brings the Reader's profile from Supabase into the local database; failures are left for later. */
async function keepRemoteProfile(userId: string): Promise<void> {
  const remote = await fetchRemoteProfile(userId);
  if (remote.ok && remote.value) await storeProfile(remote.value);
}

/**
 * Whether the Reader `userId` still has to complete the onboarding. First the profile kept in the
 * Reader's local database (Historia 1.7: this is what lets the app open offline); without it, the
 * Reader's own row in Supabase `profiles` (RLS: only their own), which `accept_consent` creates
 * together with the consent. A profile found there is kept in the local database (a row this app
 * cannot read, such as a country it does not list yet, still counts as done but is not kept).
 *
 * Errors: `consent_network` when Supabase cannot be reached (or does not answer in time),
 * `consent_unknown` for any other failure. The caller shows the onboarding with a way to retry.
 */
export async function fetchOnboardingStatus(userId: string): Promise<Result<OnboardingStatus>> {
  if (await readLocalProfile(userId)) return ok('done');

  const remote = await fetchRemoteProfileRow(userId);
  if (!remote.ok) {
    const code: AppErrorCode = remote.error.code === 'profile_network' ? 'consent_network' : 'consent_unknown';
    return err(appError(code, remote.error.cause));
  }
  if (!remote.value) return ok('required');
  // The own row exists: consent is registered. Keep it locally only if it is a valid profile.
  const profile = profileFromRow(remote.value);
  if (profile) await storeProfile(profile);
  return ok('done');
}

/**
 * "Aceptar" in the onboarding: sends the chosen country and the current policy version to the
 * `accept-consent` Edge Function, which creates `consents` and `profiles` in one transaction.
 * Needs a connection: without it nothing is registered and `consent_network` is returned.
 * On success the listeners are told, and the new profile is brought into the local database.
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

  // The profile now exists in Supabase: keep it on the device without delaying the Reader.
  void keepRemoteProfile(userId);
  for (const listener of [...listeners]) listener(userId);
  return ok(undefined);
}
