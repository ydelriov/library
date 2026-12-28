import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { installCryptoPolyfill } from './crypto-polyfill';
import { createSecureStorage } from './secure-storage';

installCryptoPolyfill();

/** Fixed key so the stored session can be found without knowing the project ref. */
export const SESSION_STORAGE_KEY = 'sb-library-auth';

export const sessionStorage = createSecureStorage();

/**
 * Public configuration only (AD-13): project URL and publishable key. Legacy `anon` and
 * `service_role` JWT keys are rejected so they never end up in the app.
 */
function readConfig(): { url: string; publishableKey: string } | null {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) return null;
  if (!publishableKey.startsWith('sb_publishable_')) return null;
  // A malformed URL would make createClient throw at launch. The regex does not rely on the
  // runtime's URL parser, whose validation differs between React Native and Node.
  if (!/^https?:\/\/[^\s/?#:]+(:\d+)?(\/\S*)?$/i.test(url)) return null;
  try {
    new URL(url);
  } catch {
    return null;
  }
  return { url, publishableKey };
}

export function isSupabaseConfigured(): boolean {
  return readConfig() !== null;
}

let client: SupabaseClient | null = null;

/** The shared Supabase client, or null when the EXPO_PUBLIC_* variables are missing. */
export function getSupabase(): SupabaseClient | null {
  if (client) return client;
  const config = readConfig();
  if (!config) return null;

  client = createClient(config.url, config.publishableKey, {
    auth: {
      storage: sessionStorage,
      storageKey: SESSION_STORAGE_KEY,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      // PKCE: the Android Apple flow returns a one-time `code` through the deep link, exchanged
      // with the verifier kept in secure-store (never tokens in the URL).
      flowType: 'pkce',
    },
  });

  // Refresh tokens only while the app is in the foreground.
  if (Platform.OS !== 'web') {
    const auth = client.auth;
    if (AppState.currentState === 'active') void auth.startAutoRefresh();
    AppState.addEventListener('change', (state) => {
      if (state === 'active') void auth.startAutoRefresh();
      else void auth.stopAutoRefresh();
    });
  }

  return client;
}
