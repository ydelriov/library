import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon, type IconName } from './icons/Icon';
import { Text } from './Text';
import { focusStyles, useTheme, type FocusableState } from './theme';
import { rounded, spacing } from './tokens';

export interface ButtonProps {
  label: string;
  hint?: string;
  /** Shown instead of the label while `loading` (the button keeps its width; no loose spinner). */
  loadingLabel?: string;
  loading?: boolean;
  disabled?: boolean;
  /**
   * `primary` (yellow, one per screen), `secondary` (lavender tint) or `destructive` (irreversible
   * actions in a confirmation: `error` text and a 2 px `error` border on `surface-lifted`, never an
   * `error` fill). Default `primary`.
   */
  variant?: 'primary' | 'secondary' | 'destructive';
  /** Duotone icon before the label (e.g. «+» of Agregar in the side rail). */
  icon?: IconName;
  /** Full width (`stretch`, default for primary) or as wide as its content (`start`). */
  align?: 'stretch' | 'start';
  style?: StyleProp<ViewStyle>;
  /** Web id of the text that says why the button is disabled (`aria-describedby`). */
  describedBy?: string;
  onPress: () => void;
}

/**
 * Botón primario / secundario (DESIGN.md § Components): pill, at least 48 high, Nunito 16/700. The
 * primary is a yellow fill with dark text (never yellow text) and a lamp glow by night.
 */
export function Button({
  label,
  hint,
  loadingLabel,
  loading = false,
  disabled = false,
  variant = 'primary',
  icon,
  align,
  style,
  describedBy,
  onPress,
}: ButtonProps) {
  const { colors, elevation } = useTheme();
  const inactive = disabled || loading;
  const primary = variant === 'primary';
  const destructive = variant === 'destructive';
  const background = disabled
    ? colors.surfaceRaised
    : primary
      ? colors.primary
      : destructive
        ? colors.surfaceLifted
        : colors.accentTint;
  const foreground = disabled ? 'inkSecondary' : primary ? 'onPrimary' : destructive ? 'error' : 'accent';
  const glow = primary && !disabled ? elevation.primaryGlow : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      aria-describedby={describedBy}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed, focused }: FocusableState) => [
        styles.button,
        (align ?? (primary ? 'stretch' : 'start')) === 'start' ? styles.start : null,
        { backgroundColor: background, opacity: !inactive && pressed ? 0.85 : 1 },
        // Destructive: `error` text with a 2 px `error` border, so it never reads as disabled.
        destructive && !disabled ? { borderWidth: 2, borderColor: colors.error } : null,
        glow ? { boxShadow: glow } : null,
        focused ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
        style,
      ]}
    >
      {icon ? (
        <View style={styles.icon}>
          <Icon name={icon} color={colors[foreground]} size={20} />
        </View>
      ) : null}
      <Text variant="button" color={foreground} style={styles.label}>
        {loading && loadingLabel ? loadingLabel : label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: spacing['target-min'],
    borderRadius: rounded.full,
    paddingHorizontal: spacing['5'],
    paddingVertical: spacing['3'],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing['2'],
  },
  start: { alignSelf: 'flex-start' },
  icon: { marginLeft: -spacing['1'] },
  // Large text wraps and the button grows in height; it is never truncated.
  label: { textAlign: 'center', flexShrink: 1 },
});
