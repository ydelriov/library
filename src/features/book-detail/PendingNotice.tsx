import { useTranslation } from 'react-i18next';

import { isPendingOwnBook, type CatalogBook } from '@/domain/catalog';
import { NoticeBanner } from '@/ui/NoticeBanner';

export interface PendingNoticeProps {
  book: CatalogBook | null;
  /** The signed-in Reader. */
  userId: string | null;
}

/**
 * Aviso en línea of a Libro the Reader created by hand that is still waiting to be reviewed
 * (Historia 2.9, EXPERIENCE.md § Libro comunitario Pendiente): «Solo tú ves este Libro hasta que lo
 * revisemos.». Nothing for any other Libro.
 */
export function PendingNotice({ book, userId }: PendingNoticeProps) {
  const { t } = useTranslation();
  if (!book || !isPendingOwnBook(book, userId)) return null;
  return <NoticeBanner icon text={t('ficha.pendingReview')} />;
}
