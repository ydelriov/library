import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

import { IsbnLookup } from '@/features/add-book/IsbnLookup';
import { headingProps } from '@/ui/accessibility';
import { IconButton } from '@/ui/IconButton';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { useDocumentTitle } from '@/ui/useDocumentTitle';

/**
 * Agregar: a modal flow over the tabs (app/_layout.tsx). For now, the ISBN written by hand and its
 * Libro in the Catálogo (Historia 2.2); the scanner, the search and saving with a Estado come in
 * Historias 2.3, 2.10 and 2.11. Closing returns to the tab it came from; opened directly (no
 * history), it goes to Leyendo.
 */
export default function AgregarScreen() {
  const { t } = useTranslation();
  useDocumentTitle(t('nav.documentTitle', { screen: t('agregar.title') }));
  const router = useRouter();

  // Closing once: a second press (or key repeat) while leaving must not replace the origin tab.
  const closing = useRef(false);
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  // Web: Esc closes the flow, like a sheet (EXPERIENCE.md § Interaction Primitives). A control that
  // handles Esc itself (a field, a future sheet) calls preventDefault and keeps it.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat || event.defaultPrevented) return;
      close();
    };
    globalThis.addEventListener?.('keydown', onKey);
    return () => globalThis.removeEventListener?.('keydown', onKey);
  }, [close]);

  return (
    <Screen>
      <View style={styles.header}>
        <IconButton icon="cerrar" label={t('agregar.close')} hint={t('agregar.closeHint')} onPress={close} />
      </View>
      <Text variant="headline-lg" {...headingProps(1)}>
        {t('agregar.title')}
      </Text>
      <Text variant="body" color="inkSecondary">
        {t('agregar.body')}
      </Text>
      <IsbnLookup />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'flex-end' },
});
