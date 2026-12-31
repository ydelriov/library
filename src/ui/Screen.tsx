import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { useWideLayout } from './layout';
import { SKIP_TARGET_PROPS } from './navigation/SkipLink';
import { useColors } from './theme';
import { spacing } from './tokens';

export interface ScreenProps {
  children: ReactNode;
  /** Centers the content vertically (entry, short states). */
  centered?: boolean;
  /**
   * Column width on wide screens: `text` (forms and reading, ≤ 480) or `content` (the rest of the
   * screens, ≤ 560). Default `text`.
   */
  width?: 'text' | 'content';
  /** Inside the navigation (a tab): below 1024 px the bottom bar handles the bottom safe area. */
  inTabs?: boolean;
}

const ALL_EDGES: Edge[] = ['top', 'right', 'bottom', 'left'];
const TAB_EDGES: Edge[] = ['top', 'right', 'left'];

/** Scrollable screen on `background`, one centered column with the phone margin (20). */
export function Screen({ children, centered = false, width = 'text', inTabs = false }: ScreenProps) {
  const colors = useColors();
  // The bottom bar handles the bottom safe area; the side rail (from 1024 px) does not.
  const wide = useWideLayout();
  return (
    <SafeAreaView
      edges={inTabs && !wide ? TAB_EDGES : ALL_EDGES}
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <ScrollView contentContainerStyle={[styles.content, centered ? styles.centered : null]}>
        <View
          {...(inTabs ? SKIP_TARGET_PROPS : {})}
          style={[
            styles.column,
            { maxWidth: width === 'text' ? spacing['column-max'] : spacing['column-content-max'] },
          ]}
        >
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: {
    flexGrow: 1,
    paddingHorizontal: spacing['screen-margin'],
    paddingVertical: spacing['6'],
  },
  centered: { justifyContent: 'center' },
  column: { width: '100%', alignSelf: 'center', gap: spacing['4'] },
});
