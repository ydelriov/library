import '@/i18n';

import { SplashScreen, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { useSession } from '@/data/hooks/use-session';

// Keep the splash screen until the stored session has been read.
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const session = useSession();
  const loading = session.status === 'loading';
  const signedIn = session.status === 'signedIn';

  useEffect(() => {
    if (!loading) void SplashScreen.hideAsync();
  }, [loading]);

  if (loading) return null;

  return (
    <>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="index" />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
        {/* Web sign-in return (Historia 1.5): reachable signed in or out. */}
        <Stack.Screen name="auth-callback" />
      </Stack>
      <StatusBar style="auto" />
    </>
  );
}
