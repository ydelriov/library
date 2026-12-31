import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Text } from './Text';
import { useColors } from './theme';
import { spacing } from './tokens';

export interface LoadingIndicatorProps {
  /** What is on its way («Cargando el Libro…»), said politely to screen readers. */
  label: string;
}

/** Something remote on its way: the spinner with its text, as the Biblioteca's «Trayendo…». */
export function LoadingIndicator({ label }: LoadingIndicatorProps) {
  const colors = useColors();
  return (
    <View role="status" aria-live="polite" style={styles.row}>
      <ActivityIndicator color={colors.accent} />
      <Text variant="body" color="inkSecondary">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing['3'], paddingVertical: spacing['4'] },
});
