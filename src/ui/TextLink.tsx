import { Pressable, StyleSheet, Text } from 'react-native';

import { focusStyles, useColors, type FocusableState } from './theme';

export interface TextLinkProps {
  label: string;
  hint?: string;
  /** `link` for navigation (another screen, an email); `button` for an action. */
  role?: 'link' | 'button';
  onPress: () => void;
}

/** Underlined text that navigates or acts, with a 44 pt touch target and a keyboard focus ring. */
export function TextLink({ label, hint, role = 'link', onPress }: TextLinkProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed, focused }: FocusableState) => [
        styles.target,
        { opacity: pressed ? 0.6 : 1 },
        focused ? [focusStyles.ring, { outlineColor: colors.focus }] : null,
      ]}
    >
      <Text style={[styles.text, { color: colors.link }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  text: { fontSize: 17, fontWeight: '600', textDecorationLine: 'underline' },
});
