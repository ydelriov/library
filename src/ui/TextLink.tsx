import { Pressable, StyleSheet } from 'react-native';

import { Text } from './Text';
import { focusStyles, useColors, type FocusableState } from './theme';
import { spacing } from './tokens';

export interface TextLinkProps {
  label: string;
  hint?: string;
  /** `link` for navigation (another screen, an email); `button` for an action. */
  role?: 'link' | 'button';
  /** Not usable now (e.g. a sign-in is running): announced as disabled and drawn in `ink-secondary`. */
  disabled?: boolean;
  /** Web id of the text that says why it is disabled (`aria-describedby`). */
  describedBy?: string;
  onPress: () => void;
}

/** Enlace (DESIGN.md): underlined `accent` text, 48 high touch target, keyboard focus ring. */
export function TextLink({ label, hint, role = 'link', disabled = false, describedBy, onPress }: TextLinkProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      aria-describedby={describedBy}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed, focused }: FocusableState) => [
        styles.target,
        { opacity: pressed ? 0.7 : 1 },
        focused ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
      ]}
    >
      <Text
        variant="body-sm"
        color={disabled ? 'inkSecondary' : 'accent'}
        weight="600"
        style={styles.text}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: {
    minHeight: spacing['target-min'],
    paddingVertical: spacing['2'],
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  text: { textDecorationLine: 'underline' },
});
