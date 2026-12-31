import { useTranslation } from 'react-i18next';

import { isPendingOwnBook, type CatalogBook } from '@/domain/catalog';
import { NoticeBanner } from '@/ui/NoticeBanner';

export interface PendingNoticeProps {
  book: CatalogBook | null;
  /** The signed-in Reader. */
  userId: string | null;
}

/**
 * Aviso en línea of a Libro the Reader created by hand (Historia 2.9, EXPERIENCE.md § Libro
 * comunitario Pendiente): still waiting to be reviewed, «Solo tú ves este Libro hasta que lo
 * revisemos.»; another Reader's Libro with its ISBN is being reviewed, «Otro Lector ya creó este
 * Libro…»; refused by the Catálogo, «No pudimos guardar este Libro en el Catálogo…». Nothing for
 * any other Libro.
 */
export function PendingNotice({ book, userId }: PendingNoticeProps) {
  const { t } = useTranslation();
  if (!book) return null;
  if (book.submitState === 'in_review') return <NoticeBanner icon text={t('ficha.inReview')} />;
  if (book.submitState === 'rejected') return <NoticeBanner icon tone="error" text={t('ficha.submitRejected')} />;
  if (!isPendingOwnBook(book, userId)) return null;
  return <NoticeBanner icon text={t('ficha.pendingReview')} />;
}
