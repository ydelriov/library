import { Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';

import { Icon } from './icons/Icon';
import { Text } from './Text';
import { focusStyles, useColors, type FocusableState } from './theme';
import { rounded, spacing } from './tokens';

export interface NavRowProps {
  /** What the row is («Mis Listas», «Crear una Lista»). */
  title: string;
  /** A second line in `ink-secondary` (the names of the Listas), or null. */
  detail?: string | null;
  /** Its name for screen readers (default: the title and the detail). */
  accessibilityLabel?: string;
  /** What pressing it does, said on the phone. */
  hint?: string;
  /** Web address, so the row is a real link (a modified click opens a new tab). */
  href?: string;
  /** `link` (another screen) or `button` (opens a Hoja). Default: `link` with `href`, else `button`. */
  role?: 'link' | 'button';
  testID?: string;
  onPress: () => void;
}

/**
 * Fila agrupada (EXPERIENCE.md § Mis Listas): `surface` with a border and 24 corners, a title in
 * `body-strong`, an optional second line in `ink-secondary` and a chevron to the right; it opens
 * another screen. At least 48 high; the text wraps (never cut) with large type.
 */
export function NavRow({ title, detail, accessibilityLabel, hint, href, role, testID, onPress }: NavRowProps) {
  const colors = useColors();
  const label = accessibilityLabel ?? (detail ? `${title}: ${detail}` : title);
  return (
    <Pressable
      testID={testID}
      accessibilityRole={role ?? (href ? 'link' : 'button')}
      accessibilityLabel={label}
      accessibilityHint={hint}
      {...(href ? { href } : {})}
      onPress={(event: GestureResponderEvent) => {
        // A click with a modifier (new tab, new window) is left to the browser.
        const e = event as unknown as MouseEvent;
        if (href && (e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || (e.button != null && e.button !== 0))) return;
        e.preventDefault?.();
        onPress();
      }}
      style={({ pressed, focused }: FocusableState) => [
        styles.row,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
        focused ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
      ]}
    >
      <View style={styles.text}>
        <Text variant="body-strong">{title}</Text>
        {detail ? (
          <Text variant="body-sm" color="inkSecondary">
            {detail}
          </Text>
        ) : null}
      </View>
      <View style={styles.chevron}>
        <Icon name="chevron" color={colors.inkSecondary} size={16} />
      </View>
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
    paddingVertical: spacing['3'],
  },
  text: { flex: 1, minWidth: 0, gap: spacing['1'] },
  // The chevron points down in the icon set: turned, it points forward (to another screen).
  chevron: { transform: [{ rotate: '-90deg' }] },
});
