import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { headingProps } from '@/ui/accessibility';
import { Button } from '@/ui/Button';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';

export interface TabLockedScreenProps {
  /** Reloads this tab (app/_layout.tsx); works once the other tab is closed. */
  onReload: () => void;
  /**
   * «Cerrar sesión» (the app's sign-out flow, Historia 2.6). This tab does not own the local
   * database, so it is left on the device for the tab that does.
   */
  signOut?: ReactNode;
}

/**
 * Web only: another tab of the app already uses the Reader's local database (only one tab may open
 * it). This tab does not open it and offers to reload once the other tab is closed. Full screen,
 * without the navigation.
 */
export function TabLockedScreen({ onReload, signOut }: TabLockedScreenProps) {
  const { t } = useTranslation();
  return (
    <Screen centered>
      <Text variant="headline" {...headingProps(1)}>
        {t('tabLocked.title')}
      </Text>
      <Text variant="body" color="inkSecondary">
        {t('tabLocked.body')}
      </Text>
      <Button label={t('tabLocked.reload')} hint={t('tabLocked.reloadHint')} onPress={onReload} />
      {signOut}
    </Screen>
  );
}
