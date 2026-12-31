import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

import type { CatalogBook } from '@/domain/catalog';
import { formatIsbn13 } from '@/domain/isbn';
import { headingProps } from '@/ui/accessibility';
import { Cover } from '@/ui/Cover';
import { Text } from '@/ui/Text';
import { spacing } from '@/ui/tokens';

export interface BookBlockProps {
  book: CatalogBook;
}

function languageProps(language: string | null) {
  if (language === null) return {};
  return Platform.OS === 'web' ? { lang: language } : { accessibilityLanguage: language };
}

/** The Ficha's Portada (`hero`, or the text cover): hidden from screen readers, the title is next to it. */
export function BookCoverBlock({ book }: BookBlockProps) {
  return <Cover uri={book.coverUrl} title={book.title} author={book.authors[0] ?? null} size="hero" />;
}

/**
 * The Libro's title as the screen's heading level 1 (`headline`, Literata; it wraps, never
 * truncated), its subtitle and its authors as plain text (the Autor screen comes in Épica 9). A
 * missing line is left out.
 */
export function BookTitle({ book }: BookBlockProps) {
  const lang = languageProps(book.language);
  return (
    <View style={styles.title}>
      <Text variant="headline" {...headingProps(1)} {...lang} style={styles.wrap}>
        {book.title}
      </Text>
      {book.subtitle ? (
        <Text variant="body" color="inkSecondary" {...lang} style={styles.wrap}>
          {book.subtitle}
        </Text>
      ) : null}
      {book.authors.length > 0 ? (
        <Text variant="body" style={styles.wrap}>
          {book.authors.join(', ')}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The Libro's data: Editorial, Año, Páginas and ISBN (with its hyphens), each on its own line with
 * its name; a missing one is left out, and with none the block is not drawn.
 */
export function BookFacts({ book }: BookBlockProps) {
  const { t } = useTranslation();
  const facts = [
    book.publisher ? { key: 'publisher', label: t('ficha.publisher'), value: book.publisher } : null,
    book.publishedYear ? { key: 'year', label: t('ficha.year'), value: String(book.publishedYear) } : null,
    book.pageCount ? { key: 'pages', label: t('ficha.pages'), value: String(book.pageCount) } : null,
    book.isbn13 ? { key: 'isbn', label: t('ficha.isbn'), value: formatIsbn13(book.isbn13) } : null,
  ].filter((fact): fact is { key: string; label: string; value: string } => fact !== null);
  if (facts.length === 0) return null;
  return (
    <View role="list" aria-label={t('ficha.detailsLabel')} style={styles.facts}>
      {facts.map((fact) => (
        <View key={fact.key} role="listitem" testID={`book-fact-${fact.key}`} style={styles.fact}>
          <Text variant="meta" color="inkSecondary">
            {fact.label}
          </Text>
          <Text variant="body" style={styles.wrap}>
            {fact.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { gap: spacing['1'] },
  wrap: { flexShrink: 1 },
  facts: { gap: spacing['3'] },
  fact: { gap: 2 },
});
