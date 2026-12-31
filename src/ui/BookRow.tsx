import { createContext, useContext, useEffect, useId, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import type { ReadingStatus } from '@/domain/reading-status';

import { useReducedMotion, visuallyHidden } from './accessibility';
import { Cover } from './Cover';
import { IconButton } from './IconButton';
import { StatusChip } from './StatusChip';
import { Text } from './Text';
import { focusStyles, useColors, type FocusableState } from './theme';
import { rounded, spacing } from './tokens';

/** «Cambiar Estado» of a Fila de libro. */
export interface BookRowAction {
  /** The action's name («Cambiar Estado»): revealed by the swipe and offered to screen readers. */
  label: string;
  /** The «…» button's name, with its object («Cambiar Estado de Delirio»). */
  buttonLabel: string;
  onPress: () => void;
  /** Not usable now (online only without connection): the action does nothing, said by `describedBy`. */
  disabled?: boolean;
  /** Web id of the text that says why it is disabled. */
  describedBy?: string;
  /** Why it is disabled, said to screen readers on the phone when the action is used. */
  disabledReason?: string;
}

export interface BookRowProps {
  title: string;
  /** Authors (and year) as one line («Piedad Bonnett · 2013»), or null. */
  meta: string | null;
  /** One more line under it, in `ink-secondary` («Prestado a Ana desde el 3 de enero»), or none. */
  note?: string | null;
  /** First author, for the cover. */
  author: string | null;
  coverUrl: string | null;
  /** BCP 47 language of the title, or null. */
  language: string | null;
  /** The Libro's Estado (Chip de Estado), or none (a search result not in the Biblioteca). */
  status?: ReadingStatus | null;
  statusLabel?: string;
  /** The whole row as one element for screen readers («Delirio, de Laura Restrepo, Estado: Tengo»). */
  accessibilityLabel?: string;
  /** «Cambiar Estado»: swipe on the phone, «…» on the web, an accessibility action for screen readers. */
  action?: BookRowAction;
  /** Opens the Ficha del libro: touching the row (not its «…»). */
  onPress?: () => void;
  /** Web address of the Ficha, so the row is a real link (a modified click opens a new tab). */
  href?: string;
  /** What touching the row does, said by screen readers on the phone («Abre la Ficha del libro»). */
  openHint?: string;
}

/** A swipe opens the action once it passes this share of its width (or with a quick fling). */
const OPEN_SHARE = 0.5;
const FLING_VELOCITY = 0.5;

/**
 * Fila de libro (`book-row`, DESIGN.md § Components): `surface` with a border and 24 corners,
 * padding 10/12, mini Portada, title in Literata (up to 3 lines; unlimited from 150 % of the font
 * size), authors · year, and the Chip de Estado on the right (under the authors from 150 %). It is
 * read as one element (`accessibilityLabel`). With an `action` («Cambiar Estado», EXPERIENCE.md §
 * Fila de libro): on the phone swiping left reveals it and screen readers find it among the row's
 * actions; on the web a «…» Botón de ícono at the right opens it. With `onPress` (Historia 2.8),
 * touching the row opens the Ficha: on the web the row's content is a link (`href`), the «…» stays
 * a button of its own; on the phone a tap opens it (or closes the row when it is swiped open) and
 * screen readers activate it.
 */
export function BookRow({
  title,
  meta,
  note,
  author,
  coverUrl,
  language,
  status,
  statusLabel,
  accessibilityLabel,
  action,
  onPress,
  href,
  openHint,
}: BookRowProps) {
  const colors = useColors();
  const large = useWindowDimensions().fontScale >= 1.5;
  const lang =
    language === null ? {} : Platform.OS === 'web' ? { lang: language } : { accessibilityLanguage: language };
  const web = Platform.OS === 'web';

  const content = (
    <>
      <Cover uri={coverUrl} title={title} author={author} size="mini" />
      <View style={[styles.body, large ? styles.stacked : null]}>
        <View style={[styles.text, large ? null : styles.grow]}>
          <Text variant="book-title-sm" numberOfLines={large ? undefined : 3} {...lang}>
            {title}
          </Text>
          {meta ? (
            <Text variant="meta" color="inkSecondary">
              {meta}
            </Text>
          ) : null}
          {note ? (
            <Text variant="meta" color="inkSecondary">
              {note}
            </Text>
          ) : null}
        </View>
        {status && statusLabel ? <StatusChip status={status} label={statusLabel} /> : null}
      </View>
    </>
  );

  if (web) {
    // The visible text is hidden from screen readers in favor of the whole label, said once.
    const inner = (
      <>
        {accessibilityLabel ? <Text style={visuallyHidden}>{accessibilityLabel}</Text> : null}
        <View style={styles.webContent} {...(accessibilityLabel ? { 'aria-hidden': true } : {})}>
          {content}
        </View>
      </>
    );
    return (
      <View role="listitem" style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {onPress ? (
          <Pressable
            // A link when it has an address; without one it is a button that opens the Ficha.
            accessibilityRole={href ? 'link' : 'button'}
            {...(href ? { href } : {})}
            onPress={(event: GestureResponderEvent) => {
              // A click with a modifier (new tab, new window) is left to the browser.
              const e = event as unknown as MouseEvent;
              if (href && (e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || (e.button != null && e.button !== 0))) {
                return;
              }
              e.preventDefault?.();
              onPress();
            }}
            style={({ focused }: FocusableState) => [
              styles.webLink,
              focused ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
            ]}
          >
            {inner}
          </Pressable>
        ) : (
          inner
        )}
        {action ? (
          <IconButton
            icon="mas"
            label={action.buttonLabel}
            disabled={action.disabled}
            describedBy={action.disabled ? action.describedBy : undefined}
            onPress={action.onPress}
          />
        ) : null}
      </View>
    );
  }

  return (
    <SwipeRow accessibilityLabel={accessibilityLabel} action={action} onPress={onPress} openHint={openHint}>
      {content}
    </SwipeRow>
  );
}

/** The rows of one list: only one is open at a time, and touching or scrolling elsewhere closes it. */
function createSwipeGroup() {
  const closers = new Map<string, () => void>();
  let openId: string | null = null;
  let touched: string | null = null;
  let startY: number | null = null;
  const closeAll = () => {
    if (openId === null) return;
    const close = closers.get(openId);
    openId = null;
    close?.();
  };
  return {
    register(id: string, close: () => void) {
      closers.set(id, close);
      return () => {
        closers.delete(id);
        if (openId === id) openId = null;
      };
    },
    opened(id: string) {
      if (openId !== null && openId !== id) closers.get(openId)?.();
      openId = id;
    },
    closed(id: string) {
      if (openId === id) openId = null;
    },
    /** A row's own touch (it comes before the list's). */
    touch(id: string) {
      touched = id;
    },
    closeAll,
    onTouchStart(event: GestureResponderEvent) {
      startY = event.nativeEvent.pageY;
      if (openId !== null && touched !== openId) closeAll();
      touched = null;
    },
    onTouchMove(event: GestureResponderEvent) {
      // The list scrolls: the open row closes.
      if (startY !== null && Math.abs(event.nativeEvent.pageY - startY) > 10) closeAll();
    },
    onTouchEnd() {
      startY = null;
    },
  };
}

type SwipeGroup = ReturnType<typeof createSwipeGroup>;

const SwipeGroupContext = createContext<SwipeGroup | null>(null);

export interface BookRowListProps {
  /** Accessible name of the list («Tus libros»). */
  label: string;
  /** When it changes (e.g. another Chip de filtro), any open row closes. */
  resetKey?: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}

/**
 * A list of Filas de libro (`role="list"`). On the phone only one row is open at a time; touching
 * another place of the list, scrolling it or a new `resetKey` closes the open one.
 */
export function BookRowList({ label, resetKey, style, children }: BookRowListProps) {
  const [group] = useState(createSwipeGroup);
  useEffect(() => {
    group.closeAll();
  }, [group, resetKey]);
  return (
    <SwipeGroupContext.Provider value={group}>
      <View
        role="list"
        aria-label={label}
        onTouchStart={group.onTouchStart}
        onTouchMove={group.onTouchMove}
        onTouchEnd={group.onTouchEnd}
        style={style}
      >
        {children}
      </View>
    </SwipeGroupContext.Provider>
  );
}

interface SwipeRowProps {
  accessibilityLabel?: string;
  action?: BookRowAction;
  onPress?: () => void;
  openHint?: string;
  children: ReactNode;
}

interface SwipeSettings {
  actionWidth: number;
  reducedMotion: boolean;
  enabled: boolean;
  /** Told when the row opens or closes (the list keeps one open). */
  notify?: (open: boolean) => void;
}

/**
 * The swipe of one row: its offset, a `snap` that opens or closes it, and the pan handlers (a
 * horizontal drag to the left; vertical drags stay with the list's scroll).
 */
function createSwipe(onOpenChange: (open: boolean) => void) {
  const offset = new Animated.Value(0);
  const settings: SwipeSettings & { open: boolean; x: number } = {
    actionWidth: 140,
    reducedMotion: false,
    enabled: false,
    open: false,
    x: 0,
  };
  const snap = (toOpen: boolean) => {
    const to = toOpen ? -settings.actionWidth : 0;
    const changed = settings.open !== toOpen;
    settings.open = toOpen;
    settings.x = to;
    onOpenChange(toOpen);
    if (changed) settings.notify?.(toOpen);
    if (settings.reducedMotion) offset.setValue(to);
    else Animated.timing(offset, { toValue: to, duration: 150, useNativeDriver: true }).start();
  };
  const position = (dx: number) => (settings.open ? -settings.actionWidth : 0) + dx;
  const { panHandlers } = PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) =>
      settings.enabled && Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
    onPanResponderMove: (_event, gesture) => {
      settings.x = Math.max(-settings.actionWidth, Math.min(0, position(gesture.dx)));
      offset.setValue(settings.x);
    },
    onPanResponderRelease: (_event, gesture) => {
      snap(position(gesture.dx) < -settings.actionWidth * OPEN_SHARE || gesture.vx < -FLING_VELOCITY);
    },
    onPanResponderTerminate: () => snap(settings.open),
    // The list may take the gesture back while this row is closed and has barely moved.
    onPanResponderTerminationRequest: () => !settings.open && settings.x > -4,
  });
  const update = (next: SwipeSettings) => Object.assign(settings, next);
  return { offset, snap, panHandlers, update };
}

