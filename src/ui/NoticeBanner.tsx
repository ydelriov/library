import { StyleSheet, View } from 'react-native';

import { Text } from './Text';
import { useColors } from './theme';
import type { Colors } from './tokens';
import { rounded, spacing } from './tokens';

export interface NoticeBannerProps {
  text: string;
  /** Text color: `ink` or a status color (`error`, `warning`, `success`). Default `ink`. */
  tone?: keyof Pick<Colors, 'ink' | 'error' | 'warning' | 'success'>;
}

/** Aviso en línea (DESIGN.md): `surface-raised` block with 24 corners, announced politely. */
export function NoticeBanner({ text, tone = 'ink' }: NoticeBannerProps) {
  const colors = useColors();
  return (
    <View style={[styles.banner, { backgroundColor: colors.surfaceRaised }]}>
      <Text
        variant="body-sm"
        color={tone}
        role="status"
        aria-live="polite"
        accessibilityLiveRegion="polite"
      >
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { borderRadius: rounded.card, padding: spacing['4'] },
});
