import { Platform, StyleSheet, View } from 'react-native';

import { Text } from './Text';
import { useTheme } from './theme';

export interface WordmarkProps {
  /** Accessible name («Readi»), from i18n. */
  label: string;
}

/**
 * «Readi» in Literata 700 with the final «i» in `wordmark-i` (purple by day, lamp-yellow with a
 * glow by night). Not interactive: an image named «Readi» for screen readers. Capped at 150 %.
 */
export function Wordmark({ label }: WordmarkProps) {
  const { elevation } = useTheme();
  const glow = elevation.wordmarkGlow;
  const image =
    Platform.OS === 'web'
      ? { role: 'img' as const, 'aria-label': label }
      : { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel: label };
  return (
    <View {...image} style={styles.row}>
      <Text
        variant="wordmark"
        maxFontSizeMultiplier={1.5}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        {label.slice(0, -1)}
        <Text
          variant="wordmark"
          color="wordmarkI"
          maxFontSizeMultiplier={1.5}
          style={glow ? { textShadowColor: glow, textShadowRadius: 12, textShadowOffset: { width: 0, height: 0 } } : null}
        >
          {label.slice(-1)}
        </Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignSelf: 'flex-start' },
});
