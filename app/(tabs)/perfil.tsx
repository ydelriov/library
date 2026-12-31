import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { SignOutButton } from '@/features/auth/SignOutButton';
import { ProfileScreen } from '@/features/profile/ProfileScreen';
import { useDocumentTitle } from '@/ui/useDocumentTitle';

/**
 * Perfil tab: composes the profile screen with "Cerrar sesión" (features never import each other).
 * A tab stays mounted (scroll kept), so each new visit asks the screen to read the country again,
 * as when Perfil was a pushed screen (Épica 1).
 */
export default function PerfilRoute() {
  const { t } = useTranslation();
  const router = useRouter();
  useDocumentTitle(t('nav.documentTitle', { screen: t('profile.title') }));
  const [visit, setVisit] = useState(0);
  const focusedBefore = useRef(false);
  useFocusEffect(
    useCallback(() => {
      // The first focus is the mount, which already reads.
      if (focusedBefore.current) setVisit((count) => count + 1);
      focusedBefore.current = true;
    }, []),
  );
  return (
    <ProfileScreen
      visit={visit}
      onOpenPolicy={() => router.push('/privacidad')}
      signOut={<SignOutButton />}
    />
  );
}
