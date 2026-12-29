import '@/i18n';

import { SplashScreen, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { useOnboarding } from '@/data/hooks/use-onboarding';
import { useSession } from '@/data/hooks/use-session';

// Keep the splash screen until the stored session (and the Reader's consent) has been read.
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const session = useSession();
  const signedIn = session.status === 'signedIn';
  const onboarding = useOnboarding(session.status === 'signedIn' ? session.userId : null);
  const loading = session.status === 'loading' || (signedIn && onboarding.status === 'loading');
  const onboarded = signedIn && onboarding.status === 'done';

  useEffect(() => {
    if (!loading) void SplashScreen.hideAsync();
  }, [loading]);

  if (loading) return null;

  return (
    <>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={onboarded}>
          <Stack.Screen name="index" />
          <Stack.Screen name="profile" />
        </Stack.Protected>
        {/* Historia 1.6: signed in without a registered consent, nothing else is reachable. */}
        <Stack.Protected guard={signedIn && !onboarded}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
        {/* Web sign-in return (Historia 1.5): reachable signed in or out. */}
        <Stack.Screen name="auth-callback" />
        {/* Privacy policy: readable signed in or out (onboarding, Perfil, /privacidad on the web). */}
        <Stack.Screen name="privacidad" />
      </Stack>
      <StatusBar style="auto" />
    </>
  );
}
