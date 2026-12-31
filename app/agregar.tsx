import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

import { IsbnLookup } from '@/features/add-book/IsbnLookup';
import { SaveCatalogBook } from '@/features/add-book/SaveCatalogBook';
import { headingProps } from '@/ui/accessibility';
import { IconButton } from '@/ui/IconButton';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { useDocumentTitle } from '@/ui/useDocumentTitle';

/**
 * Agregar: a modal flow over the tabs (app/_layout.tsx). For now, the ISBN written by hand, its
 * Libro in the Catálogo (Historia 2.2) and saving it with a Estado (Historia 2.3); the scanner and
 * the search come in Historias 2.10 and 2.11. Closing (or saving) returns to the tab it came from;
 * opened directly (no history), it goes to Leyendo. With `?libro=<book_id>` (the Ficha's «Agregar a
 * mi Biblioteca», Historia 2.8) it shows that Libro ready to save instead of the ISBN field.
 */
export default function AgregarScreen() {
  const { t } = useTranslation();
  useDocumentTitle(t('nav.documentTitle', { screen: t('agregar.title') }));
  const router = useRouter();
  const params = useLocalSearchParams<{ libro?: string | string[] }>();
  const libro = (Array.isArray(params.libro) ? params.libro[0] : params.libro)?.trim() || null;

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
      {libro ? (
        <SaveCatalogBook
          bookId={libro}
          onSaved={close}
          onOpenBook={(id) => router.navigate({ pathname: '/libro/[id]', params: { id } })}
        />
      ) : (
        <>
          <Text variant="body" color="inkSecondary">
            {t('agregar.body')}
          </Text>
          <IsbnLookup onSaved={close} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'flex-end' },
});
