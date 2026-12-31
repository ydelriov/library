import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

import { Button } from '@/ui/Button';
import { OverflowMenu } from '@/ui/OverflowMenu';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { spacing } from '@/ui/tokens';

export interface BookMoreMenuProps {
  /** The Libro's title: the menu's name, its Hoja's title and the confirmation's text. */
  title: string;
  /** BCP 47 language of the title, or null. */
  language: string | null;
  /** Runs once the Reader confirmed «Quitar de mi Biblioteca». */
  onRemove: () => void;
  /** Online only without connection: «Quitar…» stays in the menu, disabled, pointing at its reason. */
  removeDisabled?: boolean;
  /** Web id of the reason. */
  removeDescribedBy?: string;
}

/**
 * The Ficha's Menú «…» (EXPERIENCE.md § Ficha del libro): for a Libro in the Biblioteca,
 * «Quitar de mi Biblioteca» in `error` with its icon. Choosing it closes the menu and asks in a Hoja
 * that names the consequence («Se quitará "…" de tu Biblioteca. Puedes volver a agregarlo cuando
 * quieras.»), with the destructive «Quitar de mi Biblioteca» and «Cancelar» (which changes nothing).
 * «Reportar» comes with the community Libros.
 */
export function BookMoreMenu({ title, language, onRemove, removeDisabled = false, removeDescribedBy }: BookMoreMenuProps) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const lang =
    language === null ? {} : Platform.OS === 'web' ? { lang: language } : { accessibilityLanguage: language };
  return (
    <>
      <OverflowMenu
        label={t('ficha.moreOptions', { title })}
        title={title}
        titleLanguage={language}
        closeLabel={t('agregar.close')}
        items={[
          {
            key: 'remove',
            label: t('ficha.remove'),
            icon: 'quitar',
            destructive: true,
            disabled: removeDisabled,
            describedBy: removeDescribedBy,
            onPress: () => setConfirming(true),
          },
        ]}
      />
      {/* Mounted only while open, like the Hoja de Estado: closing removes it at once. */}
      {confirming ? (
        <Sheet visible title={t('ficha.removeTitle')} closeLabel={t('agregar.close')} onClose={() => setConfirming(false)}>
          <Text variant="body" {...lang}>
            {t('ficha.removeBody', { title })}
          </Text>
          <View style={styles.actions}>
            <Button
              variant="destructive"
              align="stretch"
              label={t('ficha.remove')}
              hint={t('ficha.removeConfirmHint')}
              onPress={() => {
                setConfirming(false);
                onRemove();
              }}
            />
            <Button
              variant="secondary"
              align="stretch"
              label={t('ficha.cancel')}
              hint={t('ficha.cancelHint')}
              onPress={() => setConfirming(false)}
            />
          </View>
        </Sheet>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing['3'] },
});
