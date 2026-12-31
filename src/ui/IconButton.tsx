import { Pressable, StyleSheet } from 'react-native';

import { Icon, type IconName } from './icons/Icon';
import { focusStyles, useColors, type FocusableState } from './theme';
import { components, rounded } from './tokens';

export interface IconButtonProps {
  icon: IconName;
  /** Names the action (and its object, if any): «Cerrar», «Agregar … a Quiero». Always required. */
  label: string;
  hint?: string;
  onPress: () => void;
}

/** Botón de ícono (DESIGN.md): 48 circle in `accent-tint` with a 24 duotone icon in `accent`. */
export function IconButton({ icon, label, hint, onPress }: IconButtonProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed, focused }: FocusableState) => [
        styles.button,
        { backgroundColor: colors.accentTint, opacity: pressed ? 0.8 : 1 },
        focused ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
      ]}
    >
      <Icon name={icon} color={colors.accent} size={components.iconButton.iconSize} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: components.iconButton.size,
    height: components.iconButton.size,
    borderRadius: rounded.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
