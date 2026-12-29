import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useColors } from './theme';

/** Scrollable screen with a readable centered column on wide screens (web, tablets). */
export function Screen({ children, centered = false }: { children: ReactNode; centered?: boolean }) {
  const colors = useColors();
  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={[styles.content, centered ? styles.centered : null]}>
        <View style={styles.column}>{children}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { flexGrow: 1, padding: 24 },
  centered: { justifyContent: 'center' },
  column: { width: '100%', maxWidth: 480, alignSelf: 'center', gap: 16 },
});
