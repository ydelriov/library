import { useEffect } from 'react';

import { startSync } from '../sync/runtime';

/**
 * Starts the upload engine (src/data/sync) while the calling component, the root layout, is
 * mounted: the signed-in Reader's changes go up by themselves.
 */
export function useSyncEngine(): void {
  useEffect(() => startSync(), []);
}
