import '@/i18n';

import { DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { useCoverUri } from '@/data/hooks/use-cover-uri';
import { useDatabaseState } from '@/data/hooks/use-database-mode';
import { useOnboarding } from '@/data/hooks/use-onboarding';
import { useSession } from '@/data/hooks/use-session';
import { useSyncEngine } from '@/data/hooks/use-sync-engine';
import { useAppOutdated } from '@/data/hooks/use-sync-status';
import { SignOutButton } from '@/features/auth/SignOutButton';
import { SignOutConfirmSheet } from '@/features/auth/SignOutConfirmSheet';
import { TabLockedScreen } from '@/features/session/TabLockedScreen';
import { useReducedMotion } from '@/ui/accessibility';
import { CoverUriProvider } from '@/ui/Cover';
import { useAppFonts } from '@/ui/fonts';
import { useTheme } from '@/ui/theme';
import { hideScopedToast, hideToast, ToastHost } from '@/ui/Toast';
import { TypographyProvider } from '@/ui/typography';

// Keep the splash screen until the fonts, the stored session and the Reader's consent are read.
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const { t } = useTranslation();
  const session = useSession();
  const signedIn = session.status === 'signedIn';
  const onboarding = useOnboarding(session.status === 'signedIn' ? session.userId : null);
  // Literata and Nunito; if they fail, the app goes on with the system font.
  const fonts = useAppFonts();
  const loading =
    fonts === 'loading' ||
    session.status === 'loading' ||
    (signedIn && onboarding.status === 'loading');
  // The signed-in Reader's changes go up by themselves (Historia 2.4).
  useSyncEngine();
  // The server needs a newer app: only the mandatory update screen is reachable.
  const outdated = useAppOutdated();
  const onboarded = signedIn && onboarding.status === 'done' && !outdated;
  // Any screen the Reader is on gives way to the update screen in the same render.
  const updateRedirect = signedIn && outdated ? 'update-required' : undefined;
  const database = useDatabaseState();
  // Web: another tab owns this Reader's local database; this one shows a notice and opens nothing.
  const tabLocked =
    signedIn && database.mode === 'locked' && database.userId === session.userId;
  const { dark, colors } = useTheme();
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (!loading) void SplashScreen.hideAsync();
  }, [loading]);

  // Signed out: a Toast that acts for the Reader (e.g. «Deshacer») goes away with them.
  useEffect(() => {
    if (!signedIn) hideScopedToast();
  }, [signedIn]);

  // A locked tab shows no Toast: drop the one on screen, so it does not come back later.
  useEffect(() => {
    if (tabLocked) hideToast();
  }, [tabLocked]);

  if (loading) return null;

  // Navigation surfaces (scene and card backgrounds) in the Readi palette, light or dark.
  const base = dark ? DarkTheme : DefaultTheme;
  const navigationTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.accent,
      background: colors.background,
      card: colors.tabBarBg,
      text: colors.ink,
      border: colors.border,
      notification: colors.error,
    },
  };

  return (
    <TypographyProvider fonts={fonts}>
      <CoverUriProvider useUri={useCoverUri}>
        <ThemeProvider value={navigationTheme}>
          {tabLocked ? (
            <TabLockedScreen onReload={() => globalThis.location?.reload()} signOut={<SignOutButton />} />
          ) : (
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Protected guard={onboarded} redirectTo={updateRedirect}>
                {/* Leyendo · Biblioteca · Descubrir · Perfil, with the bottom bar or the side rail. */}
                <Stack.Screen name="(tabs)" />
                {/* Agregar is a modal flow over the tabs; closing it returns to the tab it came from. */}
                <Stack.Screen
                  name="agregar"
                  options={{ presentation: 'modal', animation: reducedMotion ? 'none' : 'default' }}
                />
                {/* Historia 2.10: the Escáner (iPhone and Android), on the whole screen without the bar. */}
                <Stack.Screen
                  name="escaner"
                  options={{ presentation: 'fullScreenModal', animation: reducedMotion ? 'none' : 'default' }}
                />
                {/* Old address of Perfil (Épica 1): redirects to the /perfil tab. Guarded, so a signed-out
                    visit falls back to the entry like any other screen. */}
                <Stack.Screen name="profile" />
              </Stack.Protected>
              {/* Historia 1.6: signed in without a registered consent, nothing else is reachable. */}
              <Stack.Protected
                guard={signedIn && !outdated && onboarding.status !== 'done'}
                redirectTo={updateRedirect}
              >
                <Stack.Screen name="onboarding" />
              </Stack.Protected>
              {/* Historia 2.4: the server answered app_outdated; nothing else until the update. */}
              <Stack.Protected guard={signedIn && outdated}>
                <Stack.Screen name="update-required" />
              </Stack.Protected>
              <Stack.Protected guard={!signedIn}>
                <Stack.Screen name="sign-in" />
              </Stack.Protected>
              {/* Web sign-in return (Historia 1.5): reachable signed in or out. */}
              <Stack.Screen name="auth-callback" />
              {/* Privacy policy: readable signed in or out (onboarding, Perfil, /privacidad on the web). */}
              <Stack.Screen name="privacidad" />
            </Stack>
          )}
          {/* One Toast over every screen: it outlives Agregar, which closes as it appears. */}
          {tabLocked ? null : <ToastHost closeLabel={t('agregar.close')} />}
          {/* Historia 2.6: the Hoja that asks before a sign-out loses changes (every sign-out button). */}
          <SignOutConfirmSheet />
          <StatusBar style="auto" />
        </ThemeProvider>
      </CoverUriProvider>
    </TypographyProvider>
  );
}
