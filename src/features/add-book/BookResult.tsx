import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

import type { CatalogBook } from '@/domain/catalog';
import { headingProps } from '@/ui/accessibility';
import { Cover } from '@/ui/Cover';
import { Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { rounded, spacing } from '@/ui/tokens';

export interface BookResultProps {
  book: CatalogBook;
}

/**
 * The Libro of the ISBN (start of the Hoja de Resultado, EXPERIENCE.md): Portada (or text cover),
 * title in Literata, authors, publisher and year. Saving it with a Estado comes in Historia 2.3.
 */
export function BookResult({ book }: BookResultProps) {
  const { t } = useTranslation();
  const colors = useColors();
  // From 150 % of the system font size the cover goes above the text (Accessibility Floor).
  const stacked = useWindowDimensions().fontScale >= 1.5;
  const authors = book.authors.length > 0 ? book.authors.join(', ') : t('agregar.unknownAuthor');
  const details = [book.publisher, book.publishedYear ? String(book.publishedYear) : null]
    .filter(Boolean)
    .join(' · ');
  const language =
    book.language === null
      ? {}
      : Platform.OS === 'web'
        ? { lang: book.language }
        : { accessibilityLanguage: book.language };
  return (
    <View
      style={[
        styles.card,
        stacked ? styles.stacked : null,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <Cover uri={book.coverUrl} title={book.title} author={book.authors[0] ?? null} />
      <View style={styles.text}>
        <Text variant="book-title" {...headingProps(2)} {...language}>
          {book.title}
        </Text>
        {book.subtitle ? (
          <Text variant="meta" color="inkSecondary" {...language}>
            {book.subtitle}
          </Text>
        ) : null}
        <Text variant="meta" color="inkSecondary">
          {authors}
        </Text>
        {details ? (
          <Text variant="meta" color="inkSecondary">
            {details}
          </Text>
        ) : null}
        {book.isbn13 ? (
          <Text variant="meta" color="inkSecondary">
            {t('agregar.isbnValue', { isbn: book.isbn13 })}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing['card-gap'],
    padding: spacing['card-padding'],
    borderRadius: rounded.card,
    borderWidth: 1,
  },
  stacked: { flexDirection: 'column' },
  text: { flex: 1, minWidth: 0, gap: spacing['1'] },
});
