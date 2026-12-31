import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import type { AppErrorCode } from '@/domain/result';
import { Button } from '@/ui/Button';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { spacing } from '@/ui/tokens';

export interface DeleteListSheetProps {
  /** The Lista's name, said in the consequence. */
  name: string;
  /** The delete is on its way: the button says «Borrando…» and nothing else can be pressed. */
  busy: boolean;
  failure: { code: AppErrorCode; retry: (() => void) | null } | null;
  /** Online only without connection: why it cannot be deleted now, else null. */
  offlineReason: string | null;
  onConfirm: () => void;
  onClose: () => void;
}

/**
 * The explicit confirmation before deleting a Lista (EXPERIENCE.md § Confirmación vs. deshacer):
 * «Se borrará la Lista "Para regalar". Tus Libros siguen en tu Biblioteca.», with the destructive
 * «Borrar Lista» and «Cancelar» (which changes nothing).
 */
export function DeleteListSheet({ name, busy, failure, offlineReason, onConfirm, onClose }: DeleteListSheetProps) {
  const { t } = useTranslation();
  const disabled = offlineReason !== null;
  return (
    <Sheet
      visible
      title={t('lists.deleteTitle')}
      closeLabel={t('lists.close')}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {offlineReason ? <NoticeBanner icon text={offlineReason} textId="delete-list-offline" /> : null}
      {failure ? (
        <NoticeBanner
          icon
          tone="error"
          text={t(`errors.${failure.code}`)}
          action={
            failure.retry
              ? { label: t('ficha.retry'), hint: t('lists.deleteRetryHint'), onPress: failure.retry, disabled }
              : undefined
          }
        />
      ) : null}
      <Text variant="body">{t('lists.deleteBody', { name })}</Text>
      <View style={styles.actions}>
        <Button
          variant="destructive"
          align="stretch"
          label={t('lists.deleteConfirm')}
          hint={t('lists.deleteConfirmHint')}
          loading={busy}
          loadingLabel={t('lists.deleting')}
          disabled={disabled}
          describedBy={disabled ? 'delete-list-offline' : undefined}
          onPress={onConfirm}
        />
        <Button
          variant="secondary"
          align="stretch"
          label={t('lists.cancel')}
          hint={t('lists.cancelHint')}
          disabled={busy}
          onPress={onClose}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing['3'] },
});
