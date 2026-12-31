import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useDatabaseState } from '@/data/hooks/use-database-mode';
import { useClearLoan, useReadUserBook, useSetLoan } from '@/data/hooks/use-user-book';
import { canBeLoaned, type Loan } from '@/domain/loan';
import type { ReadingStatus } from '@/domain/reading-status';
import type { AppErrorCode } from '@/domain/result';
import { loanRowText, useToday } from '@/ui/loan-text';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { showToast, undoShortcutLabel, useToastScope } from '@/ui/Toast';

import { LoanRow } from './LoanRow';
import { LoanSheet } from './LoanSheet';

export interface LoanBlockProps {
  /** The Libro (its Ficha). Mount the block keyed by it. */
  bookId: string;
  /** Its Estado now: the block shows only in Tengo, Leyendo and Leído. */
  status: ReadingStatus;
  /** Its Prestado now, or null. */
  loan: Loan | null;
  /** Online only without connection: nothing can be saved; the row says why (`offlineId`). */
  offline: boolean;
  /** Web id of the screen's text that says why (the Ficha's notice). */
  offlineId?: string;
  /** The scope of the screen's Toasts (Ctrl/Cmd+Z undoes only while it is mounted). */
  toastScope: string;
}

/** Failures worth trying again as they are. */
const RETRIABLE: readonly AppErrorCode[] = ['db_write_failed', 'db_unavailable', 'sync_network', 'sync_unknown'];

type Failure = { code: AppErrorCode; retry: (() => void) | null };

/**
 * Prestado on the Ficha (Historia 3.1, FR-10): the Fila Prestado, only in Tengo, Leyendo or Leído,
 * which opens the Hoja «Prestado». «Guardar» writes who and since when (one write: the write queue,
 * or `sync_push` in online mode); «Ya me lo devolvieron» clears both and shows «Se quitó el
 * préstamo.» with «Deshacer» (the Prestado back, only if the Libro still has none and can have
 * one; a failure says so under the row, with «Reintentar»). One write at a time; the Hoja closes
 * when the Estado leaves Tengo, Leyendo and Leído, and a result that arrives after it closed changes
 * nothing on screen. The name stays on the device and the Reader's account: never in analytics nor
 * in errors.
 */
