import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '../icons/Icon';
import { Text } from '../Text';
import { focusStyles, useTheme, type FocusableState } from '../theme';
import { components, rounded, spacing } from '../tokens';
import { ADD_INDEX, type NavAdd, type NavItem } from './destinations';
import { NavLink } from './NavLink';

export interface TabBarProps {
  /** Accessible name of the navigation landmark. */
  label: string;
  items: NavItem[];
  add: NavAdd;
  /** Bottom safe area (home indicator, Android navigation bar). */
  bottomInset: number;
}

const { activePill, iconSize, labelMaxScale } = components.tabBar;
const add = components.addButton;
// Room above the bar for the raised Agregar button, inside this view so it stays touchable
// on Android (a child outside its parent's bounds gets no touches there).
const LIFT_ROOM = add.lift - spacing['2'] + 2;
// Labels shrink to fit their column down to 13 px, never less (EXPERIENCE.md, Letra grande).
const MIN_LABEL_SCALE = 1 / labelMaxScale;

/**
 * Barra inferior (below 1024 px): Leyendo · Biblioteca · Agregar · Descubrir · Perfil. The active
 * destination has a filled pill around its icon only and its name below in `accent` 700; Agregar
 * is a raised yellow circle in the middle. Centered with a 480 maximum from 768 px.
 */
export function TabBar({ label, items, add: addAction, bottomInset }: TabBarProps) {
  const { colors, elevation } = useTheme();
  const before = items.slice(0, ADD_INDEX);
  const after = items.slice(ADD_INDEX);

  function renderItem(item: NavItem) {
    return (
      <NavLink
        key={item.key}
        item={item}
        style={({ focused }: FocusableState) => [
          styles.item,
          focused ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
        ]}
      >
        <View
          style={[styles.pill, item.active ? { backgroundColor: colors.selectedFill } : null]}
        >
          <Icon
            name={item.icon}
            size={iconSize}
            color={item.active ? colors.onSelectedFill : colors.inkSecondary}
          />
        </View>
        <Text
          variant="label"
          color={item.active ? 'accent' : 'inkSecondary'}
          weight={item.active ? '700' : undefined}
          maxFontSizeMultiplier={labelMaxScale}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={MIN_LABEL_SCALE}
          style={styles.label}
        >
          {item.label}
        </Text>
      </NavLink>
    );
  }

  return (
    <View
      role="navigation"
      aria-label={label}
      style={[
        styles.wrapper,
        { backgroundColor: colors.background, paddingBottom: Math.max(bottomInset, spacing['3']) },
      ]}
    >
      <View style={styles.container}>
        <View
          style={[
            styles.bar,
            { backgroundColor: colors.tabBarBg, borderColor: colors.border },
            elevation.tabBar ? { boxShadow: elevation.tabBar } : null,
          ]}
        />
        <View style={styles.row}>
          {before.map(renderItem)}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={addAction.label}
            accessibilityHint={addAction.hint}
            onPress={addAction.onPress}
            style={({ focused, pressed }: FocusableState) => [
              styles.item,
              styles.addItem,
              { opacity: pressed ? 0.9 : 1 },
              focused ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
            ]}
          >
            <View
              style={[
                styles.addCircle,
                { backgroundColor: colors.primary, borderColor: colors.tabBarBg, boxShadow: elevation.add },
              ]}
            >
              <Icon name="agregar" size={add.iconSize} color={colors.onPrimary} />
            </View>
            <Text
              variant="label"
              color="inkSecondary"
              maxFontSizeMultiplier={labelMaxScale}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={MIN_LABEL_SCALE}
              style={styles.label}
            >
              {addAction.label}
            </Text>
          </Pressable>
          {after.map(renderItem)}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { paddingHorizontal: spacing['3'] },
  container: { width: '100%', maxWidth: spacing['tab-bar-max'], alignSelf: 'center' },
  bar: {
    position: 'absolute',
    top: LIFT_ROOM,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 1,
    borderRadius: rounded['tab-bar'],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingTop: LIFT_ROOM + spacing['2'],
    paddingBottom: spacing['2'],
    paddingHorizontal: spacing['1'],
  },
  item: {
    flex: 1,
    minHeight: spacing['target-min'],
    alignItems: 'center',
    gap: spacing['1'],
    borderRadius: rounded.card,
  },
  addItem: { marginTop: -add.lift },
  pill: {
    width: activePill.width,
    height: activePill.height,
    borderRadius: rounded.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addCircle: {
    width: add.size,
    height: add.size,
    borderRadius: rounded.full,
    borderWidth: add.ring,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { textAlign: 'center', alignSelf: 'stretch' },
});
