import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

import { CreateBookForm } from '@/features/add-book/CreateBookForm';
import { IsbnLookup } from '@/features/add-book/IsbnLookup';
import { SaveCatalogBook } from '@/features/add-book/SaveCatalogBook';
import { headingProps } from '@/ui/accessibility';
import { IconButton } from '@/ui/IconButton';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { TextLink } from '@/ui/TextLink';
import { useDocumentTitle } from '@/ui/useDocumentTitle';

/**
 * Agregar: a modal flow over the tabs (app/_layout.tsx). The ISBN written by hand, its Libro in the
 * Catálogo (Historia 2.2) and saving it with a Estado (Historia 2.3); the search comes in Historia
 * 2.11. On the web the Botón Agregar opens this screen; on iPhone and Android it opens the Escáner
 * (app/escaner.tsx, Historia 2.10), whose «Escribir ISBN» and «Crearlo a mano» come here in its
 * place. Closing (or saving) returns to the tab it came from; opened directly (no history), it goes
 * to Leyendo. With `?libro=<book_id>` (the Ficha's «Agregar a mi Biblioteca», Historia 2.8) it shows
 * that Libro ready to save instead of the ISBN field. With `?crear=1` (and `&isbn=…`), «Crear Libro»
 * (Historia 2.9): from «Créalo a mano» when the ISBN was not found (filled in), from the «Crear a
 * mano» link, or from the Escáner's «Crearlo a mano» (2.10).
 */
export default function AgregarScreen() {
  const { t } = useTranslation();
  useDocumentTitle(t('nav.documentTitle', { screen: t('agregar.title') }));
  const router = useRouter();
  const params = useLocalSearchParams<{ libro?: string | string[]; crear?: string | string[]; isbn?: string | string[] }>();
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim() || null;
  const libro = first(params.libro);
  const crear = first(params.crear) === '1';
  const isbn = first(params.isbn);
  // In place (no new screen): closing still returns to the tab Agregar came from.
  const openCreate = useCallback((value: string | null) => router.setParams({ crear: '1', isbn: value ?? '' }), [router]);
  const closeCreate = useCallback(() => router.setParams({ crear: '', isbn: '' }), [router]);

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
      {crear ? (
        <CreateBookForm key={isbn ?? ''} initialIsbn={isbn} onSaved={close} onBack={closeCreate} />
      ) : libro ? (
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
          <IsbnLookup onSaved={close} onCreate={openCreate} />
          <TextLink
            role="button"
            label={t('agregar.createLink')}
            hint={t('agregar.createLinkHint')}
            onPress={() => openCreate(null)}
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'flex-end' },
});
