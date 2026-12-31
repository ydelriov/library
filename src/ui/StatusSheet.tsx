import { useId, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { READING_STATUSES, type ReadingStatus } from '@/domain/reading-status';

import { setWebAriaDisabled } from './accessibility';
import { Icon } from './icons/Icon';
import { NoticeBanner } from './NoticeBanner';
import { Sheet } from './Sheet';
import { STATUS_COLORS } from './StatusChip';
import { Text } from './Text';
import { focusStyles, useColors, type FocusableState } from './theme';
import { rounded, spacing } from './tokens';

export interface StatusSheetProps {
  visible: boolean;
  /** The Hoja's title («Cambiar Estado»). */
  title: string;
  /** The Libro's title, under the Hoja's title (Literata, never below 17). */
  bookTitle: string;
  /** BCP 47 language of the Libro's title, or null. */
  language?: string | null;
  closeLabel: string;
  /** The name of each Estado. */
  labels: Record<ReadingStatus, string>;
  /** The Libro's Estado now (marked). */
  value: ReadingStatus;
  /** Called with the chosen Estado (the Hoja's owner saves and closes it). */
  onSelect: (status: ReadingStatus) => void;
  onClose: () => void;
  /**
   * Why nothing can be chosen now (online only, without connection): shown as an Aviso en línea and
   * the buttons are `aria-disabled`, pointing at it.
   */
  disabledReason?: string | null;
}

type Focusable = { focus?: () => void } | null;

const NEXT_KEYS = ['ArrowRight', 'ArrowDown'];
const PREVIOUS_KEYS = ['ArrowLeft', 'ArrowUp'];
const LAST = READING_STATUSES.length - 1;

/**
 * Hoja de Estado: the Selector de Estado inside a Hoja (`status-selector`, DESIGN.md / EXPERIENCE.md
 * § Selector de Estado). The five Estados are a list of buttons (not radios), the current one with
 * `aria-pressed` / selected, a check and a 2 px border of its own text color. The arrows move only
 * the focus (roving focus: one Tab stop, the current Estado); Enter, Space or a tap chooses, and the
 * owner saves and closes (no «Guardar», no help text). The buttons wrap in a row, one column from
 * 150 % of the font size.
 */
export function StatusSheet({
  visible,
  title,
  bookTitle,
  language = null,
  closeLabel,
  labels,
  value,
  onSelect,
  onClose,
  disabledReason = null,
}: StatusSheetProps) {
  const colors = useColors();
  const column = useWindowDimensions().fontScale >= 1.5;
  const refs = useRef<Partial<Record<ReadingStatus, Focusable>>>({});
  const [focusStop, setFocusStop] = useState<ReadingStatus>(value);
  // Each opening starts on the current Estado (adjusted while rendering, not in an effect).
  const [openedWith, setOpenedWith] = useState<ReadingStatus | null>(visible ? value : null);
  const opening = visible ? value : null;
  if (opening !== openedWith) {
    setOpenedWith(opening);
    if (opening) setFocusStop(opening);
  }
  const reasonId = `status-sheet-reason-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
  const disabled = Boolean(disabledReason);
  const lang =
    language === null ? {} : Platform.OS === 'web' ? { lang: language } : { accessibilityLanguage: language };

  const onKeyDown = (event: { key: string; preventDefault: () => void }) => {
    const index = READING_STATUSES.indexOf(focusStop);
    let target: number;
    if (NEXT_KEYS.includes(event.key)) target = (index + 1) % READING_STATUSES.length;
    else if (PREVIOUS_KEYS.includes(event.key)) target = (index + LAST) % READING_STATUSES.length;
    else if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = LAST;
    else return;
    event.preventDefault();
    const next = READING_STATUSES[target];
    setFocusStop(next);
    refs.current[next]?.focus?.();
  };

  const webKeys = (Platform.OS === 'web' ? { onKeyDown } : {}) as object;

  return (
    <Sheet visible={visible} title={title} closeLabel={closeLabel} onClose={onClose}>
      <Text variant="book-title-sm" {...lang}>
        {bookTitle}
      </Text>
      {disabledReason ? <NoticeBanner icon text={disabledReason} textId={reasonId} /> : null}
      <View role="group" aria-label={title} {...webKeys} style={[styles.group, column ? styles.column : null]}>
        {READING_STATUSES.map((status) => {
          const pressed = status === value;
          const tokens = STATUS_COLORS[status];
          const text = colors[tokens.text];
          return (
            <Pressable
              key={status}
              ref={(node) => {
                refs.current[status] = node as Focusable;
                setWebAriaDisabled(node, disabled);
              }}
              accessibilityRole="button"
              accessibilityLabel={labels[status]}
              accessibilityState={{ selected: pressed, disabled }}
              aria-pressed={pressed}
              // The phone announces them disabled; the web marks them `aria-disabled` and keeps the
              // Tab stop, so the reason is read.
              disabled={Platform.OS === 'web' ? undefined : disabled}
              aria-describedby={disabled ? reasonId : undefined}
              // Roving focus on the web: one Tab stop.
              {...(Platform.OS === 'web' ? { tabIndex: status === focusStop ? (0 as const) : (-1 as const) } : {})}
              onFocus={() => setFocusStop(status)}
              onPress={() => {
                if (!disabled) onSelect(status);
              }}
              style={({ pressed: down, focused }: FocusableState) => [
                styles.option,
                {
                  backgroundColor: colors[tokens.background],
                  borderColor: pressed ? text : 'transparent',
                  opacity: down && !disabled ? 0.85 : 1,
                },
                column ? styles.optionColumn : null,
                focused ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
              ]}
            >
              {pressed ? <Icon name="check" color={text} size={18} /> : null}
              <Text variant="button" color={tokens.text}>
                {labels[status]}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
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
