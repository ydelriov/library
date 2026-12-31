import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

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
 * A Libro already in the Biblioteca shows its Estado; saving then changes only the Estado. Works
 * without connection (SQLite). «Guardar» waits until the saved Estado is known (never overwrites it
 * blindly). Without a local database (web online only) «Guardar» is disabled with its reason, until
 * Historia 2.4.
 */
export function SaveToLibrary({ book, onSaved }: SaveToLibraryProps) {
  const { t } = useTranslation();
  const userBook = useUserBook(book.id);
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
  // Nothing is chosen until the saved Estado is known.
  const status = ready ? (chosen ?? current ?? DEFAULT_STATUS) : null;

  const onChange = useCallback((next: ReadingStatus) => {
    setChosen(next);
    setError(null);
  }, []);

  const submit = useCallback(async () => {
    if (inFlight.current || !ready || status === null) return;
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
        : t('agregar.savedIn', { status: label });
    showToast(message, label);
    onSaved();
  }, [book, labels, onSaved, ready, save, status, t]);

  return (
    <View style={styles.container}>
      <StatusSelector label={t('agregar.statusLabel')} labels={labels} value={status} onChange={onChange} />
      {current ? (
        <Text variant="meta" color="inkSecondary">
          {t('agregar.inLibrary', { status: labels[current] })}
        </Text>
      ) : null}
      {userBook.status === 'error' ? (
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
        disabled={!ready}
        describedBy={unavailable ? reasonId : undefined}
        onPress={() => void submit()}
      />
      {unavailable ? (
        <Text variant="meta" color="inkSecondary" nativeID={reasonId} {...(Platform.OS === 'web' ? { id: reasonId } : {})}>
          {t('biblioteca.onlineSoon')}
        </Text>
      ) : null}
      {error ? (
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
