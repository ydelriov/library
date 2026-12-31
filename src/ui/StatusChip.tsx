import { Platform, Pressable, StyleSheet, View } from 'react-native';

import type { ReadingStatus } from '@/domain/reading-status';

import { setWebAriaDisabled } from './accessibility';
import { Icon } from './icons/Icon';
import { Text } from './Text';
import { focusStyles, useColors, type FocusableState } from './theme';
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

export interface StatusChipButtonProps extends StatusChipProps {
  /** The button's whole name («Estado: Leyendo. Cambiar Estado»). */
  accessibilityLabel: string;
  onPress: () => void;
  /**
   * Not usable now (online only without connection): stays focusable, announced as disabled
   * (`aria-disabled`); pressing it does nothing.
   */
  disabled?: boolean;
  /** Web id of the text that says why it is disabled (`aria-describedby`). */
  describedBy?: string;
}

/**
 * Chip de Estado de la Ficha (`chip-estado-ficha`, DESIGN.md § Components): the same pill with a
 * 14 px chevron on the right, a button that opens the Selector de Estado. Its touch area is 48 high
 * around the drawing (`hitArea`).
 */
export function StatusChipButton({
  status,
  label,
  accessibilityLabel,
  onPress,
  disabled = false,
  describedBy,
}: StatusChipButtonProps) {
  const colors = useColors();
  const tokens = STATUS_COLORS[status];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={disabled ? { disabled } : undefined}
      aria-haspopup="dialog"
      // The phone announces it disabled; the web marks it `aria-disabled` and keeps it a Tab stop.
      disabled={Platform.OS === 'web' ? undefined : disabled}
      ref={(node) => setWebAriaDisabled(node, disabled)}
      aria-describedby={describedBy}
      onPress={() => {
        if (!disabled) onPress();
      }}
      style={({ pressed, focused }: FocusableState) => [
        styles.hitArea,
        { opacity: pressed && !disabled ? 0.85 : 1 },
        focused ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
      ]}
    >
      <View style={[styles.chip, styles.withChevron, { backgroundColor: colors[tokens.background] }]}>
        <Text variant="chip" color={tokens.text}>
          {label}
        </Text>
        <Icon name="chevron" color={colors[tokens.text]} size={14} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hitArea: {
    alignSelf: 'flex-start',
    minHeight: spacing['target-min'],
    justifyContent: 'center',
    borderRadius: rounded.full,
  },
  withChevron: { flexDirection: 'row', alignItems: 'center', gap: spacing['1'] },
  chip: {
    alignSelf: 'flex-start',
    borderRadius: rounded.full,
    paddingHorizontal: spacing['3'],
    paddingVertical: spacing['1'],
  },
});
