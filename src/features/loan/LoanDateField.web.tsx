import { createElement, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/ui/icons/Icon';
import { Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { components, rounded, spacing } from '@/ui/tokens';
import { fontStyle, useTypography } from '@/ui/typography';

import type { LoanDateFieldProps } from './LoanDateField';

export type { LoanDateFieldProps } from './LoanDateField';

/**
 * «Desde» of the Hoja «Prestado» on the web: the browser's date field (`<input type="date">`, its
 * own picker and keyboard entry), with `max` = today. Labelled by its visible label; the error is
 * tied to it (`aria-describedby`, `aria-invalid`).
 */
export function LoanDateField({ label, value, max, onChange, error, id }: LoanDateFieldProps) {
  const colors = useColors();
  const settings = useTypography();
  const [focused, setFocused] = useState(false);
  const labelId = `${id}-label`;
  const errorId = `${id}-error`;
  const font = StyleSheet.flatten(fontStyle('body', settings)) ?? {};
  return (
    <View style={styles.container}>
      <Text variant="meta" weight="600" nativeID={labelId}>
        {label}
      </Text>
      {createElement('input', {
        type: 'date',
        id,
        value,
        max,
        required: true,
        'aria-labelledby': labelId,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': error ? errorId : undefined,
        onChange: (event: { target: { value: string } }) => onChange(event.target.value),
        onFocus: () => setFocused(true),
        onBlur: () => setFocused(false),
        style: {
          ...font,
          // A raw DOM style: a unitless line height would be a multiplier there.
          lineHeight: typeof font.lineHeight === 'number' ? `${font.lineHeight}px` : undefined,
          color: colors.ink,
          backgroundColor: colors.surface,
          borderStyle: 'solid',
          borderWidth: components.textField.borderWidth,
          borderColor: error ? colors.error : colors.fieldBorder,
          borderRadius: rounded.full,
          minHeight: spacing['target-min'],
          paddingLeft: components.textField.paddingX,
          paddingRight: components.textField.paddingX,
          paddingTop: spacing['2'],
          paddingBottom: spacing['2'],
          boxSizing: 'border-box',
          maxWidth: '100%',
          colorScheme: 'light dark',
          outlineStyle: focused ? 'solid' : 'none',
          outlineWidth: focused ? components.focusRing.width : 0,
          outlineOffset: components.focusRing.offset,
          outlineColor: colors.focusRing,
        },
      })}
      {error ? (
        <View style={styles.message}>
          <Icon name="alerta" color={colors.error} size={20} />
          <Text variant="meta" color="error" nativeID={errorId} role="alert" style={styles.grow}>
            {error}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing['2'], alignItems: 'flex-start' },
  message: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing['2'] },
  grow: { flex: 1, minWidth: 0 },
});
