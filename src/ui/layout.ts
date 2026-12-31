import { useWindowDimensions } from 'react-native';

import { spacing } from './tokens';

/**
 * True from 1024 px (iPad in landscape, desktop web): the side rail replaces the bottom bar
 * (DESIGN.md § Layout & Spacing).
 */
export function useWideLayout(): boolean {
  return useWindowDimensions().width >= spacing['breakpoint-wide'];
}
