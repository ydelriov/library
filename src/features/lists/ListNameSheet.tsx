import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { LIST_NAME_MAX, validateListName, type ListNameProblem } from '@/domain/list';
import type { AppErrorCode } from '@/domain/result';
import { Button } from '@/ui/Button';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { Sheet } from '@/ui/Sheet';
import { TextField } from '@/ui/TextField';
import { spacing } from '@/ui/tokens';

export interface ListNameSheetProps {
  /** `create` («Crear una Lista») or `rename` («Renombrar Lista», the field comes filled). */
  mode: 'create' | 'rename';
  /** The Lista being renamed (id and name), or null when creating. */
  list: { id: string; name: string } | null;
  /** The Reader's live Listas: a name already among them (without case nor accents) is refused. */
  others: readonly { id: string; name: string }[];
  /** A write is on its way: «Guardar» says so and cannot be pressed again. */
  busy: boolean;
  /**
   * The last write that failed: a name problem the repository found (shown under the field), or
   * another failure with «Reintentar» when trying again may work.
   */
  failure: { code: AppErrorCode; retry: (() => void) | null } | null;
  /** Online only without connection: why nothing can be saved, else null. */
  offlineReason: string | null;
  /** The cleaned name, already checked. */
  onSave: (name: string) => void;
  onClose: () => void;
}

/** Failure codes that are about the name: said under the field. */
const NAME_CODES: Partial<Record<AppErrorCode, ListNameProblem | 'invalid'>> = {
  list_name_duplicate: 'name_duplicate',
  list_name_invalid: 'invalid',
};

/**
 * The Hoja that names a Lista (EXPERIENCE.md § Mis Listas): a Campo de texto «Nombre» and
 * «Guardar». The name is checked on leaving the field and on «Guardar», never on every key: empty,
 * longer than LIST_NAME_MAX, or already used by another of the Reader's Listas («Ya tienes una
 * Lista con ese nombre.»), each said under the field.
 */
export function ListNameSheet({ mode, list, others, busy, failure, offlineReason, onSave, onClose }: ListNameSheetProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(list?.name ?? '');
  const [problem, setProblem] = useState<ListNameProblem | null>(null);
  // The failure the Reader already answered by editing the name: no longer said under the field.
  const [answered, setAnswered] = useState<ListNameSheetProps['failure']>(null);
  const base = useId().replace(/[^A-Za-z0-9_-]/g, '');
  const offlineId = `list-offline-${base}`;
  const disabled = offlineReason !== null;

  const check = (value: string) => validateListName(value, others, list?.id ?? null);

  const save = () => {
    if (busy || disabled) return;
    const checked = check(name);
    if (!checked.ok) {
      setProblem(checked.problem);
      return;
    }
    setProblem(null);
    onSave(checked.name);
  };

  // A name problem found while saving (another phone's Lista arrived meanwhile) goes under the field;
  // `list_name_invalid` is checked again here to say which (empty, too long…).
  const invalid = failure?.code === 'list_name_invalid' ? validateListName(name, []) : null;
  const nameFailure = failure
    ? invalid && !invalid.ok
      ? invalid.problem
      : (NAME_CODES[failure.code] ?? null)
    : null;
  const failedName = failure !== answered ? nameFailure : null;
  const shown = problem ?? failedName;
  const otherFailure = failure && !nameFailure ? failure : null;
  // The server refused a name this phone finds fine: its own words.
  const errorText =
    shown === 'invalid'
      ? t('errors.list_name_invalid')
      : shown
        ? t(`lists.problem.${shown}`, { max: LIST_NAME_MAX })
        : null;

  return (
    <Sheet
      visible
      title={t(mode === 'create' ? 'lists.createTitle' : 'lists.renameTitle')}
      closeLabel={t('lists.close')}
      onClose={() => {
        // Not while «Guardar» is on its way: its result decides.
        if (!busy) onClose();
      }}
    >
      {offlineReason ? <NoticeBanner icon text={offlineReason} textId={offlineId} /> : null}
      {otherFailure ? (
        <NoticeBanner
          icon
          tone="error"
          text={t(`errors.${otherFailure.code}`)}
          action={
            otherFailure.retry
              ? {
                  label: t('ficha.retry'),
                  hint: t('lists.retryHint'),
                  onPress: otherFailure.retry,
                  disabled,
                  describedBy: disabled ? offlineId : undefined,
                }
              : undefined
          }
        />
      ) : null}
      <TextField
        id={`list-name-${base}`}
        label={t('lists.name')}
        value={name}
        onChangeText={(text) => {
          setAnswered(failure);
          // Long pastes are cut a little past the limit, so the field can say why (by code points).
          const points = [...text];
          setName(points.length > LIST_NAME_MAX * 4 ? points.slice(0, LIST_NAME_MAX * 4).join('') : text);
        }}
        onBlur={() => {
          // Only once something was written: leaving an empty field does not scold.
          if (name.trim() === '' && problem === null) return;
          const checked = check(name);
          setProblem(checked.ok ? null : checked.problem);
        }}
        onSubmit={save}
        error={errorText}
        autoCapitalize="sentences"
        autoComplete="off"
        autoCorrect
        returnKeyType="done"
      />
      <View style={styles.actions}>
        <Button
          label={t('lists.save')}
          hint={t('lists.saveHint')}
          loading={busy}
          loadingLabel={t('lists.saving')}
          disabled={disabled}
          describedBy={disabled ? offlineId : undefined}
          onPress={save}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing['3'] },
});
