import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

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
import { headingProps, visuallyHidden } from '@/ui/accessibility';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { TextLink } from '@/ui/TextLink';
import { useTheme } from '@/ui/theme';
import { Wordmark } from '@/ui/Wordmark';

import { AppleSignInButton } from './AppleSignInButton';
import { ProviderButton } from './ProviderButton';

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
  const { colors, dark } = useTheme();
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
    <Screen centered>
          <View style={styles.brand}>
            <Wordmark label={t('brand.name')} />
            <Text style={visuallyHidden} {...headingProps(1)}>
              {t('signIn.title')}
            </Text>
          </View>
          <Text variant="body" color="inkSecondary">
            {t('signIn.body')}
          </Text>

          {/* Apple's own button on iPhone, a regular button on the web (AppleSignInButton.web.tsx)
              and on Android (web flow, no native button there). */}
          {appleAvailable && Platform.OS !== 'android' ? (
            <AppleSignInButton {...appleProps} busy={loading === 'apple'} dark={dark} />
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
              <Text variant="body-sm" color="error" accessibilityRole="alert">
                {t(`errors.${errorCode}`)}
              </Text>
              {RETRYABLE_CODES.includes(errorCode) ? (
                <TextLink
                  label={t('signIn.retry')}
                  role="button"
                  disabled={loading !== null}
                  onPress={() => handleSignIn(lastProvider)}
                />
              ) : null}
            </View>
          ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center' },
  errorBox: { gap: 8 },
});
