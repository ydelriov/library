import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useDatabaseState } from '@/data/hooks/use-database-mode';
import { useCatalogBook, useRemoveFromLibrary, useSaveBook, useUserBook } from '@/data/hooks/use-user-book';
import type { CatalogBook } from '@/domain/catalog';
import type { ReadingStatus } from '@/domain/reading-status';
import type { AppErrorCode } from '@/domain/result';
import { BookCoverBlock, BookFacts, BookTitle } from '@/features/book-detail/BookFacts';
import { BookHeader } from '@/features/book-detail/BookHeader';
import { BookMoreMenu } from '@/features/book-detail/BookMoreMenu';
import { BookStatusBlock } from '@/features/book-detail/BookStatusBlock';
import { PendingNotice } from '@/features/book-detail/PendingNotice';
import { RETRIABLE, useChangeStatus, type StatusTarget } from '@/features/library/use-change-status';
import { LoanBlock } from '@/features/loan/LoanBlock';
import { headingProps } from '@/ui/accessibility';
import { Button } from '@/ui/Button';
import { useWideLayout } from '@/ui/layout';
import { LoadingIndicator } from '@/ui/LoadingIndicator';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { Screen } from '@/ui/Screen';
import { StatusSheet } from '@/ui/StatusSheet';
import { Text } from '@/ui/Text';
import { showToast, undoShortcutLabel } from '@/ui/Toast';
import { spacing } from '@/ui/tokens';
import { useDocumentTitle } from '@/ui/useDocumentTitle';

/** The scope of the Ficha's Toasts (Ctrl/Cmd+Z undoes only while it is mounted). */
const TOAST_SCOPE = 'ficha';
/** «Quitado de tu Biblioteca.» shows on the Biblioteca, so its «Deshacer» belongs there. */
const REMOVED_TOAST_SCOPE = 'biblioteca';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Ficha del libro (Historia 2.8), `/libro/<book_id>`: a hidden route of the tabs, so the bottom bar
 * or the side rail stays visible with Biblioteca marked (app/(tabs)/_layout.tsx). Composed here from
 * the blocks of the features (EXPERIENCE.md § Ficha del libro), so no feature imports another.
 * An address that is not a Libro id says «No encontramos este Libro.» without asking anything.
 */
export default function LibroScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const bookId = (Array.isArray(params.id) ? params.id[0] : (params.id ?? '')).trim().toLowerCase();
  // Keyed: tabs stay mounted, so another Libro starts from a clean Ficha.
  return UUID.test(bookId) ? <Ficha key={bookId} bookId={bookId} /> : <NotFound />;
}

/** «Volver»: the Ficha belongs to the Biblioteca. */
function useBack() {
  const router = useRouter();
  return useCallback(() => router.navigate('/biblioteca'), [router]);
}

function NotFound() {
  const { t } = useTranslation();
  const back = useBack();
  useDocumentTitle(t('nav.documentTitle', { screen: t('ficha.title') }));
  return (
    <Screen inTabs width="ficha">
      <BookHeader onBack={back} />
      <View style={styles.column}>
        <Text variant="headline" {...headingProps(1)}>
          {t('ficha.notFound')}
        </Text>
        <Button variant="secondary" label={t('ficha.back')} hint={t('ficha.backHint')} onPress={back} />
      </View>
    </Screen>
  );
}

/**
 * Header with «Volver» and the Menú «…» («Quitar de mi Biblioteca», with a confirmation),
 * Portada, title (heading level 1), authors, the Libro's data, and the Chip de Estado, which opens
 * the same Hoja de Estado as the Biblioteca (src/features/library/use-change-status.ts: Toast with
 * «Deshacer», same guards). From 1024 px, two columns: Portada, Estado and actions on the left
 * (320); the rest on the right (up to 600). The sections of later épicas go in the slots below,
 * each from its own feature: the Fila Prestado (Historia 3.1) under the Estado.
 *
 * A Libro that is not in the Biblioteca (a direct link, or removed) shows the Catálogo's data with
 * «Agregar a mi Biblioteca» (Agregar with this Libro), or «No encontramos este Libro.». A Libro in
 * the Biblioteca whose data cannot be read still gets a Ficha («Datos no disponibles») with its
 * Estado and «…», so it can be removed. Removing goes back to the Biblioteca with «Quitado de tu
 * Biblioteca.» and «Deshacer» (saving it again with its Estado: a restore). Online only without
 * connection, the writes are disabled with their reason.
 */
