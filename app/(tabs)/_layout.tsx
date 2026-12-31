import { useRouter } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useTranslation } from 'react-i18next';

import { DESTINATIONS, type NavItem } from '@/ui/navigation/destinations';
import { SideRail } from '@/ui/navigation/SideRail';
import { TabBar } from '@/ui/navigation/TabBar';
import { useWideLayout } from '@/ui/layout';

/**
 * Web address of an app path, with the base URL of the export (GitHub Pages: `/library`). A base
 * of `/` (or empty) adds nothing, never a protocol-relative `//path`.
 */
function webHref(path: string): string {
  const raw = process.env.NODE_ENV !== 'development' ? process.env.EXPO_BASE_URL : undefined;
  const base = (raw ?? '').replace(/^\/+|\/+$/g, '');
  return base ? `/${base}${path}` : path;
}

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

  const items: NavItem[] = DESTINATIONS.flatMap((destination) => {
    const route = state.routes.find((r) => r.name === destination.route);
    if (!route) return [];
    const active = current === destination.route;
    return [
      {
        key: destination.key,
        label: t(`nav.${destination.key}`),
        icon: destination.icon,
        href: webHref(destination.path),
        active,
        onPress: () => {
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!active && !event.defaultPrevented) navigateToTab(route.key);
        },
        onLongPress: () => emitter.emit({ type: 'tabLongPress', target: route.key }),
      },
    ];
  });
  const add = {
    label: t('nav.agregar'),
    hint: t('nav.agregarHint'),
    onPress: () => router.push('/agregar'),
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
    </Tabs>
  );
}
