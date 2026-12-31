import { Platform, Pressable, StyleSheet } from 'react-native';

import { setWebAriaDisabled } from './accessibility';
import { Icon, type IconName } from './icons/Icon';
import { focusStyles, useColors, type FocusableState } from './theme';
import { components, rounded } from './tokens';

export interface IconButtonProps {
  icon: IconName;
  /** Names the action (and its object, if any): «Cerrar», «Agregar … a Quiero». Always required. */
  label: string;
  hint?: string;
  /**
   * Not usable now (e.g. online only without connection): stays focusable, announced as disabled
   * (`aria-disabled`) and drawn in `ink-secondary`; pressing it does nothing.
   */
  disabled?: boolean;
  /** Web id of the text that says why it is disabled (`aria-describedby`). */
  describedBy?: string;
  /** What it opens, said on the web (`aria-haspopup`): a menu or a dialog (Hoja). */
  hasPopup?: 'menu' | 'dialog';
  /** Whether what it opens is open now (`aria-expanded`; `expanded` on the phone). */
  expanded?: boolean;
  /** A toggle that is on now (the Escáner's Linterna): `selected` on the phone, `aria-pressed` on the web. */
  selected?: boolean;
  /** Web id of what it opens (`aria-controls`). */
  controls?: string;
  /** The button itself (e.g. to give it the focus back when its menu closes). */
  buttonRef?: (node: unknown) => void;
  onPress: () => void;
}

/** Botón de ícono (DESIGN.md): 48 circle in `accent-tint` with a 24 duotone icon in `accent`. */
export function IconButton({
  icon,
  label,
  hint,
  disabled = false,
  describedBy,
  hasPopup,
  expanded,
  controls,
  selected,
  buttonRef,
  onPress,
}: IconButtonProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={
        disabled || expanded !== undefined || selected !== undefined
          ? {
              ...(disabled ? { disabled } : {}),
              ...(expanded !== undefined ? { expanded } : {}),
              ...(selected !== undefined ? { selected } : {}),
            }
          : undefined
      }
      // The phone announces it disabled; the web marks it `aria-disabled` and keeps it a Tab stop.
      disabled={Platform.OS === 'web' ? undefined : disabled}
      ref={(node) => {
        setWebAriaDisabled(node, disabled);
        buttonRef?.(node);
      }}
      aria-describedby={describedBy}
      aria-haspopup={hasPopup}
      aria-expanded={expanded}
      aria-controls={controls}
      aria-pressed={selected}
      onPress={() => {
        if (!disabled) onPress();
      }}
      style={({ pressed, focused }: FocusableState) => [
        styles.button,
        { backgroundColor: disabled ? colors.surfaceRaised : colors.accentTint, opacity: pressed && !disabled ? 0.8 : 1 },
        focused ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
      ]}
    >
      <Icon
        name={icon}
        color={disabled ? colors.inkSecondary : colors.accent}
        size={components.iconButton.iconSize}
      />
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
