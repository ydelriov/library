import type { TFunction } from 'i18next';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { loanDateParts, localDate, type Loan } from '@/domain/loan';

/**
 * How the Prestado is said (Historia 3.1), the same on the Ficha and in the Biblioteca: the date in
 * es-CO («3 de enero», with the year when it is not this one) and the Fila's text and name. `t` is
 * the screen's translation function (the words live in i18n, `loan.*`).
 */

/** «3 de enero», or «3 de enero de 2025» when it is not this year (`today`: `YYYY-MM-DD`). */
export function loanDateText(t: TFunction, since: string, today: string): string {
  const { day, month, year } = loanDateParts(since, today);
  const name = t(`loan.months.${month}`);
  return year === null ? t('loan.date', { day, month: name }) : t('loan.dateWithYear', { day, month: name, year });
}

/** What the Fila Prestado says and is called: «Prestado a Ana desde el 3 de enero» or «Prestado · No». */
export function loanRowText(t: TFunction, loan: Loan | null, today: string): { text: string; label: string } {
  if (!loan) return { text: t('loan.rowNo'), label: t('loan.labelNo') };
  const text = t('loan.rowValue', { name: loan.to, date: loanDateText(t, loan.since, today) });
  return { text, label: text };
}

/**
 * The phone's date (`YYYY-MM-DD`), read again when the app comes back to the foreground (or the
 * browser tab is shown again): a screen left open overnight says «hoy» right.
 */
export function useToday(): string {
  const [today, setToday] = useState(() => localDate(new Date()));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setToday(localDate(new Date()));
    });
    const onFocus = () => setToday(localDate(new Date()));
    const target = typeof window !== 'undefined' && typeof window.addEventListener === 'function' ? window : null;
    target?.addEventListener('focus', onFocus);
    return () => {
      subscription.remove();
      target?.removeEventListener('focus', onFocus);
    };
  }, []);
  return today;
}
