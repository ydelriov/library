import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { focusStyles, useColors, type FocusableState } from './theme';

export interface ButtonProps {
  label: string;
  hint?: string;
  /** Shown instead of the label while `loading`. */
  loadingLabel?: string;
  loading?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

/** Filled main action of a screen. */
export function Button({ label, hint, loadingLabel, loading = false, disabled = false, onPress }: ButtonProps) {
  const colors = useColors();
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed, focused }: FocusableState) => [
        styles.button,
        {
          backgroundColor: disabled ? colors.buttonDisabled : colors.button,
          opacity: !inactive && pressed ? 0.8 : 1,
        },
        focused ? [focusStyles.ring, { outlineColor: colors.focus }] : null,
      ]}
    >
      {loading ? <ActivityIndicator color={colors.buttonText} /> : null}
      <Text style={[styles.text, { color: colors.buttonText }]}>
        {loading && loadingLabel ? loadingLabel : label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  text: { fontSize: 17, fontWeight: '600' },
});
