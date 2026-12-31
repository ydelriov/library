import { useTranslation } from 'react-i18next';

import { useSignOut } from '@/data/hooks/use-sign-out';
import { Button } from '@/ui/Button';

/**
 * "Cerrar sesión" (Botón secundario), through the app's sign-out flow (Historia 2.6): changes not
 * uploaded go up first («Subiendo tus cambios…»); if they cannot, the Hoja (SignOutConfirmSheet,
 * mounted in app/_layout.tsx) asks before losing them. The session guard in app/_layout.tsx then
 * takes the Reader back to the sign-in screen. Busy while any sign-out runs (one at a time).
 */
export function SignOutButton() {
  const { t } = useTranslation();
  const { state, start } = useSignOut();
  const busy = state.phase === 'uploading' || state.phase === 'signing-out';

  return (
    <Button
      variant="secondary"
      label={t('home.signOut')}
      hint={t('home.signOutHint')}
      loadingLabel={state.phase === 'uploading' ? t('home.uploading') : t('home.signingOut')}
      loading={busy}
      onPress={() => void start()}
    />
  );
}