function Ficha({ bookId }: { bookId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const back = useBack();
  const userBook = useUserBook(bookId);
  const catalog = useCatalogBook(bookId);
  const wide = useWideLayout();
  const remove = useRemoveFromLibrary();
  const save = useSaveBook();
  const userId = useDatabaseState().userId;
  const [removeFailure, setRemoveFailure] = useState<AppErrorCode | null>(null);
  const [removing, setRemoving] = useState(false);
  // A second confirmation (or «Reintentar») while removing does nothing.
  const removingNow = useRef(false);
  const mounted = useRef(true);
  const owner = useRef(userId);
  useEffect(() => {
    owner.current = userId;
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const book = catalog.status === 'ready' ? catalog.value : null;
  const row = userBook.status === 'ready' ? userBook.value : null;
  const title = book?.title ?? t('ficha.title');
  const language = book?.language ?? null;
  const targets = useMemo<StatusTarget[] | null>(() => {
    if (userBook.status !== 'ready') return null;
    if (!row) return [];
    return [{ bookId: row.bookId, status: row.status, loan: row.loan, title, language }];
  }, [language, row, title, userBook.status]);
  const change = useChangeStatus({ scope: TOAST_SCOPE, targets });
  const { offline, offlineId, labels } = change;

  useDocumentTitle(t('nav.documentTitle', { screen: title }));

  /** «Deshacer» of a removal: the Libro saved again with its Estado (a restore of the same row). */
  const undoRemoval = (removed: CatalogBook, status: ReadingStatus, reader: string | null) => {
    if (owner.current !== reader) return;
    void save(removed, status).then((result) => {
      if (owner.current !== reader) return;
      if (!result.ok) {
        showToast(t(`errors.${result.error.code}`), undefined, { scope: REMOVED_TOAST_SCOPE });
        return;
      }
      const text = result.value.clearedLoan
        ? t('loan.savedInCleared', { status: labels[status] })
        : t('biblioteca.savedIn', { status: labels[status] });
      showToast(text, labels[status], { scope: REMOVED_TOAST_SCOPE });
    });
  };

  const removeBook = async () => {
    if (removingNow.current || offline || !row) return;
    removingNow.current = true;
    setRemoving(true);
    setRemoveFailure(null);
    const status = row.status;
    const removed = book;
    const reader = owner.current;
    const result = await remove(bookId);
    removingNow.current = false;
    if (!mounted.current) return;
    setRemoving(false);
    if (!result.ok) {
      setRemoveFailure(result.error.code);
      return;
    }
    const shortcut = undoShortcutLabel();
    showToast(t('ficha.removed'), undefined, {
      scope: REMOVED_TOAST_SCOPE,
      // Without the Libro's data it cannot be saved again from here (Agregar still can).
      action: removed
        ? {
            label: t('biblioteca.undo'),
            hint: t('ficha.undoRemoveHint'),
            available: shortcut
              ? t('biblioteca.undoAvailableShortcut', { shortcut })
              : t('biblioteca.undoAvailable'),
            onPress: () => undoRemoval(removed, status, reader),
          }
        : undefined,
    });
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
  } else if (userBook.status === 'error' || (catalog.status === 'error' && !row)) {
    const code = userBook.status === 'error' ? userBook.code : catalog.status === 'error' ? catalog.code : 'sync_unknown';
    body = (
      <NoticeBanner
        icon
        tone="error"
        text={t(`errors.${code}`)}
        action={{ label: t('ficha.retry'), hint: t('ficha.retryHint'), onPress: reload }}
      />
    );
  } else if (loading) {
    body = <LoadingIndicator label={t('ficha.loading')} />;
  } else if (!book && !row) {
    body = (
      <View style={styles.column}>
        <Text variant="headline" {...headingProps(1)}>
          {t('ficha.notFound')}
        </Text>
        <Button variant="secondary" label={t('ficha.back')} hint={t('ficha.backHint')} onPress={back} />
      </View>
    );
  }

  if (body) {
    return (
      <Screen inTabs width="ficha">
        <BookHeader onBack={back} />
        {body}
      </Screen>
    );
  }

  const notices = (
    <>
      <PendingNotice book={book} userId={userId} />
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
      onPress={() => change.open({ bookId: row.bookId, status: row.status, title, language })}
      disabled={offline}
      describedBy={offlineId}
    />
  ) : book ? (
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
  ) : null;

  // Prestado (Historia 3.1): its own feature, only in Tengo, Leyendo or Leído (it hides itself).
  const loan = row ? (
    <LoanBlock
      key={`loan-${row.bookId}`}
      bookId={row.bookId}
      status={row.status}
      loan={row.loan}
      offline={offline}
      offlineId={offlineId}
      toastScope={TOAST_SCOPE}
    />
  ) : null;

  // Slots: each épica adds its block from its own feature (book-detail never imports them).
  // Left column from 1024 px (under the Estado): Prestado (3.1), Progreso y «Empezar a leer» (5.x).
  const asideSlots: ReactNode[] = [status, loan];
  // Right column: Listas (3.x), Calificación, Notas y citas, Dónde comprarlo (4.x).
  const mainSlots: ReactNode[] = [];

  const menu = row ? (
    <BookMoreMenu
      title={title}
      language={language}
      onRemove={removeBook}
      removing={removing}
      removeDisabled={offline}
      removeDescribedBy={offline ? offlineId : undefined}
    />
  ) : undefined;

  // In the Biblioteca, but its data cannot be read: still a Ficha, so it can be changed or removed.
  const titleBlock = book ? (
    <BookTitle book={book} />
  ) : (
    <View style={styles.title}>
      <Text variant="headline" {...headingProps(1)}>
        {title}
      </Text>
      <Text variant="body" color="inkSecondary">
        {t('ficha.noData')}
      </Text>
    </View>
  );
  const cover = book ? <BookCoverBlock book={book} /> : null;
  const facts = book ? <BookFacts book={book} /> : null;

  return (
    <Screen inTabs width="ficha">
      <BookHeader onBack={back} menu={menu} />
      {notices}
      {wide ? (
        <View style={styles.columns}>
          <View testID="ficha-aside" style={[styles.aside, styles.column]}>
            {cover}
            {asideSlots}
          </View>
          <View testID="ficha-main" style={[styles.main, styles.column]}>
            {titleBlock}
            {facts}
            {mainSlots}
          </View>
        </View>
      ) : (
        <View style={styles.column}>
          {cover ? <View style={styles.cover}>{cover}</View> : null}
          {titleBlock}
          {asideSlots}
          {facts}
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
  title: { gap: spacing['1'] },
});
