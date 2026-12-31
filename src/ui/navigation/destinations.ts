import { Platform } from 'react-native';

import type { IconName } from '../icons/Icon';

export type DestinationKey = 'leyendo' | 'biblioteca' | 'descubrir' | 'perfil';

export interface Destination {
  key: DestinationKey;
  /** Route name inside `app/(tabs)`. */
  route: string;
  /** Path without the web base URL. */
  path: string;
  icon: IconName;
}

/**
 * The main destinations, in order (EXPERIENCE.md § Navegación principal). The bottom bar and the
 * side rail are two presentations of this one list, so they never diverge. Agregar is not a
 * destination: it opens a modal flow (ADD_INDEX places it in the middle of the bottom bar).
 */
export const DESTINATIONS: readonly Destination[] = [
  { key: 'leyendo', route: 'index', path: '/', icon: 'leyendo' },
  { key: 'biblioteca', route: 'biblioteca', path: '/biblioteca', icon: 'biblioteca' },
  { key: 'descubrir', route: 'descubrir', path: '/descubrir', icon: 'descubrir' },
  { key: 'perfil', route: 'perfil', path: '/perfil', icon: 'perfil' },
];

/**
 * Where Agregar starts: the Escáner on iPhone and Android (Historia 2.10), the ISBN field on the
 * web (no Escáner there).
 */
export function addFlowPath(os: string = Platform.OS): '/agregar' | '/escaner' {
  return os === 'web' ? '/agregar' : '/escaner';
}

/** Position of Agregar in the bottom bar: Leyendo · Biblioteca · Agregar · Descubrir · Perfil. */
export const ADD_INDEX = 2;

/** A destination ready to draw: translated label, web href and whether it is the current one. */
export interface NavItem {
  key: DestinationKey;
  label: string;
  icon: IconName;
  /** Web address (with the base URL, e.g. `/library/biblioteca` on GitHub Pages). */
  href: string;
  active: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}

export interface NavAdd {
  label: string;
  hint: string;
  onPress: () => void;
}

/**
 * Web address of an app path, with the base URL of the export (GitHub Pages: `/library`). A base
 * of `/` (or empty) adds nothing, never a protocol-relative `//path`.
 */
export function webHref(path: string): string {
  const raw = process.env.NODE_ENV !== 'development' ? process.env.EXPO_BASE_URL : undefined;
  const base = (raw ?? '').replace(/^\/+|\/+$/g, '');
  return base ? `/${base}${path}` : path;
}
