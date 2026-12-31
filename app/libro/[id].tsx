import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useCatalogBook, useRemoveFromLibrary, useUserBook } from '@/data/hooks/use-user-book';
import type { AppErrorCode } from '@/domain/result';
import { BookCoverBlock, BookFacts, BookTitle } from '@/features/book-detail/BookFacts';
import { BookHeader } from '@/features/book-detail/BookHeader';
import { BookMoreMenu } from '@/features/book-detail/BookMoreMenu';
import { BookStatusBlock } from '@/features/book-detail/BookStatusBlock';
import { useChangeStatus, type StatusTarget } from '@/features/library/use-change-status';
import { headingProps } from '@/ui/accessibility';
import { Button } from '@/ui/Button';
import { useWideLayout } from '@/ui/layout';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { Screen } from '@/ui/Screen';
import { StatusSheet } from '@/ui/StatusSheet';
import { Text } from '@/ui/Text';
import { showToast } from '@/ui/Toast';
import { spacing } from '@/ui/tokens';
import { useDocumentTitle } from '@/ui/useDocumentTitle';

/** The scope of the Ficha's Toasts (Ctrl/Cmd+Z undoes only while it is mounted). */
const TOAST_SCOPE = 'ficha';

/** Failures of «Quitar» worth trying again as they are. */
const RETRIABLE: readonly AppErrorCode[] = ['db_write_failed', 'db_unavailable', 'sync_network', 'sync_unknown'];

/**
 * Ficha del libro (Historia 2.8), `/libro/<book_id>`: composed here from the blocks of the
 * features (EXPERIENCE.md § Ficha del libro), so no feature imports another. Header with «Volver»
 * and the Menú «…» («Quitar de mi Biblioteca», with a confirmation), Portada, title (heading level
 * 1), authors, the Libro's data, and the Chip de Estado, which opens the same Hoja de Estado as the
 * Biblioteca (src/features/library/use-change-status.ts: Toast with «Deshacer», same guards). From
 * 1024 px, two columns: Portada, Estado and actions on the left (320); the rest on the right (up to
 * 600).
 *
 * The sections of later épicas go in the slots below (ASIDE_SLOTS, MAIN_SLOTS), each from its own
 * feature. A Libro that is not in the Biblioteca (a direct link, or removed) shows the Catálogo's
 * data with «Agregar a mi Biblioteca» (Agregar with this Libro), or «No encontramos este Libro.».
 * Online only without connection, the writes are disabled with their reason.
 */
