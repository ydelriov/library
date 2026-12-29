import { useRouter } from 'expo-router';

import { SignOutButton } from '@/features/auth/SignOutButton';
import { ProfileScreen } from '@/features/profile/ProfileScreen';

/** Perfil: composes the profile screen with "Cerrar sesión" (features never import each other). */
export default function ProfileRoute() {
  const router = useRouter();
  return (
    <ProfileScreen
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      onOpenPolicy={() => router.push('/privacidad')}
      signOut={<SignOutButton />}
    />
  );
}
