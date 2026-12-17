import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { isGoogleSignInConfigured, signInWithGoogle } from '@/data/auth/google';
import type { AppErrorCode } from '@/domain/result';

const palette = {
  light: {
    background: '#FFFFFF',
    text: '#1A1A1A',
    muted: '#4A4A4A',
    button: '#1A1A1A',
    buttonText: '#FFFFFF',
    error: '#B3261E',
  },
  dark: {
    background: '#121212',
    text: '#F2F2F2',
    muted: '#C7C7C7',
    button: '#F2F2F2',
    buttonText: '#121212',
    error: '#F2B8B5',
  },
};

// Outcomes that are not errors for the Reader: closing the sheet or a duplicate tap.
const SILENT_CODES: readonly AppErrorCode[] = ['auth_cancelled', 'auth_in_progress'];
const RETRYABLE_CODES: readonly AppErrorCode[] = ['auth_network', 'auth_unknown'];

export function SignInScreen() {
  const { t } = useTranslation();
  const colors = palette[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const configured = isGoogleSignInConfigured();
  const [loading, setLoading] = useState(false);
  const [errorCode, setErrorCode] = useState<AppErrorCode | null>(
    configured ? null : 'auth_not_configured',
  );
  // Guards a double tap that arrives before the disabled state is rendered.
  const busy = useRef(false);

  async function handleGoogle() {
    if (busy.current || !configured) return;
    busy.current = true;
    setLoading(true);
    setErrorCode(null);
    const result = await signInWithGoogle();
    busy.current = false;
    setLoading(false);
    // On success the session guard in app/_layout.tsx moves the Reader on.
    if (!result.ok && !SILENT_CODES.includes(result.error.code)) {
      setErrorCode(result.error.code);
    }
  }

  const disabled = loading || !configured;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
          {t('signIn.title')}
        </Text>
        <Text style={[styles.body, { color: colors.muted }]}>{t('signIn.body')}</Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('signIn.google')}
          accessibilityHint={t('signIn.googleHint')}
          accessibilityState={{ disabled, busy: loading }}
          disabled={disabled}
          onPress={handleGoogle}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: colors.button, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
          ]}
        >
          {loading ? <ActivityIndicator color={colors.buttonText} /> : null}
          <Text style={[styles.buttonText, { color: colors.buttonText }]}>
            {loading ? t('signIn.loading') : t('signIn.google')}
          </Text>
        </Pressable>

        {errorCode ? (
          <View accessibilityLiveRegion="polite" style={styles.errorBox}>
            <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>
              {t(`errors.${errorCode}`)}
            </Text>
            {RETRYABLE_CODES.includes(errorCode) ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('signIn.retry')}
                disabled={loading}
                onPress={handleGoogle}
                style={styles.retry}
              >
                <Text style={[styles.retryText, { color: colors.text }]}>{t('signIn.retry')}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 16 },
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
  errorBox: { gap: 8 },
  error: { fontSize: 16 },
  retry: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  retryText: { fontSize: 17, fontWeight: '600', textDecorationLine: 'underline' },
});
