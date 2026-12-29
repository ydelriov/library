import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { Button } from '@/ui/Button';
import { Screen } from '@/ui/Screen';
import { useColors } from '@/ui/theme';

export interface TabLockedScreenProps {
  /** Reloads this tab (app/_layout.tsx); works once the other tab is closed. */
  onReload: () => void;
}

/**
 * Web only: another tab of the app already uses the Reader's local database (only one tab may open
 * it). This tab does not open it and offers to reload once the other tab is closed.
 */
export function TabLockedScreen({ onReload }: TabLockedScreenProps) {
  const { t } = useTranslation();
  const colors = useColors();
  return (
    <Screen centered>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
        {t('tabLocked.title')}
      </Text>
      <Text style={[styles.body, { color: colors.muted }]}>{t('tabLocked.body')}</Text>
      <Button label={t('tabLocked.reload')} hint={t('tabLocked.reloadHint')} onPress={onReload} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 28, fontWeight: '700' },
  body: { fontSize: 17 },
});
