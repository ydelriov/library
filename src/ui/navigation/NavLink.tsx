import type { ReactNode } from 'react';
import { Platform, Pressable, type GestureResponderEvent, type StyleProp, type ViewStyle } from 'react-native';

import { currentPageProps } from '../accessibility';
import type { FocusableState } from '../theme';
import type { NavItem } from './destinations';

interface NavLinkProps {
  item: NavItem;
  style: (state: FocusableState) => StyleProp<ViewStyle>;
  children: ReactNode;
}

/**
 * One destination of the bar or the rail. On the web it is a real link (`<a href>`) marked with
 * `aria-current="page"` when active: a plain click navigates inside the app, a click with a
 * modifier (new tab, new window) is left to the browser. On iPhone and Android it is a tab
 * announced as selected.
 */
export function NavLink({ item, style, children }: NavLinkProps) {
  function handlePress(event: GestureResponderEvent) {
    if (Platform.OS === 'web') {
      const e = event as unknown as MouseEvent & { currentTarget: { target?: string } };
      const modified = e.metaKey || e.altKey || e.ctrlKey || e.shiftKey;
      const leftClick = e.button == null || e.button === 0;
      const selfTarget = [undefined, null, '', '_self'].includes(e.currentTarget?.target);
      if (modified || !leftClick || !selfTarget) return;
      e.preventDefault?.();
    }
    item.onPress();
  }

  const web = Platform.OS === 'web';
  return (
    <Pressable
      accessibilityRole={web ? 'link' : 'tab'}
      accessibilityLabel={item.label}
      accessibilityState={{ selected: item.active }}
      {...(web ? { href: item.href } : {})}
      {...currentPageProps(item.active)}
      onPress={handlePress}
      onLongPress={item.onLongPress}
      style={style}
    >
      {children}
    </Pressable>
  );
}
