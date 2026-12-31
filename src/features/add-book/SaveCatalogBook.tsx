import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useCatalogBook } from '@/data/hooks/use-user-book';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { spacing } from '@/ui/tokens';

import { BookResult } from './BookResult';
import { SaveToLibrary } from './SaveToLibrary';

export interface SaveCatalogBookProps {
  /** The Libro to save (`books.id`), e.g. from its Ficha. */
  bookId: string;
  /** Called once the Libro is saved. */
  onSaved: () => void;
}

/**
 * Agregar with a Libro already chosen (Historia 2.8: «Agregar a mi Biblioteca» in the Ficha of a
 * Libro that is not in the Biblioteca): the Libro as the Catálogo knows it, the Selector de Estado
 * and «Guardar», without looking up the ISBN again. Saving a removed Libro restores its row. When
 * the Libro cannot be read, says so (with «Reintentar» when it may work again).
 */
export function SaveCatalogBook({ bookId, onSaved }: SaveCatalogBookProps) {
  const { t } = useTranslation();
  const catalog = useCatalogBook(bookId);
  if (catalog.status === 'loading') return null;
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
