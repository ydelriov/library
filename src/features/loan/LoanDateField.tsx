import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from 'react-native';

import { localDate } from '@/domain/loan';
import { Icon } from '@/ui/icons/Icon';
import { Text } from '@/ui/Text';
import { focusStyles, useColors, type FocusableState } from '@/ui/theme';
import { components, rounded, spacing } from '@/ui/tokens';

export interface LoanDateFieldProps {
  /** Visible label («Desde»), also the field's name. */
  label: string;
  /** What touching it does («Elige el día en que lo prestaste»), said on the phone. */
  hint: string;
  /** The chosen day, `YYYY-MM-DD`. */
  value: string;
  /** The same day as the Reader reads it («31 de diciembre»). */
  valueText: string;
  /** The last day that can be chosen (today), `YYYY-MM-DD`. */
  max: string;
  onChange: (value: string) => void;
  /** Error under the field (never color alone). */
  error?: string | null;
  /** Base for the web ids (unused on the phone). */
  id: string;
}

/** A `YYYY-MM-DD` day as a local Date at noon (no time zone moves it to another day). */
function toDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

/**
 * «Desde» of the Hoja «Prestado» on iPhone and Android: the system's date picker (EXPERIENCE.md:
 * native selectors), never after today. iPhone shows the compact picker in place; Android a field
 * with the date that opens the system's dialog.
 */
export function LoanDateField({ label, hint, value, valueText, max, onChange, error }: LoanDateFieldProps) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  // The picker may answer without a date (a dismissed dialog on some versions): nothing changes.
  const pick = (date: unknown) => {
    if (date instanceof Date && !Number.isNaN(date.getTime())) onChange(localDate(date));
  };
  // iPhone: VoiceOver has no live region; the error is said when it appears (Android uses the
  // live region below).
  useEffect(() => {
    if (error && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(error);
  }, [error]);
  return (
    <View style={styles.container}>
      <Text variant="meta" weight="600">
        {label}
      </Text>
      {Platform.OS === 'ios' ? (
        // One element for VoiceOver, named by «Desde» and the date; activating it opens the system's
        // compact picker (at its center).
        <View
          accessible
          accessibilityLabel={`${label}: ${valueText}`}
          accessibilityHint={hint}
          style={styles.ios}
        >
          <DateTimePicker
            value={toDate(value)}
            mode="date"
            maximumDate={toDate(max)}
            locale="es_CO"
            accentColor={colors.accent}
            onValueChange={(_event, date) => pick(date)}
          />
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${valueText}`}
          accessibilityHint={hint}
          onPress={() => setOpen(true)}
          style={({ pressed, focused }: FocusableState) => [
            styles.field,
            {
              backgroundColor: colors.surface,
              borderColor: error ? colors.error : colors.fieldBorder,
              opacity: pressed ? 0.85 : 1,
            },
            focused ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
          ]}
        >
          <Text variant="body" style={styles.grow}>
            {valueText}
          </Text>
          <Icon name="chevron" color={colors.inkSecondary} size={16} />
        </Pressable>
      )}
      {open && Platform.OS !== 'ios' ? (
        <DateTimePicker
          value={toDate(value)}
          mode="date"
          presentation="dialog"
          maximumDate={toDate(max)}
          locale="es_CO"
          accentColor={colors.accent}
          onValueChange={(_event, date) => {
            setOpen(false);
            pick(date);
          }}
          onDismiss={() => setOpen(false)}
        />
      ) : null}
      {error ? (
        <View style={styles.message}>
          <Icon name="alerta" color={colors.error} size={20} />
          <Text variant="meta" color="error" accessibilityLiveRegion="polite" style={styles.grow}>
            {error}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing['2'] },
  ios: { alignSelf: 'flex-start', minHeight: spacing['target-min'], justifyContent: 'center' },
  field: {
    minHeight: spacing['target-min'],
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['2'],
    borderWidth: components.textField.borderWidth,
    borderRadius: rounded.full,
    paddingHorizontal: components.textField.paddingX,
    paddingVertical: spacing['2'],
  },
  grow: { flex: 1, minWidth: 0 },
  message: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing['2'] },
});
