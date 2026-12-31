import { StyleSheet, View } from 'react-native';

import type { ReadingStatus } from '@/domain/reading-status';

import { Text } from './Text';
import { useColors } from './theme';
import type { Colors } from './tokens';
import { rounded, spacing } from './tokens';

/** Text and background tokens of each Estado (DESIGN.md § Colors, Estados). */
export const STATUS_COLORS: Record<ReadingStatus, { text: keyof Colors; background: keyof Colors }> = {
  want: { text: 'estadoQuiero', background: 'estadoQuieroBg' },
  own: { text: 'estadoTengo', background: 'estadoTengoBg' },
  reading: { text: 'estadoLeyendo', background: 'estadoLeyendoBg' },
  read: { text: 'estadoLeido', background: 'estadoLeidoBg' },
  abandoned: { text: 'estadoAbandonado', background: 'estadoAbandonadoBg' },
};

export interface StatusChipProps {
  status: ReadingStatus;
  /** The Estado's name («Tengo»): always shown, never color alone. */
  label: string;
}

/**
 * Chip de Estado (`chip-estado`, DESIGN.md § Components): pill with the Estado's text and
 * background colors and its name in `chip` type. Read-only (filas y tarjetas).
 */
export function StatusChip({ status, label }: StatusChipProps) {
  const colors = useColors();
  const tokens = STATUS_COLORS[status];
  return (
    <View style={[styles.chip, { backgroundColor: colors[tokens.background] }]}>
      <Text variant="chip" color={tokens.text}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignSelf: 'flex-start',
    borderRadius: rounded.full,
    paddingHorizontal: spacing['3'],
    paddingVertical: spacing['1'],
  },
});
