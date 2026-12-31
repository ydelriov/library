import { useRouter } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useTranslation } from 'react-i18next';

import { addFlowPath, DESTINATIONS, webHref, type NavItem } from '@/ui/navigation/destinations';
import { SideRail } from '@/ui/navigation/SideRail';
import { TabBar } from '@/ui/navigation/TabBar';
import { useWideLayout } from '@/ui/layout';

/**
 * The main navigation (EXPERIENCE.md § Navegación principal), fed by the single DESTINATIONS list:
 * bottom bar below 1024 px, side rail from 1024 px. Changing the width live swaps one for the other
 * without leaving the current tab (same navigator, same state).
 */
function Navigation({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const wide = useWideLayout();
  const current = state.routes[state.index]?.name;
  // A screen pushed inside a destination keeps that destination marked (the Ficha → Biblioteca).
  const marked = current ? (PUSHED_IN[current] ?? current) : current;

  const items: NavItem[] = DESTINATIONS.flatMap((destination) => {
    const route = state.routes.find((r) => r.name === destination.route);
    if (!route) return [];
    const active = marked === destination.route;
    // On a pushed screen its destination is marked, and pressing it goes back there.
    const onDestination = current === destination.route;
    return [
      {
        key: destination.key,
        label: t(`nav.${destination.key}`),
        icon: destination.icon,
        href: webHref(destination.path),
        active,
        onPress: () => {
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!onDestination && !event.defaultPrevented) navigateToTab(route.key);
        },
        onLongPress: () => emitter.emit({ type: 'tabLongPress', target: route.key }),
      },
    ];
  });
  const add = {
    label: t('nav.agregar'),
    hint: t('nav.agregarHint'),
    // iPhone and Android: the Escáner (Historia 2.10); the web keeps the ISBN field.
    onPress: () => router.push(addFlowPath()),
  };

  return wide ? (
    <SideRail
      label={t('nav.label')}
      brand={t('brand.name')}
      skipLabel={t('nav.skipToContent')}
      items={items}
      add={add}
      topInset={insets.top}
    />
  ) : (
    <TabBar label={t('nav.label')} items={items} add={add} bottomInset={insets.bottom} />
  );
}

/** Hidden routes of this navigator, and the destination they belong to. */
const PUSHED_IN: Record<string, string> = {
  // Historia 2.8: the Ficha del libro, /libro/<book_id>, with the bar or the rail still visible.
  'libro/[id]': 'biblioteca',
  // Historia 3.2: Mis Listas, /listas, inside the Biblioteca too.
  'listas/index': 'biblioteca',
};

export default function TabsLayout() {
  const wide = useWideLayout();
  return (
    <Tabs
      screenOptions={{ headerShown: false, tabBarPosition: wide ? 'left' : 'bottom', animation: 'none' }}
      tabBar={(props) => <Navigation {...props} />}
    >
      {DESTINATIONS.map((destination) => (
        <Tabs.Screen key={destination.key} name={destination.route} />
      ))}
      {/* Not a destination: no item of its own (the custom bar draws only DESTINATIONS). */}
      <Tabs.Screen name="libro/[id]" options={{ href: null }} />
      <Tabs.Screen name="listas/index" options={{ href: null }} />
    </Tabs>
  );
}
