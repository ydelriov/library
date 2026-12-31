import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useOnline } from '@/data/hooks/use-connectivity';
import { useDatabaseState } from '@/data/hooks/use-database-mode';
import { useReadUserBook, useSetStatus } from '@/data/hooks/use-user-book';
import { canBeLoaned, sameLoan, type Loan } from '@/domain/loan';
import { READING_STATUSES, type ReadingStatus } from '@/domain/reading-status';
import type { AppErrorCode } from '@/domain/result';
import type { StatusSheetProps } from '@/ui/StatusSheet';
import { hideToast, showToast, undoShortcutLabel, useToastScope } from '@/ui/Toast';

/** A Libro whose Estado can change: as it is now (read by the screen that shows it). */
export interface StatusTarget {
  bookId: string;
  status: ReadingStatus;
  /** Its Prestado now (Historia 3.1), or null; absent when the screen does not know it. */
  loan?: Loan | null;
  title: string;
  /** BCP 47 language of the title, or null. */
  language: string | null;
}

/** A write that failed, with the way to try it again (if any). */
export interface ChangeFailure {
  code: AppErrorCode;
  retry: (() => void) | null;
}

export interface UseChangeStatusOptions {
  /** The scope of the Toasts (Ctrl/Cmd+Z undoes only while the screen is mounted). */
  scope: string;
  /**
   * The Libros as they are now (null while they load). Choosing reads the Libro here again (it may
   * have changed or left the Biblioteca while the Hoja was open), and «Deshacer» checks it.
   */
  targets: readonly StatusTarget[] | null;
  /** Told after a write changed the Estado, while the screen is mounted. */
  /** `loaned`: whether the Libro still has a Prestado after the write (Historia 3.1). */
  onChanged?: (bookId: string, next: ReadingStatus, loaned: boolean) => void;
}

export interface ChangeStatus {
  /** The name of each Estado. */
  labels: Record<ReadingStatus, string>;
  /** Online only and without connection: nothing can be saved (the reason is `t('biblioteca.offlineChange')`). */
  offline: boolean;
  /** Web id for the text that says why it is disabled (the screen gives it to its notice). */
  offlineId: string;
  /** The last write that failed for the signed-in Reader, or null. */
  failure: ChangeFailure | null;
  /** Opens the Hoja de Estado for the Libro (does nothing when offline). */
  open: (target: StatusTarget) => void;
  /** Props of the Hoja de Estado while it is open (render `<StatusSheet {...sheet} />`), else null. */
  sheet: StatusSheetProps | null;
}

/** Failures worth trying again as they are (the rest would fail the same way). */
export const RETRIABLE: readonly AppErrorCode[] = ['db_write_failed', 'db_unavailable', 'sync_network', 'sync_unknown'];

/**
 * «Cambiar Estado» (Historia 2.7), shared by the Biblioteca and the Ficha del libro (2.8): the Hoja
 * de Estado; choosing saves at once through the repository (write queue, or the server in online
 * mode) and shows «Guardado en {Estado}.» with «Deshacer» (another write with the previous Estado,
 * only if the Libro is still in the announced one). A failed write is kept as `failure` with a
 * «Reintentar» when it may work again; online only without connection, the Hoja shows why and saves
 * nothing. Results of a write overtaken by a newer one, or of another Reader, are dropped; another
 * Reader on the screen loses the previous one's Toast.
 *
 * Historia 3.1: leaving Tengo, Leyendo and Leído removes the Prestado in the same write; the Toast
 * says so («Guardado en Quiero. Se quitó el préstamo.») and «Deshacer» writes back the previous
 * Estado and the Prestado together.
 */
