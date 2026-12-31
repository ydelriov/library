import { useCallback, useMemo, useState } from 'react';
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

const ONLINE_REASON_ID = 'save-online-reason';

/**
 * Under the Libro of the Hoja de Resultado: the Selector de Estado and «Guardar» (Historia 2.3).
 * A Libro already in the Biblioteca shows its Estado; saving then changes only the Estado. Works
 * without connection (SQLite). Without a local database (web online only) «Guardar» is disabled
 * with its reason, until Historia 2.4.
 */
export function SaveToLibrary({ book, onSaved }: SaveToLibraryProps) {
  const { t } = useTranslation();
  const userBook = useUserBook(book.id);
  const save = useSaveBook();
  const [chosen, setChosen] = useState<ReadingStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<AppErrorCode | null>(null);

  const labels = useMemo(
    () => Object.fromEntries(READING_STATUSES.map((code) => [code, t(`status.${code}`)])) as Record<ReadingStatus, string>,
    [t],
  );
  const current = userBook.status === 'ready' ? (userBook.value?.status ?? null) : null;
  const unavailable = userBook.status === 'unavailable';
  const status = chosen ?? current ?? DEFAULT_STATUS;

  const onChange = useCallback((next: ReadingStatus) => {
    setChosen(next);
    setError(null);
  }, []);

  const submit = useCallback(async () => {
    if (saving || unavailable) return;
    setSaving(true);
    setError(null);
    const result = await save(book, status);
    setSaving(false);
    if (!result.ok) {
      setError(result.error.code);
      return;
    }
    const label = labels[status];
    showToast(t('agregar.savedIn', { status: label }), label);
    onSaved();
  }, [book, labels, onSaved, save, saving, status, t, unavailable]);

  return (
    <View style={styles.container}>
      <StatusSelector id="save-status" label={t('agregar.statusLabel')} labels={labels} value={status} onChange={onChange} />
      {current ? (
        <Text variant="meta" color="inkSecondary">
          {t('agregar.inLibrary', { status: labels[current] })}
        </Text>
      ) : null}
      <Button
        label={t('agregar.save')}
        hint={t('agregar.saveHint')}
        loading={saving}
        loadingLabel={t('agregar.saving')}
        disabled={unavailable || userBook.status === 'loading'}
        describedBy={unavailable ? ONLINE_REASON_ID : undefined}
        onPress={() => void submit()}
      />
      {unavailable ? (
        <Text
          variant="meta"
          color="inkSecondary"
          nativeID={ONLINE_REASON_ID}
          {...(Platform.OS === 'web' ? { id: ONLINE_REASON_ID } : {})}
        >
          {t('agregar.saveOnlineSoon')}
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
