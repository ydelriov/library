import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useSignOut } from '@/data/hooks/use-sign-out';
import { Button } from '@/ui/Button';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { spacing } from '@/ui/tokens';

/**
 * The Hoja that asks before signing out would lose changes (Historia 2.6): offline, after an upload
 * that did not end, or with an expired session. Mount it once, over the app (app/_layout.tsx): every
 * «Cerrar sesión» and «Volver a entrar» goes through the same flow. «Cancelar», «Cerrar», Esc and
 * atrás touch nothing; «Cerrar sesión y perderlos» signs out and deletes this device's data.
 */
export function SignOutConfirmSheet() {
  const { t } = useTranslation();
  const { state, confirm, cancel } = useSignOut();
  const visible = state.phase === 'confirm';
  const counts = state.phase === 'confirm' ? state.counts : null;
  const countText = counts
    ? [
        t('signOutSheet.pending', { count: counts.pending }),
        counts.dead > 0 ? t('signOutSheet.dead', { count: counts.dead }) : null,
      ]
        .filter(Boolean)
        .join(' ') + '.'
    : '';

  return (
    <Sheet visible={visible} title={t('signOutSheet.title')} closeLabel={t('signOutSheet.close')} onClose={cancel}>
      <Text variant="body">{t('signOutSheet.body')}</Text>
      <Text variant="body-strong">{countText}</Text>
      <View style={styles.actions}>
        <Button
          variant="destructive"
          align="stretch"
          label={t('signOutSheet.confirm')}
          hint={t('signOutSheet.confirmHint')}
          onPress={() => void confirm()}
        />
        <Button
          variant="secondary"
          align="stretch"
          label={t('signOutSheet.cancel')}
          hint={t('signOutSheet.cancelHint')}
          onPress={cancel}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing['3'] },
});
