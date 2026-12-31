import { Platform, StyleSheet, View } from 'react-native';

import { Icon } from './icons/Icon';
import { Text } from './Text';
import { TextLink } from './TextLink';
import { useColors } from './theme';
import type { Colors } from './tokens';
import { rounded, spacing } from './tokens';

export interface NoticeBannerProps {
  text: string;
  /** Text color: `ink` or a status color (`error`, `warning`, `success`). Default `ink`. */
  tone?: keyof Pick<Colors, 'ink' | 'error' | 'warning' | 'success'>;
  /** Duotone notice icon before the text, in the text's color. */
  icon?: boolean;
  /**
   * Its action, as an Enlace («Reintentar»); `disabled` with `describedBy` (web id of the reason)
   * when it cannot work now.
   */
  action?: { label: string; hint?: string; onPress: () => void; disabled?: boolean; describedBy?: string };
  /** Id of the text, so a disabled button can point to it as its reason (`aria-describedby`). */
  textId?: string;
}

/**
 * Aviso en línea (DESIGN.md / EXPERIENCE.md): `surface-raised` block with 24 corners, optional icon
 * and action, announced politely where it appears.
 */
export function NoticeBanner({ text, tone = 'ink', icon = false, action, textId }: NoticeBannerProps) {
  const colors = useColors();
  return (
    <View style={[styles.banner, { backgroundColor: colors.surfaceRaised }]}>
      <View style={styles.row}>
        {icon ? (
          <View style={styles.icon}>
            <Icon name="alerta" color={colors[tone]} size={22} />
          </View>
        ) : null}
        <Text
          variant="body-sm"
          color={tone}
          role="status"
          aria-live="polite"
          accessibilityLiveRegion="polite"
          style={styles.text}
          {...(textId ? { nativeID: textId, ...(Platform.OS === 'web' ? { id: textId } : {}) } : {})}
        >
          {text}
        </Text>
      </View>
      {action ? (
        <View style={icon ? styles.actionIndent : null}>
          <TextLink
            role="button"
            label={action.label}
            hint={action.hint}
            disabled={action.disabled}
            describedBy={action.describedBy}
            onPress={action.onPress}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { borderRadius: rounded.card, padding: spacing['4'], gap: spacing['1'] },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing['3'] },
  icon: { paddingTop: 1 },
  text: { flex: 1 },
  actionIndent: { paddingLeft: 22 + spacing['3'] },
});
