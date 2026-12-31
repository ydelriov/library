import type { TFunction } from 'i18next';

import { loanDateParts, type Loan } from '@/domain/loan';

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