export default function LibroScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const bookId = (Array.isArray(params.id) ? params.id[0] : params.id ?? '').trim().toLowerCase();
  const userBook = useUserBook(bookId);
  const catalog = useCatalogBook(bookId);
  const wide = useWideLayout();
  const remove = useRemoveFromLibrary();
  const [removeFailure, setRemoveFailure] = useState<AppErrorCode | null>(null);
  const [removing, setRemoving] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const book = catalog.status === 'ready' ? catalog.value : null;
  const row = userBook.status === 'ready' ? userBook.value : null;
  const targets = useMemo<StatusTarget[] | null>(() => {
    if (userBook.status !== 'ready') return null;
    if (!row || !book) return [];
    return [{ bookId: row.bookId, status: row.status, title: book.title, language: book.language }];
  }, [book, row, userBook.status]);
  const change = useChangeStatus({ scope: TOAST_SCOPE, targets });
  const { offline, offlineId, labels } = change;

  useDocumentTitle(t('nav.documentTitle', { screen: book?.title ?? t('ficha.title') }));

  // Closing once: a second press while leaving must not go back twice.
  const leaving = useRef(false);
  const back = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    if (router.canGoBack()) router.back();
    else router.replace('/biblioteca');
  }, [router]);

  const removeBook = async () => {
    if (removing || offline) return;
    setRemoving(true);
    setRemoveFailure(null);
    const result = await remove(bookId);
    if (!mounted.current) return;
    setRemoving(false);
    if (!result.ok) {
      setRemoveFailure(result.error.code);
      return;
    }
    showToast(t('ficha.removed'));
    back();
  };

  const reload = () => {
    userBook.reload();
    catalog.reload();
  };

  const loading = userBook.status === 'loading' || catalog.status === 'loading';
  let body: ReactNode = null;
  if (userBook.status === 'unavailable' || catalog.status === 'unavailable') {
    body = <NoticeBanner icon text={t('errors.db_unavailable')} />;
  } else if (userBook.status === 'error' || catalog.status === 'error') {
    const code = userBook.status === 'error' ? userBook.code : catalog.status === 'error' ? catalog.code : 'sync_unknown';
    body = (
      <NoticeBanner
        icon
        tone="error"
        text={t(`errors.${code}`)}
        action={{ label: t('ficha.retry'), hint: t('ficha.retryHint'), onPress: reload }}
      />
    );
  } else if (!loading && !book) {
    body = (
      <View style={styles.column}>
        <Text variant="headline" {...headingProps(1)}>
          {t('ficha.notFound')}
        </Text>
        <Button variant="secondary" label={t('ficha.back')} hint={t('ficha.backHint')} onPress={back} />
      </View>
    );
  }

  if (loading || body || !book) {
    return (
      <Screen width="ficha">
        <BookHeader onBack={back} />
        {body}
      </Screen>
    );
  }

  const notices = (
    <>
      {offline ? <NoticeBanner icon text={t('biblioteca.offlineChange')} textId={offlineId} /> : null}
      {change.failure ? (
        <NoticeBanner
          icon
          tone="error"
          text={t(`errors.${change.failure.code}`)}
          action={
            change.failure.retry
              ? {
                  label: t('ficha.retry'),
                  hint: t('biblioteca.changeRetryHint'),
                  onPress: change.failure.retry,
                  disabled: offline,
                  describedBy: offline ? offlineId : undefined,
                }
              : undefined
          }
        />
      ) : null}
      {removeFailure ? (
        <NoticeBanner
          icon
          tone="error"
          text={t(`errors.${removeFailure}`)}
          action={
            RETRIABLE.includes(removeFailure)
              ? {
                  label: t('ficha.retry'),
                  hint: t('ficha.removeRetryHint'),
                  onPress: () => void removeBook(),
                  disabled: offline,
                  describedBy: offline ? offlineId : undefined,
                }
              : undefined
          }
        />
      ) : null}
    </>
  );

  const status = row ? (
    <BookStatusBlock
      key="status"
      status={row.status}
      label={labels[row.status]}
      onPress={() => change.open({ bookId: row.bookId, status: row.status, title: book.title, language: book.language })}
      disabled={offline}
      describedBy={offlineId}
    />
  ) : (
    <View key="add" style={styles.column}>
      <Text variant="body" color="inkSecondary">
        {t('ficha.notInLibrary')}
      </Text>
      <Button
        label={t('ficha.addToLibrary')}
        hint={t('ficha.addToLibraryHint')}
        disabled={offline}
        describedBy={offline ? offlineId : undefined}
        onPress={() => router.push({ pathname: '/agregar', params: { libro: book.id } })}
      />
    </View>
  );

  // Slots: each épica adds its block from its own feature (book-detail never imports them).
  // Left column from 1024 px (under the Estado): Prestado (3.x), Progreso y «Empezar a leer» (5.x).
  const asideSlots: ReactNode[] = [status];
  // Right column: Listas (3.x), Calificación, Notas y citas, Dónde comprarlo (4.x).
  const mainSlots: ReactNode[] = [];

  const menu = row ? (
    <BookMoreMenu
      title={book.title}
      language={book.language}
      onRemove={() => void removeBook()}
      removeDisabled={offline || removing}
      removeDescribedBy={offline ? offlineId : undefined}
    />
  ) : undefined;

  return (
    <Screen width="ficha">
      <BookHeader onBack={back} menu={menu} />
      {notices}
      {wide ? (
        <View style={styles.columns}>
          <View testID="ficha-aside" style={[styles.aside, styles.column]}>
            <BookCoverBlock book={book} />
            {asideSlots}
          </View>
          <View testID="ficha-main" style={[styles.main, styles.column]}>
            <BookTitle book={book} />
            <BookFacts book={book} />
            {mainSlots}
          </View>
        </View>
      ) : (
        <View style={styles.column}>
          <View style={styles.cover}>
            <BookCoverBlock book={book} />
          </View>
          <BookTitle book={book} />
          {asideSlots}
          <BookFacts book={book} />
          {mainSlots}
        </View>
      )}
      {change.sheet ? <StatusSheet {...change.sheet} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { gap: spacing['4'] },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing['7'] },
  aside: { width: spacing['ficha-aside-width'] },
  main: { flex: 1, minWidth: 0, maxWidth: spacing['ficha-main-max'] },
  cover: { alignItems: 'center' },
});
