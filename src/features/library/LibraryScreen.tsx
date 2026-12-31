import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useLibrary } from '@/data/hooks/use-library';
import { useSignInAgain, useSyncStatus } from '@/data/hooks/use-sync-status';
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
 * added first, refreshed by themselves when a Libro is saved. Read from SQLite (no loading
 * indicator) or, in browsers that work online only, from the server (Historia 2.4; a failed read
 * shows the notice with «Reintentar»). Empty → the empty state. When the server refused some
 * changes for good, a notice says so first.
 */
export function LibraryScreen({ onAdd }: LibraryScreenProps) {
  const { t } = useTranslation();
  const library = useLibrary();
  const { dead, sessionExpired } = useSyncStatus();
  const signInAgain = useSignInAgain();
  const deadNotice =
    dead > 0 || sessionExpired ? (
      <>
        {sessionExpired ? (
          <NoticeBanner
            icon
            tone="error"
            text={t('sync.sessionExpired')}
            action={{ label: t('sync.signIn'), hint: t('sync.signInHint'), onPress: () => void signInAgain() }}
          />
        ) : null}
        {dead > 0 ? <NoticeBanner icon tone="warning" text={t('sync.deadNotice')} /> : null}
      </>
    ) : null;

  const empty = (
    <EmptyState
      title={t('biblioteca.emptyTitle')}
      body={t('biblioteca.emptyBody')}
      action={{ label: t('biblioteca.add'), hint: t('biblioteca.addHint'), onPress: onAdd }}
    />
  );

  if (library.status === 'loading') return deadNotice;
  if (library.status === 'unavailable') {
    return (
      <>
        <NoticeBanner icon text={t('errors.db_unavailable')} />
        {empty}
      </>
    );
  }
  if (library.status === 'error') {
    return (
      <>
        {deadNotice}
        <NoticeBanner
          icon
          tone="error"
          text={t(`errors.${library.code}`)}
          action={{ label: t('biblioteca.retry'), hint: t('biblioteca.retryHint'), onPress: library.reload }}
        />
      </>
    );
  }
  if (library.value.length === 0) {
    return (
      <>
        {deadNotice}
        {empty}
      </>
    );
  }
  return (
    <>
      {deadNotice}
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
    </>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing['3'] },
});
