import { useTranslation } from 'react-i18next';

import type { ReadingStatus } from '@/domain/reading-status';
import { StatusChipButton } from '@/ui/StatusChip';

export interface BookStatusBlockProps {
  status: ReadingStatus;
  /** The Estado's name («Leyendo»). */
  label: string;
  /** Opens the Hoja de Estado (the screen owns it: the same one as the Biblioteca's). */
  onPress: () => void;
  /** Online only without connection: announced as disabled, pointing at its reason. */
  disabled?: boolean;
  /** Web id of the reason. */
  describedBy?: string;
}

/**
 * The Ficha's Chip de Estado (EXPERIENCE.md § Ficha del libro, block 3): a button with a chevron
 * that opens the Selector de Estado, said «Estado: Leyendo. Cambiar Estado».
 */
export function BookStatusBlock({ status, label, onPress, disabled = false, describedBy }: BookStatusBlockProps) {
  const { t } = useTranslation();
  return (
    <StatusChipButton
      status={status}
      label={label}
      accessibilityLabel={t('ficha.statusButton', { status: label })}
      onPress={onPress}
      disabled={disabled}
      describedBy={disabled ? describedBy : undefined}
    />
  );
}
