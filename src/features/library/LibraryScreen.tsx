import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useLibrary } from '@/data/hooks/use-library';
import { useInitialPull, useSignInAgain, useSyncStatus } from '@/data/hooks/use-sync-status';
import type { LibraryEntry } from '@/domain/user-book';
import { BookRow } from '@/ui/BookRow';
import { EmptyState } from '@/ui/EmptyState';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';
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
 * shows the notice with «Reintentar»). Empty → the empty state. While the first download on this
 * device has not ended (Historia 2.5), «Trayendo tu Biblioteca…» shows above what is there (alone
 * when nothing is: never a false «vacía»); when runs end without it, a notice says why, with
 * «Reintentar» (and, when empty, the empty state's «Agregar»). When the server refused some
 * changes for good, a notice says so first.
 */
export function LibraryScreen({ onAdd }: LibraryScreenProps) {
  const { t } = useTranslation();
  const colors = useColors();
  const library = useLibrary();
  const initialPull = useInitialPull();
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

  // The first download on this device (Historia 2.5): on its way, or it could not end.
  let pullNotice: ReactNode = null;
  if (initialPull.state === 'pending') {
    pullNotice = (
      <View role="status" aria-live="polite" style={styles.pulling}>
        <ActivityIndicator color={colors.accent} />
        <Text variant="body" color="inkSecondary">
          {t('biblioteca.pulling')}
        </Text>
      </View>
    );
  } else if (initialPull.state === 'failed') {
    const expired = sessionExpired || initialPull.code === 'sync_session';
    const reason = expired ? 'sync_session' : PULL_REASONS.includes(initialPull.code) ? initialPull.code : 'other';
    pullNotice = (
      <NoticeBanner
        icon
        tone="error"
        text={`${t('biblioteca.pullFailed')} ${t(`biblioteca.pullReason.${reason}`)}`}
        // With an expired session, «Volver a entrar» above is the way out.
        action={
          expired || initialPull.code === 'app_outdated'
            ? undefined
            : { label: t('biblioteca.retry'), hint: t('biblioteca.pullRetryHint'), onPress: initialPull.retry }
        }
      />
    );
  }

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
        {pullNotice}
        {/* Never a false «vacía» while the Biblioteca is on its way; after a failure, still «Agregar». */}
        {initialPull.state === 'pending' ? null : empty}
      </>
    );
  }
  return (
    <>
      {deadNotice}
      {pullNotice}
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

/** Failure codes with their own reason after «No pudimos traer tu Biblioteca.». */
const PULL_REASONS: readonly string[] = ['sync_network', 'sync_session', 'app_outdated', 'db_unavailable'];

const styles = StyleSheet.create({
  list: { gap: spacing['3'] },
  pulling: { flexDirection: 'row', alignItems: 'center', gap: spacing['3'], paddingVertical: spacing['4'] },
});
