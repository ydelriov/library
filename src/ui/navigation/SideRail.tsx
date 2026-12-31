import { StyleSheet, View } from 'react-native';

import { Button } from '../Button';
import { Icon } from '../icons/Icon';
import { Text } from '../Text';
import { focusStyles, useTheme, type FocusableState } from '../theme';
import { components, rounded, spacing } from '../tokens';
import { Wordmark } from '../Wordmark';
import type { NavAdd, NavItem } from './destinations';
import { NavLink } from './NavLink';
import { SkipLink } from './SkipLink';

export interface SideRailProps {
  /** Accessible name of the navigation landmark. */
  label: string;
  /** «Readi» (wordmark at the top). */
  brand: string;
  /** «Saltar al contenido» (web): the first control, before the rail. */
  skipLabel: string;
  items: NavItem[];
  add: NavAdd;
  topInset: number;
}

/**
 * Riel lateral (from 1024 px): wordmark, Agregar as the primary button (first control), then the
 * four destinations as 48 rows with icon and label; the active one inside a full-width pill.
 */
export function SideRail({ label, brand, skipLabel, items, add, topInset }: SideRailProps) {
  const { colors } = useTheme();
  return (
    <View
      role="navigation"
      aria-label={label}
      style={[
        styles.rail,
        { backgroundColor: colors.tabBarBg, borderColor: colors.border, paddingTop: topInset + spacing['6'] },
      ]}
    >
      <SkipLink label={skipLabel} />
      <View style={styles.brand}>
        <Wordmark label={brand} />
      </View>
      <Button label={add.label} hint={add.hint} icon="agregar" onPress={add.onPress} />
      <View style={styles.items}>
        {items.map((item) => (
          <NavLink
            key={item.key}
            item={item}
            style={({ focused, pressed }: FocusableState) => [
              styles.item,
              item.active ? { backgroundColor: colors.selectedFill } : null,
              { opacity: pressed ? 0.85 : 1 },
              focused ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
            ]}
          >
            <Icon
              name={item.icon}
              size={components.sideRail.iconSize}
              color={item.active ? colors.onSelectedFill : colors.inkSecondary}
            />
            <Text
              variant="body"
              color={item.active ? 'onSelectedFill' : 'inkSecondary'}
              weight={item.active ? '700' : undefined}
              style={styles.label}
            >
              {item.label}
            </Text>
          </NavLink>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rail: {
    width: spacing['side-rail-width'],
    borderRightWidth: 1,
    paddingHorizontal: spacing['4'],
    paddingBottom: spacing['6'],
    gap: spacing['5'],
  },
  brand: { paddingHorizontal: spacing['2'] },
  items: { gap: spacing['2'] },
  item: {
    minHeight: spacing['target-min'],
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['3'],
    paddingHorizontal: spacing['4'],
    paddingVertical: spacing['2'],
    borderRadius: rounded.full,
  },
  label: { flexShrink: 1 },
});
