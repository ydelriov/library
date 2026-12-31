import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { useReducedMotion } from '@/ui/accessibility';
import { useColors } from '@/ui/theme';
import { components, rounded, spacing } from '@/ui/tokens';

/**
 * Esqueleto (DESIGN.md): `surface-raised` blocks with the final shape (cover and lines), a slow
 * opacity pulse, still with reduced motion. Decorative: the loading state is said by the button.
 */
export function ResultSkeleton() {
  const colors = useColors();
  const reducedMotion = useReducedMotion();
  const [pulse] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reducedMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.55, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reducedMotion]);
  const block = { backgroundColor: colors.surfaceRaised };
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      testID="result-skeleton"
      style={[styles.card, { borderColor: colors.border, opacity: reducedMotion ? 1 : pulse }]}
    >
      <View style={[styles.cover, block]} />
      <View style={styles.lines}>
        <View style={[styles.line, styles.title, block]} />
        <View style={[styles.line, styles.short, block]} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: spacing['card-gap'],
    padding: spacing['card-padding'],
    borderRadius: rounded.card,
    borderWidth: 1,
  },
  cover: { ...components.cover.card, borderRadius: rounded.cover },
  lines: { flex: 1, gap: spacing['3'], paddingTop: spacing['1'] },
  line: { height: 16, borderRadius: rounded.card },
  title: { width: '85%', height: 22 },
  short: { width: '55%' },
});
