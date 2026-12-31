import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { IconButton } from '@/ui/IconButton';
import { spacing } from '@/ui/tokens';

export interface BookHeaderProps {
  /** «Volver»: back to where the Reader came from. */
  onBack: () => void;
  /** The Menú «…» on the right (absent when no option applies). */
  menu?: ReactNode;
}

/** The Ficha's header (EXPERIENCE.md § Ficha del libro, block 1): back on the left, Menú «…» on the right. */
export function BookHeader({ onBack, menu }: BookHeaderProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.header}>
      <IconButton icon="atras" label={t('ficha.back')} hint={t('ficha.backHint')} onPress={onBack} />
      {menu ?? null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing['3'] },
});
