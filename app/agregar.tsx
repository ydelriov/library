import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

import { CreateBookForm } from '@/features/add-book/CreateBookForm';
import { BookSearch } from '@/features/add-book/BookSearch';
import { SaveCatalogBook } from '@/features/add-book/SaveCatalogBook';
import { headingProps } from '@/ui/accessibility';
import { IconButton } from '@/ui/IconButton';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { TextLink } from '@/ui/TextLink';
import { useDocumentTitle } from '@/ui/useDocumentTitle';

/**
 * Agregar: a modal flow over the tabs (app/_layout.tsx). The Buscador (Historia 2.11): a title, an
 * author or an ISBN; an ISBN finds its Libro in the Catálogo (Historia 2.2), a text the Libros that
 * match it; the Libro chosen is saved with a Estado (Historia 2.3). On the web the Botón Agregar
 * opens this screen; on iPhone and Android it opens the Escáner (app/escaner.tsx, Historia 2.10),
 * whose «Escribir ISBN» (`?modo=isbn`: the field takes the focus with the ISBN keyboard), «Buscar»
 * and «Crearlo a mano» come here in its place. Closing (or saving) returns to the tab it came from;
 * opened directly (no history), it goes to Leyendo. With `?libro=<book_id>` (the Ficha's «Agregar a
 * mi Biblioteca», Historia 2.8) it shows that Libro ready to save instead of the Buscador. With
 * `?crear=1` (and `&isbn=…` or `&titulo=…`), «Crear Libro» (Historia 2.9): from «Crearlo a mano»
 * when the ISBN was not found (filled in) or when a search found nothing (the text as the title,
 * 2.11), from the «Crear a mano» link, or from the Escáner's «Crearlo a mano» (2.10).
 */
export default function AgregarScreen() {
  const { t } = useTranslation();
  useDocumentTitle(t('nav.documentTitle', { screen: t('agregar.title') }));
  const router = useRouter();
  const params = useLocalSearchParams<{
    libro?: string | string[];
    crear?: string | string[];
    isbn?: string | string[];
    titulo?: string | string[];
    modo?: string | string[];
  }>();
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim() || null;
  const libro = first(params.libro);
  const crear = first(params.crear) === '1';
  const isbn = first(params.isbn);
  const titulo = first(params.titulo);
  const isbnMode = first(params.modo) === 'isbn';
  // In place (no new screen): closing still returns to the tab Agregar came from.
  const openCreate = useCallback(
    (prefill: { isbn?: string; title?: string }) =>
      router.setParams({ crear: '1', isbn: prefill.isbn ?? '', titulo: prefill.title ?? '' }),
    [router],
  );
  const closeCreate = useCallback(() => router.setParams({ crear: '', isbn: '', titulo: '' }), [router]);
  const openBook = useCallback(
    (id: string) => router.navigate({ pathname: '/libro/[id]', params: { id } }),
    [router],
  );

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
        <CreateBookForm
          key={`${isbn ?? ''}|${titulo ?? ''}`}
          initialIsbn={isbn}
          initialTitle={titulo}
          onSaved={close}
          onBack={closeCreate}
        />
      ) : libro ? (
        <SaveCatalogBook
          bookId={libro}
          onSaved={close}
          onOpenBook={openBook}
        />
      ) : (
        <>
          <Text variant="body" color="inkSecondary">
            {t('agregar.body')}
          </Text>
          <BookSearch onSaved={close} onCreate={openCreate} onOpenBook={openBook} isbnMode={isbnMode} />
          <TextLink
            role="button"
            label={t('agregar.createLink')}
            hint={t('agregar.createLinkHint')}
            onPress={() => openCreate({})}
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'flex-end' },
});