export function LoanBlock({ bookId, status, loan, offline, offlineId, toastScope }: LoanBlockProps) {
  const { t } = useTranslation();
  const setLoan = useSetLoan();
  const clearLoan = useClearLoan();
  const readUserBook = useReadUserBook();
  const userId = useDatabaseState().userId;
  const today = useToday();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<'save' | 'return' | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [undoFailure, setUndoFailure] = useState<Failure | null>(null);
  const writing = useRef(false);
  // Each opening of the Hoja is a session: results of an earlier one are ignored.
  const live = useRef({ mounted: true, userId, session: 0, open: false });
  const loanable = canBeLoaned(status);
  useToastScope(toastScope);
  useEffect(() => {
    live.current.userId = userId;
    live.current.open = open;
  });
  useEffect(() => {
    const state = live.current;
    state.mounted = true;
    return () => {
      state.mounted = false;
    };
  }, []);
  // The Estado left Tengo, Leyendo and Leído (here or from another phone): the Hoja closes (state
  // adjusted while rendering; a write still on its way then finds it closed and changes nothing).
  const [wasLoanable, setWasLoanable] = useState(loanable);
  if (wasLoanable !== loanable) {
    setWasLoanable(loanable);
    if (!loanable) {
      setOpen(false);
      setBusy(null);
      setFailure(null);
    }
  }

  if (!loanable) return null;
  const row = loanRowText(t, loan, today);

  /** Whether a result of `session` may still change the screen. */
  const current = (session: number) => live.current.mounted && live.current.session === session && live.current.open;

  const openSheet = () => {
    if (offline) return;
    live.current.session += 1;
    setFailure(null);
    setOpen(true);
  };

  const close = () => {
    live.current.session += 1;
    setOpen(false);
    setBusy(null);
    setFailure(null);
  };

  async function save(next: Loan) {
    if (writing.current) return;
    writing.current = true;
    const session = live.current.session;
    setBusy('save');
    setFailure(null);
    const result = await setLoan(bookId, next);
    writing.current = false;
    if (!current(session)) return;
    setBusy(null);
    if (!result.ok) {
      const code = result.error.code;
      setFailure({ code, retry: RETRIABLE.includes(code) ? () => void save(next) : null });
      return;
    }
    close();
  }

  /** «Deshacer» of «Ya me lo devolvieron»: only for the same Reader, if it has no Prestado now. */
  async function undoReturned(previous: Loan, owner: string | null) {
    if (writing.current || live.current.userId !== owner) return;
    writing.current = true;
    setUndoFailureSafe(null);
    const read = await readUserBook(bookId);
    if (live.current.userId !== owner) {
      writing.current = false;
      return;
    }
    if (!read.ok || !read.value || read.value.loan !== null || !canBeLoaned(read.value.status)) {
      writing.current = false;
      showToast(t('loan.undoSkipped'), undefined, { scope: toastScope });
      return;
    }
    const result = await setLoan(bookId, previous);
    writing.current = false;
    if (result.ok || live.current.userId !== owner) return;
    const code = result.error.code;
    if (!live.current.mounted) {
      // No screen to show the notice: the failed «Deshacer» still says so.
      showToast(t(`errors.${code}`), undefined, { scope: toastScope });
      return;
    }
    setUndoFailure({ code, retry: RETRIABLE.includes(code) ? () => void undoReturned(previous, owner) : null });
  }

  function setUndoFailureSafe(value: Failure | null) {
    if (live.current.mounted) setUndoFailure(value);
  }

  async function returned() {
    if (writing.current) return;
    writing.current = true;
    const session = live.current.session;
    setBusy('return');
    setFailure(null);
    const owner = live.current.userId;
    const result = await clearLoan(bookId);
    writing.current = false;
    if (!current(session)) return;
    setBusy(null);
    if (!result.ok) {
      const code = result.error.code;
      setFailure({ code, retry: RETRIABLE.includes(code) ? () => void returned() : null });
      return;
    }
    close();
    const previous = result.value.previous;
    if (result.value.change !== 'returned' || !previous) return;
    const shortcut = undoShortcutLabel();
    showToast(t('loan.cleared'), undefined, {
      scope: toastScope,
      action: {
        label: t('biblioteca.undo'),
        hint: t('loan.undoReturnedHint'),
        available: shortcut ? t('biblioteca.undoAvailableShortcut', { shortcut }) : t('biblioteca.undoAvailable'),
        onPress: () => void undoReturned(previous, owner),
      },
    });
  }

  return (
    <>
      <LoanRow
        text={row.text}
        label={row.label}
        hint={t('loan.rowHint')}
        onPress={openSheet}
        disabled={offline}
        describedBy={offlineId}
      />
      {undoFailure ? (
        <NoticeBanner
          icon
          tone="error"
          text={t(`errors.${undoFailure.code}`)}
          action={
            undoFailure.retry
              ? {
                  label: t('ficha.retry'),
                  hint: t('loan.undoReturnedHint'),
                  onPress: undoFailure.retry,
                  disabled: offline,
                  describedBy: offline ? offlineId : undefined,
                }
              : undefined
          }
        />
      ) : null}
      {/* Mounted only while open: it starts from the Prestado as it is now. */}
      {open ? (
        <LoanSheet
          loan={loan}
          today={today}
          busy={busy}
          failure={failure}
          offlineReason={offline ? t('biblioteca.offlineChange') : null}
          onSave={(next) => void save(next)}
          onReturned={() => void returned()}
          onClose={close}
        />
      ) : null}
    </>
  );
}
