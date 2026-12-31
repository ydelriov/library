import { Platform, Pressable, StyleSheet, type GestureResponderEvent } from 'react-native';

import { visuallyHidden } from '../accessibility';
import { Text } from '../Text';
import { focusStyles, useColors, type FocusableState } from '../theme';
import { rounded, spacing } from '../tokens';

/** Marks a screen's content as the target of «Saltar al contenido» (web). */
export const SKIP_TARGET_PROPS: Record<string, unknown> =
  Platform.OS === 'web' ? { tabIndex: -1, dataSet: { skipTarget: 'content' } } : {};

/** Moves keyboard focus to the content of the visible screen (instead of following the `#` link). */
function focusContent(event: GestureResponderEvent) {
  event.preventDefault?.();
  const targets = Array.from(
    document.querySelectorAll<HTMLElement>('[data-skip-target="content"]'),
  ).filter((element) => element.offsetParent !== null || element.getClientRects().length > 0);
  targets[targets.length - 1]?.focus();
}

/**
 * Web only: «Saltar al contenido», the first control of the page, before the side rail. Hidden
 * until it has keyboard focus; Enter moves the focus to the screen's content.
 */
export function SkipLink({ label }: { label: string }) {
  const colors = useColors();
  if (Platform.OS !== 'web') return null;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      // A real link, so Enter activates it like any link on the page.
      {...{ href: '#contenido' }}
      onPress={focusContent}
      style={({ focused }: FocusableState) =>
        focused
          ? [
              styles.visible,
              { backgroundColor: colors.surfaceLifted },
              focusStyles.ring,
              { outlineColor: colors.focusRing },
            ]
          : visuallyHidden
      }
    >
      <Text variant="body-sm" color="accent" weight="700">
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  visible: {
    minHeight: spacing['target-min'],
    justifyContent: 'center',
    paddingHorizontal: spacing['4'],
    borderRadius: rounded.full,
  },
});
