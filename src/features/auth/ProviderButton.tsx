import { Pressable, StyleSheet } from 'react-native';

import { Text } from '@/ui/Text';
import { focusStyles, type Colors, type FocusableState } from '@/ui/theme';
import { rounded, spacing } from '@/ui/tokens';

export type SignInColors = Colors;

export interface ProviderButtonProps {
  label: string;
  hint: string;
  loadingLabel: string;
  loading: boolean;
  disabled: boolean;
  colors: SignInColors;
  onPress: () => void;
}

/**
 * "Continuar con …" button of the sign-in screen (Google everywhere, Apple on Android and web):
 * the same size and prominence for both providers, an `ink` pill with `background` text (Apple's
 * own native button replaces it on iPhone).
 */
export function ProviderButton({
  label,
  hint,
  loadingLabel,
  loading,
  disabled,
  colors,
  onPress,
}: ProviderButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled, busy: loading }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed, focused }: FocusableState) => [
        styles.button,
        {
          backgroundColor: disabled ? colors.surfaceRaised : colors.ink,
          opacity: !disabled && pressed ? 0.85 : 1,
        },
        focused ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
      ]}
    >
      <Text variant="button" color={disabled ? 'inkSecondary' : 'background'} style={styles.text}>
        {loading ? loadingLabel : label}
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
  },
  text: { textAlign: 'center', flexShrink: 1 },
});
