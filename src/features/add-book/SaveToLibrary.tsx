import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useOnline } from '@/data/hooks/use-connectivity';
import { useDatabaseState } from '@/data/hooks/use-database-mode';
import { useSaveBook, useUserBook } from '@/data/hooks/use-user-book';
import type { CatalogBook } from '@/domain/catalog';
import { READING_STATUSES, type ReadingStatus } from '@/domain/reading-status';
import type { AppErrorCode } from '@/domain/result';
import { Button } from '@/ui/Button';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { StatusSelector } from '@/ui/StatusSelector';
import { Text } from '@/ui/Text';
import { showToast } from '@/ui/Toast';
import { spacing } from '@/ui/tokens';

export interface SaveToLibraryProps {
  book: CatalogBook;
  /** Called once the Libro is saved (Agregar then closes to the tab it came from). */
  onSaved: () => void;
}

/** The Estado offered for a Libro that is not in the Biblioteca yet. */
const DEFAULT_STATUS: ReadingStatus = 'want';

/**
 * Under the Libro of the Hoja de Resultado: the Selector de Estado and «Guardar» (Historia 2.3).
 * A Libro already in the Biblioteca shows its Estado; saving then changes only the Estado. With a
 * local database it works without connection (SQLite + outbox); in browsers that work online only
 * it saves straight to the server (Historia 2.4), and without connection «Guardar» is disabled with
 * its reason («Sin conexión…»). «Guardar» waits until the saved Estado is known (never overwrites
 * it blindly).
 */
export function SaveToLibrary({ book, onSaved }: SaveToLibraryProps) {
  const { t } = useTranslation();
  const userBook = useUserBook(book.id);
  const database = useDatabaseState();
  const online = useOnline();
  // Online only and without connection: nothing can be saved (nothing is kept on this device).
  const offline = database.mode === 'online' && !online;
  const save = useSaveBook();
  const [chosen, setChosen] = useState<ReadingStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<AppErrorCode | null>(null);
  // A second press while saving does nothing (a ref: state would be stale within the same tick).
  const inFlight = useRef(false);
  // After unmount (Agregar closed meanwhile), a late answer changes nothing on screen.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const reasonId = `save-reason-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;

  const labels = useMemo(
    () => Object.fromEntries(READING_STATUSES.map((code) => [code, t(`status.${code}`)])) as Record<ReadingStatus, string>,
    [t],
  );
  const ready = userBook.status === 'ready';
  const current = ready ? (userBook.value?.status ?? null) : null;
  const unavailable = userBook.status === 'unavailable';
  const blocked = offline || unavailable;
  // Nothing is chosen until the saved Estado is known.
  const status = ready ? (chosen ?? current ?? DEFAULT_STATUS) : null;

  const onChange = useCallback((next: ReadingStatus) => {
    setChosen(next);
    setError(null);
  }, []);

  const submit = useCallback(async () => {
    if (inFlight.current || !ready || blocked || status === null) return;
    inFlight.current = true;
    setSaving(true);
    setError(null);
    const result = await save(book, status);
    inFlight.current = false;
    if (!mounted.current) return;
    setSaving(false);
    if (!result.ok) {
      setError(result.error.code);
      return;
    }
    const label = labels[status];
    const message =
      result.value.change === 'unchanged'
        ? t('agregar.alreadyIn', { status: label })
        : result.value.clearedLoan
          ? // Back in the Biblioteca without its old Prestado (Historia 3.1): said, not hidden.
            t('loan.savedInCleared', { status: label })
          : t('agregar.savedIn', { status: label });
    showToast(message, label);
    onSaved();
  }, [blocked, book, labels, onSaved, ready, save, status, t]);

  return (
    <View style={styles.container}>
      <StatusSelector label={t('agregar.statusLabel')} labels={labels} value={status} onChange={onChange} />
      {current ? (
        <Text variant="meta" color="inkSecondary">
          {t('agregar.inLibrary', { status: labels[current] })}
        </Text>
      ) : null}
      {offline ? <NoticeBanner icon text={t('agregar.offlineSave')} textId={reasonId} /> : null}
      {unavailable ? <NoticeBanner icon text={t('errors.db_unavailable')} textId={reasonId} /> : null}
      {userBook.status === 'error' && !offline ? (
        <NoticeBanner
          icon
          tone="error"
          text={t(`errors.${userBook.code}`)}
          action={{ label: t('agregar.retry'), hint: t('agregar.retryReadHint'), onPress: userBook.reload }}
        />
      ) : null}
      <Button
        label={t('agregar.save')}
        hint={t('agregar.saveHint')}
        loading={saving}
        loadingLabel={t('agregar.saving')}
        disabled={!ready || blocked}
        describedBy={blocked ? reasonId : undefined}
        onPress={() => void submit()}
      />
      {error && !offline ? (
        <NoticeBanner
          icon
          tone="error"
          text={t(`errors.${error}`)}
          action={{ label: t('agregar.retry'), hint: t('agregar.retrySaveHint'), onPress: () => void submit() }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing['3'] },
});
