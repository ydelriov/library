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
import { BookRow, BookRowList } from '@/ui/BookRow';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { FilterChips, type FilterChipOption } from '@/ui/FilterChips';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { StatusSheet } from '@/ui/StatusSheet';
import { Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { hideToast, showToast, undoShortcutLabel, useToastScope } from '@/ui/Toast';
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

/** A write that failed, for the Reader who made it, with the way to try it again (if any). */
interface ChangeFailure {
  owner: string | null;
  code: AppErrorCode;
  retry: (() => void) | null;
}

/** Failures worth trying again as they are (the rest would fail the same way). */
const RETRIABLE: readonly AppErrorCode[] = ['db_write_failed', 'db_unavailable', 'sync_network', 'sync_unknown'];

/** The scope of the Biblioteca's Toasts: Ctrl/Cmd+Z undoes only while this screen is mounted. */
const TOAST_SCOPE = 'biblioteca';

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
  // The bookId of a row that left the chosen chip after a change: the chips take the focus back.
  const [leaving, setLeaving] = useState<string | null>(null);
  useToastScope(TOAST_SCOPE);
  // Read by the async writes and by «Deshacer» (events, never while rendering).
  const live = useRef({ mounted: true, userId, entries: [] as LibraryEntry[], filter, toastId: 0, seq: 0 });
  const entries = library.status === 'ready' ? library.value : null;
  useEffect(() => {
    live.current.userId = userId;
    live.current.filter = filter;
    if (entries) live.current.entries = entries;
  });
  useEffect(() => {
    const state = live.current;
    state.mounted = true;
    return () => {
      state.mounted = false;
    };
  }, []);
  // Another Reader (or none): the previous one's Toast and «Deshacer» go away.
  const toastOwner = useRef(userId);
  useEffect(() => {
    if (toastOwner.current === userId) return;
    toastOwner.current = userId;
    hideToast(live.current.toastId);
  }, [userId]);
  const shownFailure = failure && failure.owner === userId ? failure : null;

  /**
   * Writes `next` for the Libro. With `undo` (the Estado before, and the one the Toast announced),
   * the Toast offers «Deshacer»: it writes the previous Estado back only if the Libro is still in
   * the announced one. Results of a write overtaken by a newer one, or of another Reader, are
   * dropped.
   */
  async function writeStatus(bookId: string, next: ReadingStatus, undoTo: ReadingStatus | null, isUndo = false) {
    const state = live.current;
    const owner = state.userId;
    const seq = ++state.seq;
    if (state.mounted) setFailure(null);
    const result = await setStatus(bookId, next);
    if (seq !== state.seq || state.userId !== owner) return;
    if (!result.ok) {
      const code = result.error.code;
      if (state.mounted) {
        setFailure({
          owner,
          code,
          retry: RETRIABLE.includes(code) ? () => void writeStatus(bookId, next, undoTo, isUndo) : null,
        });
      } else if (isUndo) {
        // No screen to show the notice: a failed «Deshacer» still says so.
        state.toastId = showToast(t(`errors.${code}`), undefined, { scope: TOAST_SCOPE });
      }
      return;
    }
    if (result.value.change === 'unchanged') return;
    // The row leaves the chosen chip: the chips take the Reader back once it is gone.
    if (state.mounted && state.filter !== 'all' && state.filter !== next) setLeaving(bookId);
    const label = labels[next];
    const shortcut = undoShortcutLabel();
    state.toastId = showToast(t('biblioteca.savedIn', { status: label }), label, {
      scope: TOAST_SCOPE,
      action: undoTo
        ? {
            label: t('biblioteca.undo'),
            hint: t('biblioteca.undoHint'),
            available: shortcut
              ? t('biblioteca.undoAvailableShortcut', { shortcut })
              : t('biblioteca.undoAvailable'),
            onPress: () => undo(bookId, next, undoTo, owner),
          }
        : undefined,
    });
  }

  /** «Deshacer»: only if the Libro is still in `announced`, for the same Reader. */
  function undo(bookId: string, announced: ReadingStatus, previous: ReadingStatus, owner: string | null) {
    const state = live.current;
    if (state.userId !== owner) return;
    const row = state.entries.find((entry) => entry.userBook.bookId === bookId);
    if (!row || row.userBook.status !== announced) {
      state.toastId = showToast(t('biblioteca.undoSkipped'), undefined, { scope: TOAST_SCOPE });
      return;
    }
    void writeStatus(bookId, previous, null, true);
  }

  const choose = (status: ReadingStatus) => {
    const picked = sheetEntry;
    setSheetEntry(null);
    if (!picked || offline || !entries) return;
    // As it is now (it may have changed or left the Biblioteca while the Hoja was open).
    const entry = entries.find((item) => item.userBook.bookId === picked.userBook.bookId);
    if (!entry) return;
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
  const failureNotice = shownFailure ? (
    <NoticeBanner
      icon
      tone="error"
      text={t(`errors.${shownFailure.code}`)}
      action={
        shownFailure.retry
          ? {
              label: t('biblioteca.retry'),
              hint: t('biblioteca.changeRetryHint'),
              onPress: shownFailure.retry,
              // Online only without connection: it would fail the same way; the reason is above.
              disabled: offline,
              describedBy: offline ? offlineId : undefined,
            }
          : undefined
      }
    />
  ) : null;

  if (library.value.length === 0) {
    return (
      <>
        {deadNotice}
        {pullNotice}
        {offlineNotice}
        {failureNotice}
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
        focusRequest={leaving !== null && !visible.some((entry) => entry.userBook.bookId === leaving) ? leaving : null}
        onFocusRequestHandled={() => setLeaving(null)}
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
        <BookRowList label={t('biblioteca.listLabel')} resetKey={filter} style={styles.list}>
          {visible.map((entry) => {
            const statusLabel = labels[entry.userBook.status];
            const author = entry.authors.join(', ');
            return (
              <BookRow
                key={entry.userBook.id}
                title={entry.title}
                meta={metaLine(entry)}
                author={author || null}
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
                  disabledReason: offline ? t('biblioteca.offlineChange') : undefined,
                  onPress: () => setSheetEntry(entry),
                }}
              />
            );
          })}
        </BookRowList>
      )}
      {/* Mounted only while open: closing removes it at once (react-native-web's fade-out can stay
          on screen, trapping the focus, after a quick pick) and the focus goes back to «…». */}
      {sheetEntry ? (
        <StatusSheet
          visible
          title={t('biblioteca.changeStatus')}
          bookTitle={sheetEntry.title}
          language={sheetEntry.language}
          closeLabel={t('agregar.close')}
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
