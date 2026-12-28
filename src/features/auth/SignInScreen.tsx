import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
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
import type { AppErrorCode, AppError, Result } from '@/domain/result';

import { AppleSignInButton } from './AppleSignInButton';

const palette = {
  light: {
    background: '#FFFFFF',
    text: '#1A1A1A',
    muted: '#4A4A4A',
    button: '#1A1A1A',
    // `button` at 50% over the background: dims without fading the focus ring.
    buttonDisabled: '#8C8C8C',
    buttonText: '#FFFFFF',
    error: '#B3261E',
    focus: '#0B57D0',
  },
  dark: {
    background: '#121212',
    text: '#F2F2F2',
    muted: '#C7C7C7',
    button: '#F2F2F2',
    buttonDisabled: '#828282',
    buttonText: '#121212',
    error: '#F2B8B5',
    focus: '#A8C7FA',
  },
};

// Outcomes that are not errors for the Reader: closing the sheet or a duplicate tap.
const SILENT_CODES: readonly AppErrorCode[] = ['auth_cancelled', 'auth_in_progress'];
const RETRYABLE_CODES: readonly AppErrorCode[] = ['auth_network', 'auth_unknown'];

type Provider = 'google' | 'apple';

const SIGN_IN: Record<Provider, () => Promise<Result<unknown, AppError>>> = {
  google: signInWithGoogle,
  apple: signInWithApple,
};

export function SignInScreen() {
  const { t } = useTranslation();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const colors = palette[scheme];
  // On the web Google is shown disabled with a message until Historia 1.5.
  const googleSupported = isGoogleSignInSupported();
  const googleSetUp = isGoogleSignInConfigured();
  const googleConfigured = googleSupported && googleSetUp;
  const appleConfigured = isAppleSignInConfigured();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [loading, setLoading] = useState<Provider | null>(null);
  const [lastProvider, setLastProvider] = useState<Provider>('google');
  const [signInError, setErrorCode] = useState<AppErrorCode | null>(null);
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
    const result = await SIGN_IN[provider]();
    busy.current = false;
    setLoading(null);
    // On success the session guard in app/_layout.tsx moves the Reader on.
    if (!result.ok && !SILENT_CODES.includes(result.error.code)) {
      setErrorCode(result.error.code);
    }
  }

  // The setup message only shows when no offered provider can be used; otherwise each
  // unconfigured button is simply disabled. Where no provider is supported yet (the web until
  // Historia 1.5), the "coming soon" message explains it, and the setup message still shows when
  // the build lacks the Supabase variables, so a broken deploy is visible.
  const noneSupported = !googleSupported && !appleAvailable;
  const noneConfigured = noneSupported
    ? !googleSetUp && !appleConfigured
    : !googleConfigured && !(appleAvailable && appleConfigured);
  const errorCode = signInError ?? (noneConfigured ? 'auth_not_configured' : null);

  const googleDisabled = loading !== null || !googleConfigured;
  const appleDisabled = loading !== null || !appleConfigured;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.column}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
            {t('signIn.title')}
          </Text>
          <Text style={[styles.body, { color: colors.muted }]}>{t('signIn.body')}</Text>

          {appleAvailable && Platform.OS === 'ios' ? (
            <AppleSignInButton
              label={t('signIn.apple')}
              hint={t('signIn.appleHint')}
              disabled={appleDisabled}
              busy={loading === 'apple'}
              dark={scheme === 'dark'}
              onPress={() => handleSignIn('apple')}
            />
          ) : null}

          {appleAvailable && Platform.OS !== 'ios' ? (
            <ProviderButton
              label={t('signIn.apple')}
              hint={t('signIn.appleHint')}
              loadingLabel={t('signIn.loading')}
              loading={loading === 'apple'}
              disabled={appleDisabled}
              colors={colors}
              onPress={() => handleSignIn('apple')}
            />
          ) : null}

          <ProviderButton
            label={t('signIn.google')}
            hint={t('signIn.googleHint')}
            loadingLabel={t('signIn.loading')}
            loading={loading === 'google'}
            disabled={googleDisabled}
            unavailableMessage={googleSupported ? undefined : t('signIn.webSoon')}
            colors={colors}
            onPress={() => handleSignIn('google')}
          />
          {googleSupported ? null : (
            <Text style={[styles.notice, { color: colors.muted }]}>{t('signIn.webSoon')}</Text>
          )}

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
                    focused ? [styles.focusRing, { outlineColor: colors.focus }] : null,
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

/** react-native-web also reports keyboard focus to Pressable styles (absent on native). */
type FocusableState = { pressed: boolean; focused?: boolean };

interface ProviderButtonProps {
  label: string;
  hint: string;
  loadingLabel: string;
  loading: boolean;
  disabled: boolean;
  /**
   * Shown dimmed and does nothing, but stays reachable with Tab and announces this message. A
   * disabled button cannot be focused in the browser, so the Reader would never learn why.
   */
  unavailableMessage?: string;
  colors: (typeof palette)['light'];
  onPress: () => void;
}

function ProviderButton({
  label,
  hint,
  loadingLabel,
  loading,
  disabled,
  unavailableMessage,
  colors,
  onPress,
}: ProviderButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unavailableMessage ? `${label}. ${unavailableMessage}` : label}
      accessibilityHint={unavailableMessage ? undefined : hint}
      accessibilityState={{ disabled, busy: loading }}
      disabled={disabled && !unavailableMessage}
      onPress={unavailableMessage ? undefined : onPress}
      style={({ pressed, focused }: FocusableState) => [
        styles.button,
        {
          backgroundColor: disabled ? colors.buttonDisabled : colors.button,
          opacity: !disabled && pressed ? 0.8 : 1,
        },
        focused ? [styles.focusRing, { outlineColor: colors.focus }] : null,
      ]}
    >
      {loading ? <ActivityIndicator color={colors.buttonText} /> : null}
      <Text style={[styles.buttonText, { color: colors.buttonText }]}>
        {loading ? loadingLabel : label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  // Readable column on wide screens (web, tablets); full width on phones.
  column: { width: '100%', maxWidth: 480, alignSelf: 'center', gap: 16 },
  title: { fontSize: 34, fontWeight: '700' },
  body: { fontSize: 17 },
  button: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonText: { fontSize: 17, fontWeight: '600' },
  notice: { fontSize: 15 },
  focusRing: { outlineStyle: 'solid', outlineWidth: 3, outlineOffset: 2 },
  errorBox: { gap: 8 },
  error: { fontSize: 16 },
  retry: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  retryText: { fontSize: 17, fontWeight: '600', textDecorationLine: 'underline' },
});
