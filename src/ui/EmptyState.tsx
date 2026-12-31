import { StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { headingProps } from './accessibility';
import { Button } from './Button';
import { useWideLayout } from './layout';
import { Text } from './Text';
import { useTheme } from './theme';
import { rounded, spacing } from './tokens';

export interface EmptyStateProps {
  /** One sentence that says what is going on (Literata 24). */
  title: string;
  body?: string;
  /** Heading level of the title inside its screen. Default 2. */
  level?: 2 | 3;
  /** The action that solves it (Botón primario). */
  action?: { label: string; hint?: string; onPress: () => void };
  /** A second way (Botón secundario under the action), e.g. «Escanear código ISBN» on the phone. */
  secondaryAction?: { label: string; hint?: string; onPress: () => void };
}

/**
 * Estado vacío (DESIGN.md / EXPERIENCE.md): a minimal book outline with a dashed `accent` stroke in
 * a soft halo (the lamp halo by night), a headline, a short text and one primary action.
 */
export function EmptyState({ title, body, level = 2, action, secondaryAction }: EmptyStateProps) {
  const { colors, elevation, dark } = useTheme();
  // From 1024 px the side rail already shows the yellow Agregar: one primary button per screen.
  const wide = useWideLayout();
  return (
    <View style={styles.container}>
      <View
        style={[
          styles.halo,
          { backgroundColor: dark ? colors.surfaceRaised : colors.accentTint },
          elevation.coverHalo ? { boxShadow: elevation.coverHalo } : null,
        ]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        <Svg width={56} height={72} viewBox="0 0 56 72">
          <Rect
            x="6"
            y="4"
            width="44"
            height="64"
            rx="8"
            fill="none"
            stroke={colors.accent}
            strokeWidth={2.2}
            strokeDasharray="6 5"
          />
          <Path d="M17 4v64" stroke={colors.accent} strokeWidth={2.2} strokeDasharray="6 5" />
        </Svg>
      </View>
      <Text variant="headline" style={styles.center} {...headingProps(level)}>
        {title}
      </Text>
      {body ? (
        <Text variant="body" color="inkSecondary" style={styles.center}>
          {body}
        </Text>
      ) : null}
      {action ? (
        <Button
          label={action.label}
          hint={action.hint}
          variant={wide ? 'secondary' : 'primary'}
          align={wide ? 'start' : 'stretch'}
          onPress={action.onPress}
          style={wide ? styles.actionWide : styles.action}
        />
      ) : null}
      {secondaryAction ? (
        <Button
          label={secondaryAction.label}
          hint={secondaryAction.hint}
          variant="secondary"
          align={wide ? 'start' : 'stretch'}
          onPress={secondaryAction.onPress}
          style={wide ? styles.actionWide : styles.action}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', gap: spacing['4'], paddingVertical: spacing['7'] },
  halo: {
    width: 120,
    height: 120,
    borderRadius: rounded.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing['2'],
  },
  center: { textAlign: 'center' },
  action: { alignSelf: 'stretch' },
  actionWide: { alignSelf: 'center' },
});
