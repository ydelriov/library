import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { setWebAriaDisabled } from '@/ui/accessibility';
import { Icon } from '@/ui/icons/Icon';
import { Text } from '@/ui/Text';
import { focusStyles, useColors, type FocusableState } from '@/ui/theme';
import { rounded, spacing } from '@/ui/tokens';

export interface LoanRowProps {
  /** What it shows: «Prestado · No» or «Prestado a Ana desde el 3 de enero». */
  text: string;
  /** Its name for screen readers: «Prestado: no» or «Prestado a Ana desde el 3 de enero». */
  label: string;
  /** What pressing it does («Abre la hoja Prestado»), said on the phone. */
  hint: string;
  onPress: () => void;
  /** Online only without connection: announced as disabled, pointing at its reason; does nothing. */
  disabled?: boolean;
  /** Web id of the reason. */
  describedBy?: string;
}

/**
 * Fila Prestado (`prestado-row`, EXPERIENCE.md § Ficha del libro, block 4): a button under the Chip
 * de Estado, `surface` with a border and 24 corners, its text and a chevron; it opens the Hoja
 * «Prestado». At least 48 high; the text wraps (never cut) with large type.
 */
export function LoanRow({ text, label, hint, onPress, disabled = false, describedBy }: LoanRowProps) {
  const colors = useColors();
  return (
    <Pressable
      testID="prestado-row"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={disabled ? { disabled } : undefined}
      aria-haspopup="dialog"
      // The phone announces it disabled; the web marks it `aria-disabled` and keeps it a Tab stop.
      disabled={Platform.OS === 'web' ? undefined : disabled}
      ref={(node) => setWebAriaDisabled(node, disabled)}
      aria-describedby={disabled ? describedBy : undefined}
      onPress={() => {
        if (!disabled) onPress();
      }}
      style={({ pressed, focused }: FocusableState) => [
        styles.row,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed && !disabled ? 0.85 : 1 },
        focused ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
      ]}
    >
      <View style={styles.text}>
        <Text variant="body" color={disabled ? 'inkSecondary' : 'ink'}>
          {text}
        </Text>
      </View>
      <Icon name="chevron" color={colors.inkSecondary} size={16} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: spacing['target-min'],
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['2'],
    borderWidth: 1,
    borderRadius: rounded.card,
    paddingHorizontal: spacing['4'],
    paddingVertical: spacing['2'],
  },
  text: { flex: 1, minWidth: 0 },
});
