import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { signOutFlow, type SignOutFlow } from '@/data/auth/sign-out-flow';
import { useSignOut } from '@/data/hooks/use-sign-out';
import { Button } from '@/ui/Button';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { showToast } from '@/ui/Toast';
import { spacing } from '@/ui/tokens';

export interface SignOutConfirmSheetProps {
  /** Tests only: another flow than the app's. */
  flow?: SignOutFlow;
}

/**
 * The Hoja that asks before signing out would lose changes (Historia 2.6): offline, after an upload
 * that did not end, with an expired session, with changes the server refused, or in a tab that does
 * not own the local database. Mount it once, over the app (app/_layout.tsx): every «Cerrar sesión» and
 * «Volver a entrar» goes through the same flow. «Cancelar», «Cerrar», Esc and atrás touch nothing;
 * «Reintentar subir» uploads again; «Cerrar sesión y perderlos» signs out and deletes this device's
 * data. It also shows «No pudimos cerrar sesión…» when any sign-out fails.
 */
export function SignOutConfirmSheet({ flow }: SignOutConfirmSheetProps) {
  const { t } = useTranslation();
  const target = flow ?? signOutFlow;
  const { state, confirm, retry, cancel } = useSignOut(target);

  // Any failed sign-out (this Hoja, «Cerrar sesión», «Volver a entrar»): one Toast.
  useEffect(() => target.onFailure(() => showToast(t('signOutSheet.failed'))), [target, t]);

  const confirming = state.phase === 'confirm' ? state : null;
  const counts = confirming?.counts ?? null;
  const reason = confirming?.reason ?? 'offline';
  const otherTab = reason === 'other_tab';
  const refusedOnly = counts !== null && counts.pending === 0 && counts.dead > 0;
  const body = t(`signOutSheet.body.${refusedOnly ? 'refused' : reason}`);
  let countText: string | null = null;
  if (counts) {
    countText =
      counts.pending > 0
        ? [
            t('sync.pending', { count: counts.pending }),
            counts.dead > 0 ? t('signOutSheet.dead', { count: counts.dead }) : null,
          ]
            .filter(Boolean)
            .join(' ')
        : t('signOutSheet.deadOnly', { count: counts.dead });
    countText += '.';
  }
  const busy = confirming?.busy ?? null;

  return (
    <Sheet
      visible={confirming !== null}
      title={t(otherTab ? 'signOutSheet.titleOtherTab' : 'signOutSheet.title')}
      closeLabel={t('signOutSheet.close')}
      onClose={cancel}
    >
      <Text variant="body">{body}</Text>
      {countText ? <Text variant="body-strong">{countText}</Text> : null}
      <View style={styles.actions}>
        <Button
          variant="destructive"
          align="stretch"
          label={t(otherTab ? 'signOutSheet.confirmOtherTab' : 'signOutSheet.confirm')}
          hint={t(otherTab ? 'signOutSheet.confirmOtherTabHint' : 'signOutSheet.confirmHint')}
          loading={busy === 'signing-out'}
          loadingLabel={t('signOutSheet.signingOut')}
          disabled={busy === 'retrying'}
          onPress={() => void confirm()}
        />
        {confirming?.canRetry ? (
          <Button
            variant="secondary"
            align="stretch"
            label={t('signOutSheet.retry')}
            hint={t('signOutSheet.retryHint')}
            loading={busy === 'retrying'}
            loadingLabel={t('signOutSheet.retrying')}
            disabled={busy === 'signing-out'}
            onPress={() => void retry()}
          />
        ) : null}
        <Button
          variant="secondary"
          align="stretch"
          label={t('signOutSheet.cancel')}
          hint={t('signOutSheet.cancelHint')}
          disabled={busy !== null}
          onPress={cancel}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing['3'] },
});
