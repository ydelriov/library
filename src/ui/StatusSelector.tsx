import { useId, useRef } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { READING_STATUSES, type ReadingStatus } from '@/domain/reading-status';

import { Icon } from './icons/Icon';
import { STATUS_COLORS } from './StatusChip';
import { Text } from './Text';
import { focusStyles, useColors, type FocusableState } from './theme';
import { rounded, spacing } from './tokens';

export interface StatusSelectorProps {
  /** Visible name of the group («Estado»), also its accessible name. */
  label: string;
  /** The name of each Estado («Quiero», «Tengo»…). */
  labels: Record<ReadingStatus, string>;
  /** The chosen Estado, or null when none is chosen yet. */
  value: ReadingStatus | null;
  onChange: (status: ReadingStatus) => void;
}

type Focusable = { focus?: () => void } | null;

const NEXT_KEYS = ['ArrowRight', 'ArrowDown'];
const PREVIOUS_KEYS = ['ArrowLeft', 'ArrowUp'];
const LAST = READING_STATUSES.length - 1;

/**
 * Selector de Estado of the Hoja de Resultado (`status-selector`, DESIGN.md § Components): the
 * five Chips de Estado of the Selector (`button` type, 48 high, the Estado's colors) as an
 * accessible radio group, in a row that wraps (one column from 150 % of the font size). The chosen
 * one has a check and a 2 px border of its own text color. On the web the arrows move the choice
 * (and the focus), Home and End go to the first and last, and only the chosen one is a Tab stop. Choosing does not save: «Guardar» does.
 */
export function StatusSelector({ label, labels, value, onChange }: StatusSelectorProps) {
  const colors = useColors();
  const column = useWindowDimensions().fontScale >= 1.5;
  const refs = useRef<Partial<Record<ReadingStatus, Focusable>>>({});
  const labelId = `status-selector-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
  // The Tab stop: the chosen Estado, or the first one when none is chosen.
  const tabStop = value ?? READING_STATUSES[0];

  const onKeyDown = (event: { key: string; preventDefault: () => void }) => {
    const index = READING_STATUSES.indexOf(tabStop);
    let target: number;
    if (NEXT_KEYS.includes(event.key)) target = (index + 1) % READING_STATUSES.length;
    else if (PREVIOUS_KEYS.includes(event.key)) target = (index + LAST) % READING_STATUSES.length;
    else if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = LAST;
    else return;
    event.preventDefault();
    const next = READING_STATUSES[target];
    onChange(next);
    refs.current[next]?.focus?.();
  };

  // react-native-web forwards keydown from the focused radio to the group.
  const webKeys = (Platform.OS === 'web' ? { onKeyDown } : {}) as object;

  return (
    <View style={styles.container}>
      {/* Named once: on the web the group points at this visible label; on the phone the group
          carries the name and the label is hidden from the screen reader. */}
      <Text
        variant="meta-strong"
        {...(Platform.OS === 'web'
          ? { id: labelId }
          : { accessibilityElementsHidden: true, importantForAccessibility: 'no' as const })}
      >
        {label}
      </Text>
      <View
        role="radiogroup"
        accessibilityRole="radiogroup"
        {...(Platform.OS === 'web' ? { 'aria-labelledby': labelId } : { accessibilityLabel: label })}
        {...webKeys}
        style={[styles.group, column ? styles.column : null]}
      >
        {READING_STATUSES.map((status) => {
          const checked = status === value;
          const tokens = STATUS_COLORS[status];
          const text = colors[tokens.text];
          return (
            <Pressable
              key={status}
              ref={(node) => {
                refs.current[status] = node as Focusable;
              }}
              role="radio"
              accessibilityRole="radio"
              accessibilityLabel={labels[status]}
              accessibilityState={{ checked }}
              aria-checked={checked}
              focusable={Platform.OS === 'web' ? status === tabStop : undefined}
              onPress={() => onChange(status)}
              style={({ pressed, focused }: FocusableState) => [
                styles.option,
                {
                  backgroundColor: colors[tokens.background],
                  borderColor: checked ? text : 'transparent',
                  opacity: pressed ? 0.85 : 1,
                },
                column ? styles.optionColumn : null,
                focused ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
              ]}
            >
              {checked ? <Icon name="check" color={text} size={18} /> : null}
              <Text variant="button" color={tokens.text}>
                {labels[status]}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing['2'] },
  group: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing['2'] },
  column: { flexDirection: 'column' },
  option: {
    minHeight: spacing['target-min'],
    borderRadius: rounded.full,
    borderWidth: 2,
    paddingHorizontal: spacing['4'],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing['1'],
  },
  optionColumn: { alignSelf: 'stretch' },
});

