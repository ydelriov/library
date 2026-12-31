import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Text } from './Text';
import { useTheme } from './theme';
import { components, typography } from './tokens';

export interface WordmarkProps {
  /** Accessible name («Readi»), from i18n. */
  label: string;
}

const MAX_SCALE = 1.5;
const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', 'aria-hidden': true } as const;

/**
 * «Readi» in Literata 700 with the final «i» on a rounded yellow pill, like a highlighter
 * (`wordmark-pill` / `on-wordmark-pill`; by night the pill has the lamp glow). Not interactive: an
 * image named «Readi» for screen readers. Capped at 150 %.
 */
export function Wordmark({ label }: WordmarkProps) {
  const { colors, elevation } = useTheme();
  const { fontScale } = useWindowDimensions();
  const em = typography.wordmark.fontSize * Math.min(Math.max(fontScale || 1, 1), MAX_SCALE);
  const glow = elevation.wordmarkGlow;
  const image =
    Platform.OS === 'web'
      ? { role: 'img' as const, 'aria-label': label }
      : { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel: label };
  return (
    <View {...image} style={styles.row}>
      <Text variant="wordmark" maxFontSizeMultiplier={MAX_SCALE} {...hidden}>
        {label.slice(0, -1)}
      </Text>
      <View
        {...hidden}
        style={[
          {
            backgroundColor: colors.wordmarkPill,
            borderRadius: components.wordmark.pillRadius * em,
            paddingHorizontal: components.wordmark.pillPaddingX * em,
          },
          glow ? { boxShadow: glow } : null,
        ]}
      >
        <Text variant="wordmark" color="onWordmarkPill" maxFontSizeMultiplier={MAX_SCALE}>
          {label.slice(-1)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', alignSelf: 'flex-start' },
});
