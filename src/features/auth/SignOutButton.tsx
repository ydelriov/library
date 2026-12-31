import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { signOut } from '@/data/auth/google';
import { Button } from '@/ui/Button';

/**
 * "Cerrar sesión" (Botón secundario). The local session is always removed (even offline); the
 * session guard in app/_layout.tsx then takes the Reader back to the sign-in screen.
 */
export function SignOutButton() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);

  async function handlePress() {
    if (loading) return;
    setLoading(true);
    await signOut();
    setLoading(false);
  }

  return (
    <Button
      variant="secondary"
      label={t('home.signOut')}
      hint={t('home.signOutHint')}
      loadingLabel={t('home.signingOut')}
      loading={loading}
      onPress={handlePress}
    />
  );
}
