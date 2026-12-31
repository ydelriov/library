import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { completeWebSignIn } from '@/data/auth/web-oauth';
import { useSession } from '@/data/hooks/use-session';
import {
  CALLBACK_TIMEOUT_MS,
  callbackRoute,
  type CallbackOutcome,
} from '@/features/auth/auth-callback-route';
import { Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { spacing } from '@/ui/tokens';
import { useDocumentTitle } from '@/ui/useDocumentTitle';

/**
 * Where Google and Apple send the browser back after the web sign-in (Historia 1.5). Exchanges the
 * one-time code for the session, then replaces this URL (the code never stays in the history): home
 * when the Reader is in, otherwise the sign-in screen with the error code and the provider tried
 * (no personal data). Gives up after CALLBACK_TIMEOUT_MS. Outside the session guards: it must open
 * signed in or out. On iPhone and Android it never opens (app/+native-intent.tsx).
 */
export default function AuthCallbackScreen() {
  const { t } = useTranslation();
  useDocumentTitle(t('nav.documentTitle', { screen: t('authCallback.documentScreen') }));
  const router = useRouter();
  const session = useSession();
  const colors = useColors();
  const [outcome, setOutcome] = useState<CallbackOutcome | null>(null);
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    let active = true;
    // The URL is only read in the browser, after the static HTML has loaded.
    void completeWebSignIn(globalThis.location?.href ?? '').then((result) => {
      if (!active) return;
      setOutcome(
        result.ok
          ? { ok: true, provider: result.value.provider }
          : { ok: false, code: result.error.code, provider: result.error.provider },
      );
    });
    const timer = setTimeout(() => setTimedOut(true), CALLBACK_TIMEOUT_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  const status = session.status;
  useEffect(() => {
    const route = callbackRoute(outcome, status, timedOut);
    if (route) router.replace(route);
  }, [outcome, status, timedOut, router]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View accessibilityLiveRegion="polite" style={styles.status}>
        <ActivityIndicator color={colors.accent} />
        <Text variant="body">{t('authCallback.loading')}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing['6'] },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing['3'] },
});
