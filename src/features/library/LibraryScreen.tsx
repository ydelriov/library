import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useDatabaseState } from '@/data/hooks/use-database-mode';
import { useLibrary } from '@/data/hooks/use-library';
import { useLists, type ListsState } from '@/data/hooks/use-lists';
import { useInitialPull, useSignInAgain, useSyncStatus } from '@/data/hooks/use-sync-status';
import type { LibraryEntry } from '@/domain/user-book';
import { BookRow, BookRowList } from '@/ui/BookRow';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { FilterChips, type FilterChipOption } from '@/ui/FilterChips';
import { loanRowText, useToday } from '@/ui/loan-text';
import { NavRow } from '@/ui/NavRow';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { StatusSheet } from '@/ui/StatusSheet';
import { Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { spacing } from '@/ui/tokens';

import {
  inFilter,
  isLoaned,
  LIBRARY_FILTERS,
  rememberedFilter,
  rememberFilter,
  selectLibrary,
  type LibraryFilter,
} from './library-filter';
import { useChangeStatus, type StatusTarget } from './use-change-status';

export interface LibraryScreenProps {
  /** Opens Agregar (the empty state's action). */
  onAdd: () => void;
  /** Opens the Ficha del libro of a row (Historia 2.8). */
  onOpen?: (bookId: string) => void;
  /** Web address of a Libro's Ficha, so each row is a real link. */
  bookHref?: (bookId: string) => string;
  /** Opens Mis Listas (Historia 3.2): the «Mis Listas» row. Without it, the row is not shown. */
  onOpenLists?: () => void;
  /** Opens Mis Listas with «Crear una Lista» (the row when there are no Listas). */
  onCreateList?: () => void;
  /** Web address of Mis Listas. */
  listsHref?: string;
}

/** Names of Listas the «Mis Listas» row writes out; the rest are counted. */
const ROW_NAMES = 3;

/**
 * The «Mis Listas» row (Historia 3.2, EXPERIENCE.md § Mis Listas): the names of the Reader's Listas
 * in text, opening Mis Listas; without Listas, «Crear una Lista». Nothing while they load or
 * cannot be read (the Biblioteca is not held back by them).
 */
function ListsRow({
  lists,
  pullFailed,
  onOpen,
  onCreate,
  href,
}: {
  lists: ListsState;
  /** The first download on this device could not end: «Crear una Lista» rather than waiting. */
  pullFailed: boolean;
  onOpen: () => void;
  onCreate?: () => void;
  href?: string;
}) {
  const { t } = useTranslation();
  if (lists.status !== 'ready') return null;
  const names = lists.value.items.map((item) => item.list.name);
  if (names.length === 0 && !lists.value.downloaded && !pullFailed) {
    // A new device before its first download of Listas: never a false «Crear una Lista».
    return (
      <NavRow testID="lists-row" title={t('lists.row')} detail={t('lists.rowLoading')} href={href} onPress={onOpen} />
    );
  }
  if (names.length === 0) {
    return (
      <NavRow
        testID="lists-row"
        title={t('lists.create')}
        hint={t('lists.createHint')}
        role="button"
        onPress={onCreate ?? onOpen}
      />
    );
  }
  const shown = names.slice(0, ROW_NAMES).join(', ');
  const rest = names.length - ROW_NAMES;
  const detail = rest > 0 ? t('lists.rowDetailMore', { names: shown, count: rest }) : shown;
  return (
    <NavRow
      testID="lists-row"
      title={t('lists.row')}
      detail={detail}
      accessibilityLabel={t('lists.rowLabel', { count: names.length, names: names.join(', ') })}
      hint={t('lists.rowHint')}
      href={href}
      onPress={onOpen}
    />
  );
}

function metaLine(entry: LibraryEntry): string | null {
  const parts = [entry.authors.join(', '), entry.publishedYear ? String(entry.publishedYear) : ''];
  return parts.filter(Boolean).join(' · ') || null;
}

/** What «Cambiar Estado» needs of a row. */
function statusTarget(entry: LibraryEntry): StatusTarget {
  return {
    bookId: entry.userBook.bookId,
    status: entry.userBook.status,
    loan: entry.userBook.loan,
    title: entry.title,
    language: entry.language,
  };
}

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
 *
 * Historia 2.8: touching a row (not its «…») opens its Ficha del libro.
 *
 * Historia 3.2: above the chips, the «Mis Listas» row (the names of the Reader's Listas) opens
 * Mis Listas; without Listas it says «Crear una Lista».
 *
 * Historia 3.1: a «Prestados» chip after the Estados (a single choice like them, remembered the same
 * way) lists the Libros Prestados in Tengo, Leyendo or Leído; each of its rows also says who has it
 * and since when («Prestado a Ana desde el 3 de enero»).
 */
export function LibraryScreen({ onAdd, onOpen, bookHref, onOpenLists, onCreateList, listsHref }: LibraryScreenProps) {
  const { t } = useTranslation();
  const colors = useColors();
  const library = useLibrary();
  const lists = useLists();
  const initialPull = useInitialPull();
  const { dead, deadListNames = 0, sessionExpired } = useSyncStatus();
  // Historia 3.2: a Lista refused for its name has its own notice, which leads to Mis Listas.
  const otherDead = dead - Math.min(deadListNames, dead);
  const signInAgain = useSignInAgain();
  const userId = useDatabaseState().userId;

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

  const entries = library.status === 'ready' ? library.value : null;
  const targets = useMemo(() => (entries ? entries.map(statusTarget) : null), [entries]);
  // The bookId of a row that left the chosen chip after a change: the chips take the focus back.
  const [leaving, setLeaving] = useState<string | null>(null);
  const change = useChangeStatus({
    scope: TOAST_SCOPE,
    targets,
    // The row leaves the chosen chip: the chips take the Reader back once it is gone.
    onChanged: (bookId, next, loaned) => {
      // «Prestados»: a Libro moved to Quiero or Abandonado loses its Prestado, so it leaves.
      if (!inFilter(filter, next, loaned)) setLeaving(bookId);
    },
  });
  const { labels, offline, offlineId } = change;
  const shownFailure = change.failure;

  const filterLabel = useCallback(
    (value: LibraryFilter) =>
      value === 'all' ? t('biblioteca.filterAll') : value === 'loaned' ? t('biblioteca.filterLoaned') : labels[value],
    [labels, t],
  );

  const today = useToday();
  /** «Prestado a Ana desde el 3 de enero» of a row (Historia 3.1), or null. */
  const loanLine = (entry: LibraryEntry): string | null =>
    isLoaned(entry) ? loanRowText(t, entry.userBook.loan, today).text : null;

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
        {deadListNames > 0 ? (
          <NoticeBanner
            icon
            tone="warning"
            text={t('lists.deadNotice')}
            action={
              onOpenLists ? { label: t('lists.openLists'), hint: t('lists.openListsHint'), onPress: onOpenLists } : undefined
            }
          />
        ) : null}
        {otherDead > 0 ? <NoticeBanner icon tone="warning" text={t('sync.deadNotice')} /> : null}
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

  const listsRow = onOpenLists ? (
    <ListsRow
      lists={lists}
      pullFailed={initialPull.state === 'failed'}
      onOpen={onOpenLists}
      onCreate={onCreateList}
      href={listsHref}
    />
  ) : null;

  if (library.value.length === 0) {
    const hasLists = lists.status === 'ready' && lists.value.items.length > 0;
    return (
      <>
        {deadNotice}
        {pullNotice}
        {offlineNotice}
        {failureNotice}
        {/* Listas without Libros still open from here; with neither, the empty state alone. */}
        {hasLists ? listsRow : null}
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
      : value === 'loaned'
        ? t('biblioteca.filterResultLoaned', { count: counts.loaned })
        : t('biblioteca.filterResult', { label: filterLabel(value), count: counts[value] });

  return (
    <>
      {deadNotice}
      {pullNotice}
      {offlineNotice}
      {failureNotice}
      {listsRow}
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
            {filter === 'loaned'
              ? t('biblioteca.filterEmptyLoaned')
              : t('biblioteca.filterEmpty', { status: filterLabel(filter) })}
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
            // In «Prestados», each row says who has it and since when (Historia 3.1).
            const note = filter === 'loaned' ? loanLine(entry) : null;
            const rowLabel = author
              ? t('biblioteca.rowLabel', { title: entry.title, author, status: statusLabel })
              : t('biblioteca.rowLabelNoAuthor', { title: entry.title, status: statusLabel });
            return (
              <BookRow
                key={entry.userBook.id}
                title={entry.title}
                meta={metaLine(entry)}
                note={note}
                author={author || null}
                coverUrl={entry.coverUrl}
                language={entry.language}
                status={entry.userBook.status}
                statusLabel={statusLabel}
                accessibilityLabel={note ? `${rowLabel}, ${note}` : rowLabel}
                action={{
                  label: t('biblioteca.changeStatus'),
                  buttonLabel: t('biblioteca.changeStatusOf', { title: entry.title }),
                  disabled: offline,
                  describedBy: offline ? offlineId : undefined,
                  disabledReason: offline ? t('biblioteca.offlineChange') : undefined,
                  onPress: () => change.open(statusTarget(entry)),
                }}
                onPress={onOpen ? () => onOpen(entry.userBook.bookId) : undefined}
                href={bookHref?.(entry.userBook.bookId)}
                openHint={t('ficha.openHint')}
              />
            );
          })}
        </BookRowList>
      )}
      {/* Mounted only while open: closing removes it at once (react-native-web's fade-out can stay
          on screen, trapping the focus, after a quick pick) and the focus goes back to «…». */}
      {change.sheet ? <StatusSheet {...change.sheet} /> : null}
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
