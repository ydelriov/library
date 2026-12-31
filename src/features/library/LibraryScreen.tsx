import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useOnline } from '@/data/hooks/use-connectivity';
import { useDatabaseState } from '@/data/hooks/use-database-mode';
import { useLibrary } from '@/data/hooks/use-library';
import { useInitialPull, useSignInAgain, useSyncStatus } from '@/data/hooks/use-sync-status';
import { useSetStatus } from '@/data/hooks/use-user-book';
import { READING_STATUSES, type ReadingStatus } from '@/domain/reading-status';
import type { AppErrorCode } from '@/domain/result';
import type { LibraryEntry } from '@/domain/user-book';
import { BookRow } from '@/ui/BookRow';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { FilterChips, type FilterChipOption } from '@/ui/FilterChips';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { StatusSheet } from '@/ui/StatusSheet';
import { Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { showToast } from '@/ui/Toast';
import { spacing } from '@/ui/tokens';

import {
  LIBRARY_FILTERS,
  rememberedFilter,
  rememberFilter,
  selectLibrary,
  type LibraryFilter,
} from './library-filter';

export interface LibraryScreenProps {
  /** Opens Agregar (the empty state's action). */
  onAdd: () => void;
}

function metaLine(entry: LibraryEntry): string | null {
  const parts = [entry.authors.join(', '), entry.publishedYear ? String(entry.publishedYear) : ''];
  return parts.filter(Boolean).join(' · ') || null;
}

/** A write that failed, with the way to try it again. */
interface ChangeFailure {
  code: AppErrorCode;
  retry: () => void;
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
 *
 * Historia 2.7: Chips de filtro by Estado with live counts («Todos» by default, the last chip chosen
 * remembered per Reader during the app session), counted from the same read as the list. Each Fila
 * offers «Cambiar Estado» (swipe, «…» on the web, an accessibility action), which opens the Hoja de
 * Estado: choosing saves at once through the repository (write queue, or the server in online mode)
 * and shows «Guardado en {Estado}.» with «Deshacer» (another write with the previous Estado). A
 * failed write shows a notice with «Reintentar»; online only without connection, the action is
 * disabled with its reason.
 */
export function LibraryScreen({ onAdd }: LibraryScreenProps) {
  const { t } = useTranslation();
  const colors = useColors();
  const library = useLibrary();
  const initialPull = useInitialPull();
  const { dead, sessionExpired } = useSyncStatus();
  const signInAgain = useSignInAgain();
  const database = useDatabaseState();
  const online = useOnline();
  // Online only and without connection: nothing can be saved (nothing is kept on this device).
  const offline = database.mode === 'online' && !online;
  const userId = database.userId;
  const offlineId = `library-offline-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;

  const [chosen, setChosen] = useState<{ owner: string | null; filter: LibraryFilter }>(() => ({
    owner: userId,
    filter: rememberedFilter(userId),
  }));
  // Another Reader on this screen: their own chip (or «Todos»).
  const filter = chosen.owner === userId ? chosen.filter : rememberedFilter(userId);
  const setFilter = useCallback(
    (next: LibraryFilter) => {
      rememberFilter(userId, next);
      setChosen({ owner: userId, filter: next });
    },
    [userId],
  );

  const labels = useMemo(
    () => Object.fromEntries(READING_STATUSES.map((code) => [code, t(`status.${code}`)])) as Record<ReadingStatus, string>,
    [t],
  );
  const filterLabel = useCallback(
    (value: LibraryFilter) => (value === 'all' ? t('biblioteca.filterAll') : labels[value]),
    [labels, t],
  );

  const setStatus = useSetStatus();
  const [sheetEntry, setSheetEntry] = useState<LibraryEntry | null>(null);
  const [failure, setFailure] = useState<ChangeFailure | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /**
   * Writes `next` for the Libro; with `previous`, the Toast offers «Deshacer», which writes it back
   * (that second write has no «Deshacer» of its own).
   */
  async function writeStatus(bookId: string, next: ReadingStatus, previous: ReadingStatus | null): Promise<void> {
    setFailure(null);
    const result = await setStatus(bookId, next);
    if (!result.ok) {
      if (mounted.current) {
        setFailure({ code: result.error.code, retry: () => void writeStatus(bookId, next, previous) });
      }
      return;
    }
    if (result.value.change === 'unchanged') return;
    const label = labels[next];
    showToast(
      t('biblioteca.savedIn', { status: label }),
      label,
      previous
        ? {
            action: {
              label: t('biblioteca.undo'),
              hint: t('biblioteca.undoHint'),
              available: t('biblioteca.undoAvailable'),
              onPress: () => void writeStatus(bookId, previous, null),
            },
          }
        : {},
    );
  }

  const choose = (status: ReadingStatus) => {
    const entry = sheetEntry;
    setSheetEntry(null);
    if (!entry || offline) return;
    const previous = entry.userBook.status;
    if (status === previous) return;
    void writeStatus(entry.userBook.bookId, status, previous);
  };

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
  const offlineNotice = offline ? <NoticeBanner icon text={t('biblioteca.offlineChange')} textId={offlineId} /> : null;
  const failureNotice = failure ? (
    <NoticeBanner
      icon
      tone="error"
      text={t(`errors.${failure.code}`)}
      action={{ label: t('biblioteca.retry'), hint: t('biblioteca.changeRetryHint'), onPress: failure.retry }}
    />
  ) : null;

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
  const { counts, visible } = selectLibrary(library.value, filter);
  const options: FilterChipOption<LibraryFilter>[] = LIBRARY_FILTERS.map((value) => ({
    value,
    label: filterLabel(value),
    count: counts[value],
    accessibilityLabel: t('biblioteca.filterChip', { label: filterLabel(value), count: counts[value] }),
  }));
  const result = (value: LibraryFilter) =>
    value === 'all'
      ? t('biblioteca.filterResultAll', { count: counts.all })
      : t('biblioteca.filterResult', { label: filterLabel(value), count: counts[value] });

  return (
    <>
      {deadNotice}
      {pullNotice}
      {offlineNotice}
      {failureNotice}
      <FilterChips
        label={t('biblioteca.filterLabel')}
        options={options}
        value={filter}
        onChange={setFilter}
        result={result}
      />
      {visible.length === 0 ? (
        <View style={styles.filterEmpty}>
          <Text variant="body" color="inkSecondary">
            {t('biblioteca.filterEmpty', { status: filterLabel(filter) })}
          </Text>
          <Button
            variant="secondary"
            label={t('biblioteca.showAll')}
            hint={t('biblioteca.showAllHint')}
            onPress={() => setFilter('all')}
          />
        </View>
      ) : (
        <View role="list" aria-label={t('biblioteca.listLabel')} style={styles.list}>
          {visible.map((entry) => {
            const statusLabel = labels[entry.userBook.status];
            const author = entry.authors.join(', ');
            return (
              <BookRow
                key={entry.userBook.id}
                title={entry.title}
                meta={metaLine(entry)}
                author={entry.authors[0] ?? null}
                coverUrl={entry.coverUrl}
                language={entry.language}
                status={entry.userBook.status}
                statusLabel={statusLabel}
                accessibilityLabel={
                  author
                    ? t('biblioteca.rowLabel', { title: entry.title, author, status: statusLabel })
                    : t('biblioteca.rowLabelNoAuthor', { title: entry.title, status: statusLabel })
                }
                action={{
                  label: t('biblioteca.changeStatus'),
                  buttonLabel: t('biblioteca.changeStatusOf', { title: entry.title }),
                  disabled: offline,
                  describedBy: offline ? offlineId : undefined,
                  onPress: () => setSheetEntry(entry),
                }}
              />
            );
          })}
        </View>
      )}
      {/* Mounted only while open: closing removes it at once (react-native-web's fade-out can stay
          on screen, trapping the focus, after a quick pick) and the focus goes back to «…». */}
      {sheetEntry ? (
        <StatusSheet
          visible
          title={t('biblioteca.statusSheetTitle')}
          bookTitle={sheetEntry.title}
          language={sheetEntry.language}
          closeLabel={t('biblioteca.close')}
          labels={labels}
          value={sheetEntry.userBook.status}
          onSelect={choose}
          onClose={() => setSheetEntry(null)}
          disabledReason={offline ? t('biblioteca.offlineChange') : null}
        />
      ) : null}
    </>
  );
}

/** Failure codes with their own reason after «No pudimos traer tu Biblioteca.». */
const PULL_REASONS: readonly string[] = ['sync_network', 'sync_session', 'app_outdated', 'db_unavailable'];

const styles = StyleSheet.create({
  list: { gap: spacing['3'] },
  filterEmpty: { gap: spacing['3'], paddingVertical: spacing['4'] },
  pulling: { flexDirection: 'row', alignItems: 'center', gap: spacing['3'], paddingVertical: spacing['4'] },
});
