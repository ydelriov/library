import { useRouter } from 'expo-router';

import { SignOutButton } from '@/features/auth/SignOutButton';
import { OnboardingScreen } from '@/features/onboarding/OnboardingScreen';

/**
 * Only reachable signed in without a registered consent (guard in app/_layout.tsx). "Cerrar sesión"
 * is the way out for a Reader who does not accept or used the wrong account.
 */
export default function OnboardingRoute() {
  const router = useRouter();
  return (
    <OnboardingScreen onReadPolicy={() => router.push('/privacidad')} signOut={<SignOutButton />} />
  );
}
