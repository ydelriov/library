import { useEffect, useId, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Modal, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { setWebAriaDisabled } from './accessibility';
import { IconButton } from './IconButton';
import { Icon, type IconName } from './icons/Icon';
import { useWideLayout } from './layout';
import { Sheet } from './Sheet';
import { Text } from './Text';
import { focusStyles, useTheme, type FocusableState } from './theme';
import { rounded, spacing } from './tokens';

export interface OverflowMenuItem {
  key: string;
  label: string;
  icon?: IconName;
  /** Drawn in `error` (e.g. «Quitar de mi Biblioteca»). */
  destructive?: boolean;
  /** Not usable now: stays in the menu, announced as disabled, pointing at its reason. */
  disabled?: boolean;
  /** Web id of the text that says why it is disabled. */
  describedBy?: string;
  /** Runs once the menu is closed (it may open a Hoja: never one over another). */
  onPress: () => void;
}

export interface OverflowMenuProps {
  /** The «…» button's name, with its object («Más opciones de Delirio»). */
  label: string;
  /** The Hoja's title on the phone (the Libro's title, in `book-title-sm`). */
  title: string;
  /** BCP 47 language of the title, or null. */
  titleLanguage?: string | null;
  closeLabel: string;
  items: OverflowMenuItem[];
}

type Focusable = { focus?: () => void } | null;
type Measurable = { measureInWindow?: (callback: (x: number, y: number, width: number, height: number) => void) => void };

/**
 * The option an arrow key moves the focus to in the anchored menu (`index`: the focused one, -1
 * when none): ArrowDown goes to the next (the first from none), ArrowUp to the previous (the last
 * from none), Home and End to the ends; both arrows wrap. Null for any other key.
 */
export function nextMenuIndex(key: string, index: number, count: number): number | null {
  if (count === 0) return null;
  if (key === 'ArrowDown') return index < 0 ? 0 : (index + 1) % count;
  if (key === 'ArrowUp') return index < 0 ? count - 1 : (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

/** Width of the anchored menu on wide screens. */
const MENU_WIDTH = 280;

/**
 * Menú «…» (`overflow-menu`, DESIGN.md / EXPERIENCE.md § Menú «…»): a Botón de ícono «…» that opens
 * a Hoja titled with the Libro's title below 1024 px, and a menu anchored under the button
 * (`surface-lifted`) from 1024 px. Options are 48 high in `body`; a destructive one is `error` with
 * its icon. Choosing closes the menu first, then runs the option. The anchored menu closes with Esc,
 * a click outside or a choice, and its options move with the arrows.
 */
export function OverflowMenu({ label, title, titleLanguage = null, closeLabel, items }: OverflowMenuProps) {
  const { colors, elevation } = useTheme();
  const wide = useWideLayout();
  const { width: windowWidth } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<{ top: number; right: number } | null>(null);
  const trigger = useRef<ComponentRef<typeof View>>(null);
  const itemRefs = useRef<Focusable[]>([]);
  const button = useRef<unknown>(null);
  const menuId = `overflow-menu-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;

  /** Closes without choosing (Cerrar, Esc, outside): the focus goes back to «…». */
  const dismiss = () => {
    setOpen(false);
    setTimeout(() => {
      const node = button.current as { focus?: () => void } | null;
      if (!node) return;
      if (Platform.OS === 'web') node.focus?.();
      else AccessibilityInfo.sendAccessibilityEvent(node as never, 'focus');
    }, 0);
  };

  const show = () => {
    if (!wide) {
      setOpen(true);
      return;
    }
    const node = trigger.current as unknown as Measurable | null;
    if (!node?.measureInWindow) {
      setAnchor({ top: 64, right: spacing['screen-margin'] });
      setOpen(true);
      return;
    }
    node.measureInWindow((x, y, width, height) => {
      setAnchor({ top: y + height + spacing['1'], right: Math.max(spacing['2'], windowWidth - (x + width)) });
      setOpen(true);
    });
  };

  const choose = (item: OverflowMenuItem) => {
    if (item.disabled) return;
    setOpen(false);
    item.onPress();
  };

  // The anchored menu: the focus goes to its first option (the Hoja focuses its title itself).
  useEffect(() => {
    if (!open || !wide || Platform.OS !== 'web') return;
    const timer = setTimeout(() => itemRefs.current[0]?.focus?.(), 50);
    return () => clearTimeout(timer);
  }, [open, wide]);

  const onKeyDown = (event: { key: string; preventDefault: () => void }) => {
    const nodes = itemRefs.current;
    const index = nodes.findIndex((node) => node === (globalThis.document?.activeElement as unknown));
    const target = nextMenuIndex(event.key, index, items.length);
    if (target === null) return;
    event.preventDefault();
    nodes[target]?.focus?.();
  };

  const options = (anchored: boolean) =>
    items.map((item, index) => {
      const color = item.disabled ? 'inkSecondary' : item.destructive ? 'error' : 'ink';
      return (
        <Pressable
          key={item.key}
          ref={(node) => {
            itemRefs.current[index] = node as Focusable;
            setWebAriaDisabled(node, Boolean(item.disabled));
          }}
          accessibilityRole={anchored ? 'menuitem' : 'button'}
          accessibilityLabel={item.label}
          accessibilityState={item.disabled ? { disabled: true } : undefined}
          disabled={Platform.OS === 'web' ? undefined : item.disabled}
          aria-describedby={item.disabled ? item.describedBy : undefined}
          onPress={() => choose(item)}
          style={({ pressed, focused }: FocusableState) => [
            styles.item,
            { opacity: pressed && !item.disabled ? 0.8 : 1 },
            focused ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
          ]}
        >
          {item.icon ? <Icon name={item.icon} color={colors[color]} size={22} /> : null}
          <Text variant="body" color={color} style={styles.itemLabel}>
            {item.label}
          </Text>
        </Pressable>
      );
    });

  return (
    <>
      <View ref={trigger} collapsable={false}>
        <IconButton
          icon="mas"
          label={label}
          hasPopup={wide ? 'menu' : 'dialog'}
          expanded={open}
          controls={open && wide ? menuId : undefined}
          buttonRef={(node) => {
            button.current = node;
          }}
          onPress={show}
        />
      </View>
      {open && !wide ? (
        <Sheet
          visible
          title={title}
          titleVariant="book-title-sm"
          titleLanguage={titleLanguage}
          closeLabel={closeLabel}
          onClose={dismiss}
        >
          <View style={styles.list}>{options(false)}</View>
        </Sheet>
      ) : null}
      {open && wide ? (
        <Modal visible transparent animationType="none" onRequestClose={dismiss}>
          <Pressable
            testID="overflow-menu-backdrop"
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            aria-hidden
            tabIndex={-1}
            onPress={dismiss}
            style={StyleSheet.absoluteFill}
          />
          <View
            role="menu"
            aria-label={label}
            nativeID={menuId}
            {...((Platform.OS === 'web' ? { id: menuId } : {}) as object)}
            {...((Platform.OS === 'web' ? { onKeyDown } : {}) as object)}
            style={[
              styles.menu,
              {
                top: anchor?.top ?? 64,
                right: anchor?.right ?? spacing['screen-margin'],
                backgroundColor: colors.surfaceLifted,
                boxShadow: elevation.lifted,
              },
            ]}
          >
            {options(true)}
          </View>
        </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing['1'] },
  item: {
    minHeight: spacing['target-min'],
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['3'],
    paddingHorizontal: spacing['3'],
    borderRadius: rounded.card,
  },
  itemLabel: { flexShrink: 1 },
  menu: {
    position: 'absolute',
    width: MENU_WIDTH,
    maxWidth: '90%',
    borderRadius: rounded.card,
    paddingVertical: spacing['2'],
    paddingHorizontal: spacing['1'],
  },
});
