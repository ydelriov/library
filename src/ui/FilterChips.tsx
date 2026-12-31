import { useEffect, useId, useRef, useState, type ComponentRef } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';

import { visuallyHidden } from './accessibility';
import { Icon } from './icons/Icon';
import { Text } from './Text';
import { focusStyles, useColors, type FocusableState } from './theme';
import { rounded, spacing } from './tokens';

export interface FilterChipOption<T extends string> {
  value: T;
  /** Visible name («Quiero»). */
  label: string;
  /** Shown after the name, in the same color. */
  count: number;
  /** Name for screen readers, with the count in words («Quiero, 14 Libros»). */
  accessibilityLabel: string;
}

export interface FilterChipsProps<T extends string> {
  /** Accessible name of the group («Filtrar por Estado»). */
  label: string;
  options: readonly FilterChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** What a chip shows, said after the Reader picks it («14 Libros en Quiero»). */
  result: (value: T) => string;
  /**
   * A new non-null key asks to bring the Reader back to the chips (e.g. the row they acted on left
   * the list): the chosen chip takes the focus on the web, and the result is said on the phone.
   * `onFocusRequestHandled` is called once done.
   */
  focusRequest?: string | null;
  onFocusRequestHandled?: () => void;
}

type Focusable = { focus?: () => void } | null;

const NEXT_KEYS = ['ArrowRight', 'ArrowDown'];
const PREVIOUS_KEYS = ['ArrowLeft', 'ArrowUp'];

/** From this font scale the chips wrap onto several lines instead of scrolling (EXPERIENCE.md). */
const WRAP_SCALE = 1.3;

/**
 * Chips de filtro (`chip-filtro`, DESIGN.md / EXPERIENCE.md § Chip de filtro): a single-choice radio
 * group. Each chip is a 36 high pill (48 touch area) in `surface` with a 1.5 px `field-border`
 * border and `ink-secondary` text with its count; the chosen one has `accent-tint`, `accent` text, a
 * 1.5 px `accent` border and a check. In one scrolling row up to 130 % of the font size, wrapping
 * onto several lines from there. On the web the arrows move the choice (and the focus, which brings
 * the chip into view), Home and End go to the first and last, and only the chosen chip is a Tab
 * stop. After the Reader picks a chip its result is announced politely.
 */
export function FilterChips<T extends string>({
  label,
  options,
  value,
  onChange,
  result,
  focusRequest = null,
  onFocusRequestHandled,
}: FilterChipsProps<T>) {
  const colors = useColors();
  const wrap = useWindowDimensions().fontScale >= WRAP_SCALE;
  const refs = useRef<Partial<Record<string, Focusable>>>({});
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrolledToChosen = useRef(false);
  // Keyed, so the same sentence twice in a row is said twice (a new node in the live region).
  const [announced, setAnnounced] = useState<{ text: string; key: number }>({ text: '', key: 0 });
  const liveId = `filter-result-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;

  // Back to the chips when asked (the chosen one on the web; its result said on the phone).
  useEffect(() => {
    if (focusRequest === null) return;
    if (Platform.OS === 'web') refs.current[value]?.focus?.();
    else AccessibilityInfo.announceForAccessibility(result(value));
    onFocusRequestHandled?.();
    // Only a new request acts; `value` and `result` are read as they are then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest]);

  if (options.length === 0) return null;

  const choose = (next: T) => {
    if (next !== value) onChange(next);
    const text = result(next);
    if (Platform.OS === 'web') setAnnounced((before) => ({ text, key: before.key + 1 }));
    else AccessibilityInfo.announceForAccessibility(text);
  };

  const onKeyDown = (event: { key: string; preventDefault: () => void }) => {
    const index = Math.max(0, options.findIndex((option) => option.value === value));
    const last = options.length - 1;
    let target: number;
    if (NEXT_KEYS.includes(event.key)) target = index === last ? 0 : index + 1;
    else if (PREVIOUS_KEYS.includes(event.key)) target = index === 0 ? last : index - 1;
    else if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = last;
    else return;
    event.preventDefault();
    const next = options[target].value;
    choose(next);
    refs.current[next]?.focus?.();
  };

  // react-native-web forwards keydown from the focused radio to the group.
  const webKeys = (Platform.OS === 'web' ? { onKeyDown } : {}) as object;

  const chips = options.map((option) => {
    const checked = option.value === value;
    const tone = checked ? 'accent' : 'inkSecondary';
    return (
      <Pressable
        key={option.value}
        ref={(node) => {
          refs.current[option.value] = node as Focusable;
        }}
        role="radio"
        accessibilityRole="radio"
        accessibilityLabel={option.accessibilityLabel}
        accessibilityState={{ checked }}
        aria-checked={checked}
        // Only the chosen chip is a Tab stop on the web (Pressable ignores `focusable` there).
        {...(Platform.OS === 'web' ? { tabIndex: checked ? (0 as const) : (-1 as const) } : {})}
        hitSlop={{ top: 6, bottom: 6 }}
        // On first layout the chosen chip (e.g. a remembered one far right) scrolls into view.
        onLayout={
          checked && !wrap
            ? (event) => {
                if (scrolledToChosen.current) return;
                scrolledToChosen.current = true;
                const x = event.nativeEvent.layout.x - spacing['4'];
                scrollRef.current?.scrollTo?.({ x: Math.max(0, x), animated: false });
              }
            : undefined
        }
        onPress={() => choose(option.value)}
        style={({ pressed, focused }: FocusableState) => [
          styles.chip,
          {
            backgroundColor: checked ? colors.accentTint : colors.surface,
            borderColor: checked ? colors.accent : colors.fieldBorder,
            opacity: pressed ? 0.85 : 1,
          },
          focused ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
        ]}
      >
        {checked ? <Icon name="check" color={colors.accent} size={16} /> : null}
        <Text variant="chip" color={tone}>
          {`${option.label} ${option.count}`}
        </Text>
      </Pressable>
    );
  });

  const group = {
    role: 'radiogroup',
    accessibilityRole: 'radiogroup',
    accessibilityLabel: label,
    'aria-label': label,
  } as const;

  return (
    <View>
      {wrap ? (
        <View {...group} {...webKeys} style={[styles.row, styles.wrap]}>
          {chips}
        </View>
      ) : (
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
        >
          <View {...group} {...webKeys} style={styles.row}>
            {chips}
          </View>
        </ScrollView>
      )}
      {/* Web: the result is said here after a pick (the phone uses the screen reader's announcement). */}
      {Platform.OS === 'web' ? (
        <View nativeID={liveId} role="status" aria-live="polite" style={visuallyHidden}>
          {announced.text ? <Text key={announced.key}>{announced.text}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Room for the 48 touch areas and the focus ring around the 36 high chips.
  scroll: { paddingVertical: spacing['2'], paddingHorizontal: spacing['1'] },
  row: { flexDirection: 'row', columnGap: spacing['2'], alignItems: 'center' },
  wrap: { flexWrap: 'wrap', rowGap: spacing['3'], paddingVertical: spacing['2'] },
  chip: {
    minHeight: 36,
    borderRadius: rounded.full,
    borderWidth: 1.5,
    paddingHorizontal: spacing['3'],
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['1'],
  },
});
