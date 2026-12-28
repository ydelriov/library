import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

export const palette = {
  light: {
    background: '#FFFFFF',
    text: '#1A1A1A',
    muted: '#4A4A4A',
    button: '#1A1A1A',
    // `button` at 50% over the background: dims without fading the focus ring.
    buttonDisabled: '#8C8C8C',
    buttonText: '#FFFFFF',
    error: '#B3261E',
    focus: '#0B57D0',
  },
  dark: {
    background: '#121212',
    text: '#F2F2F2',
    muted: '#C7C7C7',
    button: '#F2F2F2',
    buttonDisabled: '#828282',
    buttonText: '#121212',
    error: '#F2B8B5',
    focus: '#A8C7FA',
  },
};

export type SignInColors = (typeof palette)['light'];

/** react-native-web also reports keyboard focus to Pressable styles (absent on native). */
export type FocusableState = { pressed: boolean; focused?: boolean };

export interface ProviderButtonProps {
  label: string;
  hint: string;
  loadingLabel: string;
  loading: boolean;
  disabled: boolean;
  colors: SignInColors;
  onPress: () => void;
}

/** "Continuar con …" button of the sign-in screen (Google everywhere, Apple on Android and web). */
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
          backgroundColor: disabled ? colors.buttonDisabled : colors.button,
          opacity: !disabled && pressed ? 0.8 : 1,
        },
        focused ? [styles.focusRing, { outlineColor: colors.focus }] : null,
      ]}
    >
      {loading ? <ActivityIndicator color={colors.buttonText} /> : null}
      <Text style={[styles.buttonText, { color: colors.buttonText }]}>
        {loading ? loadingLabel : label}
      </Text>
    </Pressable>
  );
}

export const providerStyles = StyleSheet.create({
  focusRing: { outlineStyle: 'solid', outlineWidth: 3, outlineOffset: 2 },
});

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
  buttonText: { fontSize: 17, fontWeight: '600' },
  focusRing: providerStyles.focusRing,
});
