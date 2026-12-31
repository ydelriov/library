import { useEffect, useId, useRef, type ComponentRef, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  Text as RNText,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { headingProps, useReducedMotion } from './accessibility';
import { IconButton } from './IconButton';
import { Text } from './Text';
import { useTheme } from './theme';
import { rounded, spacing } from './tokens';

export interface SheetProps {
  visible: boolean;
  /** The Hoja's title (heading level 2, and the dialog's accessible name). Focus goes to it on opening. */
  title: string;
  /** Accessible name of the «Cerrar» button («Cerrar»). */
  closeLabel: string;
  /** «Cerrar», Esc, Android's back, VoiceOver's escape gesture and a tap on the veil. */
  onClose: () => void;
  /** The title's type: `title` (default) or `book-title-sm` when the title is a Libro's (Menú «…»). */
  titleVariant?: 'title' | 'book-title-sm';
  /** BCP 47 language of the title, when it is a Libro's title. */
  titleLanguage?: string | null;
  children: ReactNode;
}

/**
 * Hoja (`sheet`, DESIGN.md / EXPERIENCE.md § Component Patterns): `surface-lifted` with 24 top
 * corners, handle, «Cerrar» icon button at the top right, Elevada over the decorative veil
 * (`scrim`). Modal for screen readers (`aria-modal` + `role="dialog"` on the web, named by its
 * title; `accessibilityViewIsModal` on iOS); on opening the focus goes to the title, and on the web
 * it is kept inside and goes back to where it was on closing. It closes with «Cerrar», Esc, Android's
 * back, VoiceOver's escape gesture and a tap on the veil. Up to 90 % of the screen high; the content
 * scrolls. With reduced motion it appears without animation.
 */
export function Sheet({
  visible,
  title,
  closeLabel,
  onClose,
  titleVariant = 'title',
  titleLanguage = null,
  children,
}: SheetProps) {
  const { colors, elevation } = useTheme();
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const titleRef = useRef<ComponentRef<typeof RNText>>(null);
  const titleId = `sheet-title-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;

  useEffect(() => {
    if (!visible) return;
    // After the Modal is on screen (its content mounts in the same commit, but the web portal and the
    // native view controller need a frame).
    const timer = setTimeout(() => {
      const node = titleRef.current as unknown as { focus?: () => void } | null;
      if (Platform.OS === 'web') {
        node?.focus?.();
        return;
      }
      if (titleRef.current) AccessibilityInfo.sendAccessibilityEvent(titleRef.current, 'focus');
    }, 50);
    return () => clearTimeout(timer);
  }, [visible]);

  const webDialog = (Platform.OS === 'web' ? { 'aria-labelledby': titleId } : {}) as object;
  const webTitle = (Platform.OS === 'web' ? { id: titleId, tabIndex: -1 } : {}) as object;
  const lang =
    titleLanguage === null
      ? {}
      : Platform.OS === 'web'
        ? { lang: titleLanguage }
        : { accessibilityLanguage: titleLanguage };

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reducedMotion ? 'none' : 'fade'}
      onRequestClose={onClose}
      statusBarTranslucent
      {...webDialog}
    >
      <View style={styles.root}>
        {/* The veil: decorative; tapping it closes like «Cerrar» (which screen readers use). */}
        <Pressable
          testID="sheet-scrim"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          aria-hidden
          tabIndex={-1}
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
        />
        <View
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surfaceLifted,
              boxShadow: elevation.lifted,
              maxHeight: height * 0.9,
              paddingBottom: spacing['5'] + insets.bottom,
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <View style={styles.header}>
            <Text ref={titleRef} variant={titleVariant} {...headingProps(2)} {...webTitle} {...lang} style={styles.title}>
              {title}
            </Text>
            <IconButton icon="cerrar" label={closeLabel} onPress={onClose} />
          </View>
          <ScrollView contentContainerStyle={styles.content}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    // EXPERIENCE.md § Responsive: Hojas at most `column-max` wide, centered.
    maxWidth: spacing['column-max'],
    borderTopLeftRadius: rounded.card,
    borderTopRightRadius: rounded.card,
    paddingTop: spacing['2'],
    paddingHorizontal: spacing['5'],
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: rounded.full, marginBottom: spacing['2'] },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing['3'] },
  title: { flex: 1, paddingTop: spacing['3'] },
  content: { gap: spacing['4'], paddingTop: spacing['3'] },
});