/** The phone's row: one accessible element whose front slides left to reveal the action. */
function SwipeRow({ accessibilityLabel, action, onPress, openHint, children }: SwipeRowProps) {
  const colors = useColors();
  const reducedMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [actionWidth, setActionWidth] = useState(140);
  const [swipe] = useState(() => createSwipe(setOpen));
  const group = useContext(SwipeGroupContext);
  const id = useId();
  // The pan handlers are created once: they read the latest values given here after each render.
  useEffect(() => {
    swipe.update({
      actionWidth,
      reducedMotion,
      enabled: Boolean(action),
      notify: group ? (isOpen) => (isOpen ? group.opened(id) : group.closed(id)) : undefined,
    });
  });
  useEffect(() => group?.register(id, () => swipe.snap(false)), [group, id, swipe]);
  const { offset, snap } = swipe;

  // Without an action (it went away), the row closes.
  useEffect(() => {
    if (!action && open) snap(false);
  }, [action, open, snap]);

  const run = () => {
    snap(false);
    if (!action) return;
    // Disabled: screen readers hear why instead of nothing happening.
    if (action.disabled) {
      if (action.disabledReason) AccessibilityInfo.announceForAccessibility(action.disabledReason);
      return;
    }
    action.onPress();
  };

  // A tap (or a screen reader's activation) opens the Ficha; on a row swiped open it only closes it.
  const tap = () => {
    if (open) snap(false);
    else onPress?.();
  };

  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'changeStatus') run();
    else if (event.nativeEvent.actionName === 'activate') tap();
  };

  const actions = [
    ...(onPress ? [{ name: 'activate' as const }] : []),
    ...(action ? [{ name: 'changeStatus', label: action.label }] : []),
  ];

  return (
    <View role="listitem" style={styles.swipe}>
      {action ? (
        // Behind the row; hidden from screen readers (they use the row's action) until revealed.
        <View
          style={[styles.behind, { backgroundColor: colors.accentTint }]}
          accessibilityElementsHidden={!open}
          importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
        >
          <Pressable
            testID="book-row-swipe-action"
            accessibilityRole="button"
            accessibilityLabel={action.buttonLabel}
            accessibilityState={action.disabled ? { disabled: true } : undefined}
            onLayout={(event) => setActionWidth(Math.max(120, event.nativeEvent.layout.width))}
            onPress={run}
            style={({ pressed, focused }: FocusableState) => [
              styles.behindButton,
              { opacity: pressed ? 0.8 : 1 },
              focused ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
            ]}
          >
            <Text variant="button" color={action.disabled ? 'inkSecondary' : 'accent'}>
              {action.label}
            </Text>
          </Pressable>
        </View>
      ) : null}
      <Animated.View
        testID="book-row"
        {...swipe.panHandlers}
        onTouchStart={() => group?.touch(id)}
        accessible={Boolean(accessibilityLabel)}
        accessibilityLabel={accessibilityLabel}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityHint={onPress ? openHint : undefined}
        accessibilityActions={actions.length > 0 ? actions : undefined}
        onAccessibilityAction={actions.length > 0 ? onAccessibilityAction : undefined}
        style={[
          styles.rowFrame,
          { backgroundColor: colors.surface, borderColor: colors.border, transform: [{ translateX: offset }] },
        ]}
      >
        {onPress ? (
          <Pressable testID="book-row-open" accessible={false} onPress={tap} style={styles.rowInner}>
            {children}
          </Pressable>
        ) : (
          <View style={styles.rowInner}>{children}</View>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['3'],
    paddingVertical: 10,
    paddingHorizontal: spacing['3'],
    borderRadius: rounded.card,
    borderWidth: 1,
  },
  webContent: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing['3'] },
  webLink: { flex: 1, minWidth: 0, borderRadius: rounded['cover-sm'] },
  // The phone's row: the frame slides; the content inside takes the tap.
  rowFrame: { borderRadius: rounded.card, borderWidth: 1 },
  rowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['3'],
    paddingVertical: 10,
    paddingHorizontal: spacing['3'],
  },
  swipe: { borderRadius: rounded.card, overflow: 'hidden' },
  behind: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: rounded.card,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'stretch',
  },
  behindButton: {
    minHeight: spacing['target-min'],
    paddingHorizontal: spacing['4'],
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing['3'] },
  stacked: { flexDirection: 'column', alignItems: 'flex-start', gap: spacing['2'] },
  text: { minWidth: 0, gap: 2, alignSelf: 'stretch', justifyContent: 'center' },
  grow: { flex: 1 },
});
