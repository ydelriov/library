import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { LOAN_NAME_MAX, validateLoan, type Loan, type LoanProblem } from '@/domain/loan';
import type { AppErrorCode } from '@/domain/result';
import { Button } from '@/ui/Button';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { Sheet } from '@/ui/Sheet';
import { loanDateText } from '@/ui/loan-text';
import { TextField } from '@/ui/TextField';
import { spacing } from '@/ui/tokens';

import { LoanDateField } from './LoanDateField';

export interface LoanSheetProps {
  /** The Prestado now (the form comes filled and offers «Ya me lo devolvieron»), or null. */
  loan: Loan | null;
  /** The phone's date, `YYYY-MM-DD`: «Desde» starts here and cannot go past it. */
  today: string;
  /** What is being written now (its button says so; nothing else can be pressed). */
  busy: 'save' | 'return' | null;
  /** The last write that failed, with «Reintentar» when trying again may work. */
  failure: { code: AppErrorCode; retry: (() => void) | null } | null;
  /** Online only without connection: why nothing can be saved (the buttons are disabled), else null. */
  offlineReason: string | null;
  onSave: (loan: Loan) => void;
  onReturned: () => void;
  onClose: () => void;
}

/**
 * Hoja «Prestado» (EXPERIENCE.md § Fila Prestado): «¿A quién?» (required, error under the field),
 * «Desde» (the system's date picker, today by default, never later) and «Guardar». With a
 * Prestado, the form comes filled and adds «Ya me lo devolvieron». Fields are checked on leaving
 * them and on «Guardar», never on every key.
 */
export function LoanSheet({ loan, today, busy, failure, offlineReason, onSave, onReturned, onClose }: LoanSheetProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(loan?.to ?? '');
  const [since, setSince] = useState(loan?.since ?? today);
  const [errors, setErrors] = useState<{ name: LoanProblem | null; date: LoanProblem | null }>({
    name: null,
    date: null,
  });
  const base = useId().replace(/[^A-Za-z0-9_-]/g, '');
  const offlineId = `loan-offline-${base}`;

  const check = () => validateLoan({ to: name, since }, today, { stored: loan?.since });

  const save = () => {
    if (busy || offlineReason) return;
    const checked = check();
    if (!checked.ok) {
      setErrors({ name: checked.name, date: checked.date });
      return;
    }
    setErrors({ name: null, date: null });
    // The parent guards a second press while it writes (`busy`).
    onSave(checked.loan);
  };

  const problem = (code: LoanProblem | null) => (code ? t(`loan.problem.${code}`, { max: LOAN_NAME_MAX }) : null);
  const disabled = offlineReason !== null;

  return (
    <Sheet visible title={t('loan.sheetTitle')} closeLabel={t('loan.close')} onClose={onClose}>
      {offlineReason ? <NoticeBanner icon text={offlineReason} textId={offlineId} /> : null}
      {failure ? (
        <NoticeBanner
          icon
          tone="error"
          text={t(`errors.${failure.code}`)}
          action={
            failure.retry
              ? {
                  label: t('ficha.retry'),
                  hint: t('loan.retryHint'),
                  onPress: failure.retry,
                  disabled,
                  describedBy: disabled ? offlineId : undefined,
                }
              : undefined
          }
        />
      ) : null}
      <TextField
        id={`loan-name-${base}`}
        label={t('loan.who')}
        value={name}
        onChangeText={(text) => {
          // Long pastes are cut a little past the limit, so the field can say why.
          // By code points: an emoji is never cut in half.
          const points = [...text];
          setName(points.length > LOAN_NAME_MAX * 4 ? points.slice(0, LOAN_NAME_MAX * 4).join('') : text);
        }}
        onBlur={() => {
          const checked = check();
          setErrors((before) => ({ ...before, name: checked.ok ? null : checked.name }));
        }}
        onSubmit={save}
        error={problem(errors.name)}
        autoCapitalize="words"
        autoComplete="off"
        autoCorrect={false}
        returnKeyType="done"
      />
      <LoanDateField
        id={`loan-since-${base}`}
        label={t('loan.since')}
        hint={t('loan.sinceHint')}
        value={since}
        valueText={loanDateText(t, since, today)}
        max={loan && loan.since > today ? loan.since : today}
        onChange={(value) => {
          setSince(value);
          const checked = validateLoan({ to: name, since: value }, today, { stored: loan?.since });
          setErrors((before) => ({ ...before, date: checked.ok ? null : checked.date }));
        }}
        error={problem(errors.date)}
      />
      <View style={styles.actions}>
        <Button
          label={t('loan.save')}
          hint={t('loan.saveHint')}
          loading={busy === 'save'}
          loadingLabel={t('loan.saving')}
          disabled={disabled || busy === 'return'}
          describedBy={disabled ? offlineId : undefined}
          onPress={save}
        />
        {loan ? (
          <Button
            variant="secondary"
            align="stretch"
            label={t('loan.returned')}
            hint={t('loan.returnedHint')}
            loading={busy === 'return'}
            loadingLabel={t('loan.saving')}
            disabled={disabled || busy === 'save'}
            describedBy={disabled ? offlineId : undefined}
            onPress={() => {
              if (!busy && !disabled) onReturned();
            }}
          />
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing['3'] },
});
