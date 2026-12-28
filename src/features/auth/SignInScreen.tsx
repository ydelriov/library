import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  isAppleSignInAvailable,
  isAppleSignInConfigured,
  signInWithApple,
} from '@/data/auth/apple';
import {
  isGoogleSignInConfigured,
  isGoogleSignInSupported,
  signInWithGoogle,
} from '@/data/auth/google';
import { isAppErrorCode, type AppErrorCode, type AppError, type Result } from '@/domain/result';

import { AppleSignInButton } from './AppleSignInButton';
import {
  palette,
  ProviderButton,
  providerStyles,
  type FocusableState,
} from './ProviderButton';

// Outcomes that are not errors for the Reader: closing the sheet or a duplicate tap.
const SILENT_CODES: readonly AppErrorCode[] = ['auth_cancelled', 'auth_in_progress'];
const RETRYABLE_CODES: readonly AppErrorCode[] = ['auth_network', 'auth_unknown'];
// The only codes app/auth-callback.tsx puts in the URL to be shown.
const URL_CODES: readonly AppErrorCode[] = RETRYABLE_CODES;

type Provider = 'google' | 'apple';

const SIGN_IN: Record<Provider, () => Promise<Result<unknown, AppError>>> = {
  google: signInWithGoogle,
  apple: signInWithApple,
};

function isProvider(value: unknown): value is Provider {
  return value === 'google' || value === 'apple';
}

export interface SignInScreenProps {
  /**
   * Outcome of a web sign-in that came back through `/auth-callback` (URL parameters, so they are
   * untrusted: only `auth_network` and `auth_unknown` are shown, anything else is ignored).
   */
  initialError?: unknown;
  /** Provider that was tried, so "Reintentar" repeats it. */
  initialProvider?: unknown;
}

function initialErrorCode(value: unknown): AppErrorCode | null {
  return isAppErrorCode(value) && URL_CODES.includes(value) ? value : null;
}

export function SignInScreen({ initialError, initialProvider }: SignInScreenProps = {}) {
  const { t } = useTranslation();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const colors = palette[scheme];
  const googleConfigured = isGoogleSignInSupported() && isGoogleSignInConfigured();
  const appleConfigured = isAppleSignInConfigured();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [loading, setLoading] = useState<Provider | null>(null);
  const [lastProvider, setLastProvider] = useState<Provider>(
    isProvider(initialProvider) ? initialProvider : 'google',
  );
  const [signInError, setErrorCode] = useState<AppErrorCode | null>(() =>
    initialErrorCode(initialError),
  );
  // Guards a double tap that arrives before the disabled state is rendered.
  const busy = useRef(false);

  useEffect(() => {
    let active = true;
    void isAppleSignInAvailable().then((available) => {
      if (active) setAppleAvailable(available);
    });
    return () => {
      active = false;
    };
  }, []);

  const configured: Record<Provider, boolean> = {
    google: googleConfigured,
    apple: appleConfigured,
  };

  async function handleSignIn(provider: Provider) {
    if (busy.current || !configured[provider]) return;
    busy.current = true;
    setLoading(provider);
    setLastProvider(provider);
    setErrorCode(null);
    // On the web a successful start leaves the page (full redirect) and this never resolves.
    const result = await SIGN_IN[provider]();
    busy.current = false;
    setLoading(null);
    // On success the session guard in app/_layout.tsx moves the Reader on.
    if (!result.ok && !SILENT_CODES.includes(result.error.code)) {
      setErrorCode(result.error.code);
    }
  }

  // The setup message only shows when no offered provider can be used; otherwise each
  // unconfigured button is simply disabled.
  const noneConfigured = !googleConfigured && !(appleAvailable && appleConfigured);
  const errorCode = signInError ?? (noneConfigured ? 'auth_not_configured' : null);

  const googleDisabled = loading !== null || !googleConfigured;
  const appleDisabled = loading !== null || !appleConfigured;

  const appleProps = {
    label: t('signIn.apple'),
    hint: t('signIn.appleHint'),
    loadingLabel: t('signIn.loading'),
    disabled: appleDisabled,
    colors,
    onPress: () => handleSignIn('apple'),
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.column}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
            {t('signIn.title')}
          </Text>
          <Text style={[styles.body, { color: colors.muted }]}>{t('signIn.body')}</Text>

          {/* Apple's own button on iPhone, a regular button on the web (AppleSignInButton.web.tsx)
              and on Android (web flow, no native button there). */}
          {appleAvailable && Platform.OS !== 'android' ? (
            <AppleSignInButton {...appleProps} busy={loading === 'apple'} dark={scheme === 'dark'} />
          ) : null}
          {appleAvailable && Platform.OS === 'android' ? (
            <ProviderButton {...appleProps} loading={loading === 'apple'} />
          ) : null}

          <ProviderButton
            label={t('signIn.google')}
            hint={t('signIn.googleHint')}
            loadingLabel={t('signIn.loading')}
            loading={loading === 'google'}
            disabled={googleDisabled}
            colors={colors}
            onPress={() => handleSignIn('google')}
          />

          {errorCode ? (
            <View accessibilityLiveRegion="polite" style={styles.errorBox}>
              <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>
                {t(`errors.${errorCode}`)}
              </Text>
              {RETRYABLE_CODES.includes(errorCode) ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('signIn.retry')}
                  disabled={loading !== null}
                  onPress={() => handleSignIn(lastProvider)}
                  style={({ focused }: FocusableState) => [
                    styles.retry,
                    focused ? [providerStyles.focusRing, { outlineColor: colors.focus }] : null,
                  ]}
                >
                  <Text style={[styles.retryText, { color: colors.text }]}>{t('signIn.retry')}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  // Readable column on wide screens (web, tablets); full width on phones.
  column: { width: '100%', maxWidth: 480, alignSelf: 'center', gap: 16 },
  title: { fontSize: 34, fontWeight: '700' },
  body: { fontSize: 17 },
  errorBox: { gap: 8 },
  error: { fontSize: 16 },
  retry: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  retryText: { fontSize: 17, fontWeight: '600', textDecorationLine: 'underline' },
});