export function useChangeStatus({ scope, targets, onChanged }: UseChangeStatusOptions): ChangeStatus {
  const { t } = useTranslation();
  const database = useDatabaseState();
  const online = useOnline();
  const offline = database.mode === 'online' && !online;
  const userId = database.userId;
  const offlineId = `change-status-offline-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
  const setStatus = useSetStatus();
  const readUserBook = useReadUserBook();
  const [sheetTarget, setSheetTarget] = useState<StatusTarget | null>(null);
  const [failure, setFailure] = useState<(ChangeFailure & { owner: string | null }) | null>(null);
  useToastScope(scope);

  const labels = useMemo(
    () => Object.fromEntries(READING_STATUSES.map((code) => [code, t(`status.${code}`)])) as Record<ReadingStatus, string>,
    [t],
  );

  // Read by the async writes and by «Deshacer» (events, never while rendering).
  const live = useRef({
    mounted: true,
    userId,
    targets: [] as readonly StatusTarget[],
    onChanged,
    toastId: 0,
    seq: 0,
  });
  useEffect(() => {
    live.current.userId = userId;
    live.current.onChanged = onChanged;
    if (targets) live.current.targets = targets;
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

  async function writeStatus(
    bookId: string,
    next: ReadingStatus,
    undoTo: ReadingStatus | null,
    isUndo = false,
    restoreLoan: Loan | null = null,
  ) {
    const state = live.current;
    const owner = state.userId;
    const seq = ++state.seq;
    if (state.mounted) setFailure(null);
    // With a Prestado to give back («Deshacer» of a change that removed it), in the same write.
    const result = restoreLoan ? await setStatus(bookId, next, { restoreLoan }) : await setStatus(bookId, next);
    if (seq !== state.seq || state.userId !== owner) return;
    if (!result.ok) {
      const code = result.error.code;
      if (state.mounted) {
        setFailure({
          owner,
          code,
          retry: RETRIABLE.includes(code) ? () => void writeStatus(bookId, next, undoTo, isUndo, restoreLoan) : null,
        });
      } else if (isUndo) {
        // No screen to show the notice: a failed «Deshacer» still says so.
        state.toastId = showToast(t(`errors.${code}`), undefined, { scope });
      }
      return;
    }
    if (result.value.change === 'unchanged') return;
    // The Prestado as the write left it: removed, written back, or as it was (kept only in Tengo,
    // Leyendo and Leído).
    const loanedBefore = (state.targets.find((item) => item.bookId === bookId)?.loan ?? null) !== null;
    const loaned = result.value.clearedLoan ? false : restoreLoan ? true : loanedBefore && canBeLoaned(next);
    if (state.mounted) state.onChanged?.(bookId, next, loaned);
    const label = labels[next];
    const shortcut = undoShortcutLabel();
    // The Prestado left with the Estado: said in the Toast, and «Deshacer» gives both back.
    const cleared = result.value.clearedLoan ?? null;
    const text = cleared
      ? t('loan.savedInCleared', { status: label })
      : t('biblioteca.savedIn', { status: label });
    state.toastId = showToast(text, label, {
      scope,
      action: undoTo
        ? {
            label: t('biblioteca.undo'),
            hint: cleared ? t('loan.undoStatusHint') : t('biblioteca.undoHint'),
            available: shortcut
              ? t('biblioteca.undoAvailableShortcut', { shortcut })
              : t('biblioteca.undoAvailable'),
            onPress: () => void undo(bookId, next, undoTo, owner, cleared),
          }
        : undefined,
    });
  }

  /**
   * «Deshacer»: only if the Libro is still in `announced`, for the same Reader. With the screen
   * gone (its list no longer follows the changes) the row is read again first.
   */
  async function undo(
    bookId: string,
    announced: ReadingStatus,
    previous: ReadingStatus,
    owner: string | null,
    loan: Loan | null,
  ) {
    const state = live.current;
    if (state.userId !== owner) return;
    let current: ReadingStatus | null;
    let currentLoan: Loan | null | undefined;
    if (state.mounted) {
      const target = state.targets.find((item) => item.bookId === bookId);
      current = target?.status ?? null;
      currentLoan = target?.loan;
    } else {
      const read = await readUserBook(bookId);
      if (state.userId !== owner) return;
      current = read.ok ? (read.value?.status ?? null) : null;
      currentLoan = read.ok ? read.value?.loan : undefined;
    }
    // Another Prestado arrived meanwhile (another phone): giving back the old one would replace it.
    const otherLoan = loan !== null && currentLoan != null && !sameLoan(currentLoan, loan);
    if (current !== announced || otherLoan) {
      state.toastId = showToast(t('biblioteca.undoSkipped'), undefined, { scope });
      return;
    }
    void writeStatus(bookId, previous, null, true, loan);
  }

  const choose = (status: ReadingStatus) => {
    const picked = sheetTarget;
    setSheetTarget(null);
    if (!picked || offline || !targets) return;
    // As it is now (it may have changed or left the Biblioteca while the Hoja was open).
    const target = targets.find((item) => item.bookId === picked.bookId);
    if (!target) return;
    const previous = target.status;
    if (status === previous) return;
    void writeStatus(target.bookId, status, previous);
  };

  const sheet: StatusSheetProps | null = sheetTarget
    ? {
        visible: true,
        title: t('biblioteca.changeStatus'),
        bookTitle: sheetTarget.title,
        language: sheetTarget.language,
        closeLabel: t('agregar.close'),
        labels,
        value: sheetTarget.status,
        onSelect: choose,
        onClose: () => setSheetTarget(null),
        disabledReason: offline ? t('biblioteca.offlineChange') : null,
      }
    : null;

  return {
    labels,
    offline,
    offlineId,
    failure: failure && failure.owner === userId ? { code: failure.code, retry: failure.retry } : null,
    open: (target) => {
      if (!offline) setSheetTarget(target);
    },
    sheet,
  };
}
