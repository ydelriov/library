import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useDatabaseState } from '@/data/hooks/use-database-mode';
import { useClearLoan, useReadUserBook, useSetLoan } from '@/data/hooks/use-user-book';
import { canBeLoaned, localDate, type Loan } from '@/domain/loan';
import type { ReadingStatus } from '@/domain/reading-status';
import type { AppErrorCode } from '@/domain/result';
import { showToast, undoShortcutLabel, useToastScope } from '@/ui/Toast';

import { loanRowText } from './loan-text';
import { LoanRow } from './LoanRow';
import { LoanSheet } from './LoanSheet';

export interface LoanBlockProps {
  /** The Libro (its Ficha). */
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

/**
 * Prestado on the Ficha (Historia 3.1, FR-10): the Fila Prestado, only in Tengo, Leyendo or Leído,
 * which opens the Hoja «Prestado». «Guardar» writes who and since when (one write: the write queue,
 * or `sync_push` in online mode); «Ya me lo devolvieron» clears both and shows «Se quitó el
 * préstamo.» with «Deshacer» (the Prestado back, only if the Libro still has none and can have
 * one). The name stays on the device and the Reader's account: never in analytics nor in errors.
 */
export function LoanBlock({ bookId, status, loan, offline, offlineId, toastScope }: LoanBlockProps) {
  const { t } = useTranslation();
  const setLoan = useSetLoan();
  const clearLoan = useClearLoan();
  const readUserBook = useReadUserBook();
  const userId = useDatabaseState().userId;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<'save' | 'return' | null>(null);
  const [failure, setFailure] = useState<{ code: AppErrorCode; retry: (() => void) | null } | null>(null);
  const writing = useRef(false);
  const live = useRef({ mounted: true, userId });
  useToastScope(toastScope);
  useEffect(() => {
    live.current.userId = userId;
  });
  useEffect(() => {
    const state = live.current;
    state.mounted = true;
    return () => {
      state.mounted = false;
    };
  }, []);

  if (!canBeLoaned(status)) return null;
  const today = localDate(new Date());
  const row = loanRowText(t, loan, today);

  const close = () => {
    setOpen(false);
    setFailure(null);
  };

  async function save(next: Loan) {
    if (writing.current) return;
    writing.current = true;
    setBusy('save');
    setFailure(null);
    const result = await setLoan(bookId, next);
    writing.current = false;
    if (!live.current.mounted) return;
    setBusy(null);
    if (!result.ok) {
      const code = result.error.code;
      setFailure({ code, retry: RETRIABLE.includes(code) ? () => void save(next) : null });
      return;
    }
    setOpen(false);
  }

  /** «Deshacer» of «Ya me lo devolvieron»: only for the same Reader, if it has no Prestado now. */
  async function undoReturned(previous: Loan, owner: string | null) {
    if (live.current.userId !== owner) return;
    const current = await readUserBook(bookId);
    if (live.current.userId !== owner) return;
    if (!current.ok || !current.value || current.value.loan !== null || !canBeLoaned(current.value.status)) {
      showToast(t('loan.undoSkipped'), undefined, { scope: toastScope });
      return;
    }
    const result = await setLoan(bookId, previous);
    if (!result.ok && live.current.userId === owner) {
      showToast(t(`errors.${result.error.code}`), undefined, { scope: toastScope });
    }
  }

  async function returned() {
    if (writing.current) return;
    writing.current = true;
    setBusy('return');
    setFailure(null);
    const owner = live.current.userId;
    const result = await clearLoan(bookId);
    writing.current = false;
    if (!live.current.mounted) return;
    setBusy(null);
    if (!result.ok) {
      const code = result.error.code;
      setFailure({ code, retry: RETRIABLE.includes(code) ? () => void returned() : null });
      return;
    }
    setOpen(false);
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
        onPress={() => {
          if (!offline) setOpen(true);
        }}
        disabled={offline}
        describedBy={offlineId}
      />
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
