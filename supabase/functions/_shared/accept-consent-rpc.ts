/**
 * Name and argument names of the SQL function `accept_consent`
 * (supabase/migrations/20261229000000_profiles_consents.sql). The Edge Function builds its RPC call
 * from here, and tests/sql/profiles-consents.test.ts calls the real SQL function with these same
 * names, so renaming one side alone fails the tests.
 */
export const ACCEPT_CONSENT_RPC = 'accept_consent';

export function acceptConsentArgs(
  userId: string,
  country: string,
  policyVersion: string,
): { p_user_id: string; p_country: string; p_policy_version: string } {
  return { p_user_id: userId, p_country: country, p_policy_version: policyVersion };
}
