import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useLibrary } from '@/data/hooks/use-library';
import type { LibraryEntry } from '@/domain/user-book';
import { BookRow } from '@/ui/BookRow';
import { EmptyState } from '@/ui/EmptyState';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { spacing } from '@/ui/tokens';

export interface LibraryScreenProps {
  /** Opens Agregar (the empty state's action). */
  onAdd: () => void;
}

function metaLine(entry: LibraryEntry): string | null {
  const parts = [entry.authors.join(', '), entry.publishedYear ? String(entry.publishedYear) : ''];
  return parts.filter(Boolean).join(' · ') || null;
}

/**
 * The Biblioteca's content (Historia 2.3): the Reader's Libros as Filas de libro, most recently
 * added first, read from SQLite and refreshed by themselves when a Libro is saved. Local data: no
 * loading indicator. Empty → the empty state; web online only → the empty state with the notice
 * that saving comes soon (Historia 2.4).
 */
export function LibraryScreen({ onAdd }: LibraryScreenProps) {
  const { t } = useTranslation();
  const library = useLibrary();

  const empty = (
    <EmptyState
      title={t('biblioteca.emptyTitle')}
      body={t('biblioteca.emptyBody')}
      action={{ label: t('biblioteca.add'), hint: t('biblioteca.addHint'), onPress: onAdd }}
    />
  );

  if (library.status === 'loading') return null;
  if (library.status === 'unavailable') {
    return (
      <>
        <NoticeBanner icon text={t('biblioteca.onlineSoon')} />
        {empty}
      </>
    );
  }
  if (library.status === 'error') {
    return (
      <NoticeBanner
        icon
        tone="error"
        text={t(`errors.${library.code}`)}
        action={{ label: t('biblioteca.retry'), hint: t('biblioteca.retryHint'), onPress: library.reload }}
      />
    );
  }
  if (library.value.length === 0) return empty;
  return (
    <View role="list" aria-label={t('biblioteca.listLabel')} style={styles.list}>
      {library.value.map((entry) => (
        <BookRow
          key={entry.userBook.id}
          title={entry.title}
          meta={metaLine(entry)}
          author={entry.authors[0] ?? null}
          coverUrl={entry.coverUrl}
          language={entry.language}
          status={entry.userBook.status}
          statusLabel={t(`status.${entry.userBook.status}`)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing['3'] },
});
