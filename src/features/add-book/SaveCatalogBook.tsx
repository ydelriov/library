import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useCatalogBook, useUserBook } from '@/data/hooks/use-user-book';
import type { UserBook } from '@/domain/user-book';
import { LoadingIndicator } from '@/ui/LoadingIndicator';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { Text } from '@/ui/Text';
import { TextLink } from '@/ui/TextLink';
import { spacing } from '@/ui/tokens';

import { BookResult } from './BookResult';
import { SaveToLibrary } from './SaveToLibrary';

export interface SaveCatalogBookProps {
  /** The Libro to save (`books.id`), e.g. from its Ficha. */
  bookId: string;
  /** Called once the Libro is saved. */
  onSaved: () => void;
  /** Opens the Libro's Ficha (when it is already in the Biblioteca). */
  onOpenBook: (bookId: string) => void;
}

/**
 * Agregar with a Libro already chosen (Historia 2.8: «Agregar a mi Biblioteca» in the Ficha of a
 * Libro that is not in the Biblioteca): the Libro as the Catálogo knows it, the Selector de Estado
 * and «Guardar», without looking up the ISBN again. Saving a removed Libro restores its row. When
 * the Libro cannot be read, says so (with «Reintentar» when it may work again). A Libro already in
 * the Biblioteca says so, with its Estado and a link to its Ficha, instead of offering to save it.
 */
export function SaveCatalogBook({ bookId, onSaved, onOpenBook }: SaveCatalogBookProps) {
  const { t } = useTranslation();
  const catalog = useCatalogBook(bookId);
  const userBook = useUserBook(bookId);
  // Decided once, on the first read: saving here makes it live, and «Guardar» must still finish.
  const [first, setFirst] = useState<{ live: UserBook | null } | null>(null);
  if (first === null && userBook.status === 'ready') setFirst({ live: userBook.value });
  const live = first?.live ?? null;
  if (live) {
    return (
      <View style={styles.result}>
        <Text variant="body">{t('agregar.inLibrary', { status: t(`status.${live.status}`) })}</Text>
        <TextLink label={t('agregar.openFicha')} hint={t('agregar.openFichaHint')} onPress={() => onOpenBook(live.bookId)} />
      </View>
    );
  }
  if (catalog.status === 'loading' || (first === null && userBook.status === 'loading')) {
    return <LoadingIndicator label={t('ficha.loading')} />;
  }
  if (catalog.status === 'unavailable') return <NoticeBanner icon text={t('errors.db_unavailable')} />;
  if (catalog.status === 'error') {
    return (
      <NoticeBanner
        icon
        tone="error"
        text={t(`errors.${catalog.code}`)}
        action={{ label: t('ficha.retry'), hint: t('ficha.retryHint'), onPress: catalog.reload }}
      />
    );
  }
  if (!catalog.value) return <NoticeBanner icon text={t('ficha.notFound')} />;
  return (
    <View style={styles.result}>
      <BookResult book={catalog.value} />
      <SaveToLibrary key={catalog.value.id} book={catalog.value} onSaved={onSaved} />
    </View>
  );
}

const styles = StyleSheet.create({
  result: { gap: spacing['3'] },
});
